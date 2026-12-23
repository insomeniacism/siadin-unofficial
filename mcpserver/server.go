// Package mcpserver mengekspos data SiAdin & Kulino sebagai server Model Context Protocol
// (JSON-RPC 2.0) lewat Streamable HTTP (lihat http.go) dan stdio (lihat stdio.go),
// tanpa dependensi eksternal.
package mcpserver

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"siadin-api/siadin"
)

const (
	serverName    = "siadin-plus"
	serverVersion = "1.0.0"
	latestProto   = "2025-06-18"
	maxResultSize = 100_000
)

var supportedProtocols = map[string]bool{
	"2025-11-25": true,
	"2025-06-18": true,
	"2025-03-26": true,
	"2024-11-05": true,
}

const instructions = `Server ini mengakses akun SiAdin (sistem akademik) dan LMS Kulino milik seorang mahasiswa Universitas Dian Nuswantoro (UDINUS).
- Tool siadin_* untuk data akademik resmi: profil, IPK, KRS, KHS, transkrip, jadwal, presensi, pengumuman, tagihan.
- Tool kulino_* untuk LMS: kelas, materi, tugas & tenggat, nilai, forum. Mulai dari kulino_kelas untuk mendapatkan courseid.
- Tool tanpa readOnlyHint melakukan aksi nyata atas nama mahasiswa (presensi, konfirmasi RPS, kirim tugas, balas forum): minta konfirmasi pengguna dulu.
Data dikembalikan dalam JSON mentah dari server kampus; ringkas untuk pengguna.`

// Options mengatur perilaku server.
type Options struct {
	// ReadOnly menyembunyikan semua tool yang mengubah data.
	ReadOnly bool
	// LocalFiles mengizinkan tool membaca file dari disk (file_path). Hanya untuk stdio,
	// saat server berjalan di komputer pengguna sendiri; jangan aktifkan di HTTP.
	LocalFiles bool
}

// Server adalah dispatcher JSON-RPC MCP yang stateless.
type Server struct {
	tools map[string]tool
	order []string
}

func New(opts Options) *Server {
	s := &Server{tools: map[string]tool{}}
	for _, t := range allTools(opts) {
		if opts.ReadOnly && !t.ReadOnly {
			continue
		}
		s.tools[t.Name] = t
		s.order = append(s.order, t.Name)
	}
	return s
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  interface{}     `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

const (
	codeParseError     = -32700
	codeInvalidRequest = -32600
	codeMethodNotFound = -32601
	codeInvalidParams  = -32602
)

func (r rpcRequest) isNotification() bool { return len(r.ID) == 0 || string(r.ID) == "null" }

// HandleMessage memproses satu pesan atau batch JSON-RPC. Mengembalikan nil bila
// tidak ada yang perlu dibalas (mis. hanya notifikasi).
func (s *Server) HandleMessage(ctx context.Context, raw []byte, creds Credentials) []byte {
	raw = []byte(strings.TrimSpace(string(raw)))
	if len(raw) == 0 {
		return nil
	}
	sess := newSession(creds)

	if raw[0] == '[' {
		var batch []json.RawMessage
		if err := json.Unmarshal(raw, &batch); err != nil || len(batch) == 0 {
			return mustJSON(errorResponse(nil, codeParseError, "batch JSON tidak valid"))
		}
		var out []rpcResponse
		for _, item := range batch {
			if resp := s.handleOne(ctx, item, sess); resp != nil {
				out = append(out, *resp)
			}
		}
		if len(out) == 0 {
			return nil
		}
		return mustJSON(out)
	}

	resp := s.handleOne(ctx, raw, sess)
	if resp == nil {
		return nil
	}
	return mustJSON(resp)
}

func (s *Server) handleOne(ctx context.Context, raw []byte, sess *session) *rpcResponse {
	var req rpcRequest
	if err := json.Unmarshal(raw, &req); err != nil {
		return errorResponse(nil, codeParseError, "JSON tidak valid")
	}
	if req.Method == "" {
		if req.isNotification() {
			return nil // balasan dari klien (mis. untuk sampling): tidak dipakai
		}
		return errorResponse(req.ID, codeInvalidRequest, "method wajib diisi")
	}
	if req.isNotification() {
		return nil
	}

	switch req.Method {
	case "initialize":
		var p struct {
			ProtocolVersion string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(req.Params, &p)
		proto := latestProto
		if supportedProtocols[p.ProtocolVersion] {
			proto = p.ProtocolVersion
		}
		return result(req.ID, map[string]interface{}{
			"protocolVersion": proto,
			"capabilities":    map[string]interface{}{"tools": map[string]interface{}{"listChanged": false}},
			"serverInfo":      map[string]interface{}{"name": serverName, "title": "SiAdin+ (UDINUS)", "version": serverVersion},
			"instructions":    instructions,
		})
	case "ping":
		return result(req.ID, map[string]interface{}{})
	case "tools/list":
		defs := make([]map[string]interface{}, 0, len(s.order))
		for _, name := range s.order {
			defs = append(defs, s.tools[name].definition())
		}
		return result(req.ID, map[string]interface{}{"tools": defs})
	case "tools/call":
		var p struct {
			Name      string `json:"name"`
			Arguments args   `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &p); err != nil {
			return errorResponse(req.ID, codeInvalidParams, "params tools/call tidak valid")
		}
		t, ok := s.tools[p.Name]
		if !ok {
			return errorResponse(req.ID, codeInvalidParams, fmt.Sprintf("tool tidak dikenal: %s", p.Name))
		}
		if p.Arguments == nil {
			p.Arguments = args{}
		}
		return result(req.ID, s.callTool(ctx, t, sess, p.Arguments))
	case "resources/list":
		return result(req.ID, map[string]interface{}{"resources": []interface{}{}})
	case "prompts/list":
		return result(req.ID, map[string]interface{}{"prompts": []interface{}{}})
	}
	return errorResponse(req.ID, codeMethodNotFound, "method tidak didukung: "+req.Method)
}

func (s *Server) callTool(ctx context.Context, t tool, sess *session, a args) map[string]interface{} {
	data, err := t.run(ctx, sess, a)
	if err != nil && isAuthError(t.Service, err) && sess.invalidate(t.Service) {
		// Token cache kedaluwarsa: login ulang sekali lalu coba lagi.
		data, err = t.run(ctx, sess, a)
	}
	if err != nil {
		return toolText("Gagal: "+err.Error(), true)
	}
	b, err := json.Marshal(data)
	if err != nil {
		return toolText("Gagal menyandikan respons: "+err.Error(), true)
	}
	text := string(b)
	if len(text) > maxResultSize {
		text = text[:maxResultSize] + fmt.Sprintf("\n…[dipotong: respons %d karakter melebihi batas %d]", len(b), maxResultSize)
	}
	return toolText(text, false)
}

func isAuthError(service string, err error) bool {
	switch service {
	case "siadin":
		return errors.Is(err, siadin.ErrUnauthorized)
	case "kulino":
		return isKulinoTokenError(err)
	}
	return false
}

func toolText(text string, isError bool) map[string]interface{} {
	return map[string]interface{}{
		"content": []map[string]interface{}{{"type": "text", "text": text}},
		"isError": isError,
	}
}

func result(id json.RawMessage, v interface{}) *rpcResponse {
	return &rpcResponse{JSONRPC: "2.0", ID: id, Result: v}
}

func errorResponse(id json.RawMessage, code int, msg string) *rpcResponse {
	if len(id) == 0 {
		id = json.RawMessage("null")
	}
	return &rpcResponse{JSONRPC: "2.0", ID: id, Error: &rpcError{Code: code, Message: msg}}
}

func mustJSON(v interface{}) []byte {
	b, _ := json.Marshal(v)
	return b
}
