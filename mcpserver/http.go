package mcpserver

import (
	"encoding/base64"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
)

// HTTPHandler melayani MCP Streamable HTTP secara stateless (cocok untuk Vercel):
// setiap POST berisi satu pesan/batch JSON-RPC dan dibalas langsung sebagai JSON.
//
// Kredensial dikirim klien per request lewat header:
//
//	Authorization: Basic base64(NIM:password)   -> login SiAdin & Kulino otomatis (token di-cache)
//	Authorization: Bearer <token SiAdin>         -> pakai token SiAdin langsung
//	X-Kulino-Token: <wstoken Kulino>             -> pakai token Kulino langsung
//	X-MCP-Read-Only: true                        -> sembunyikan tool yang mengubah data
//
// Env SIADIN_MCP_READONLY=true memaksa mode read-only untuk semua klien.
type HTTPHandler struct {
	rw, ro      *Server
	forceReadOn bool
}

func NewHTTPHandler() *HTTPHandler {
	return &HTTPHandler{
		rw:          New(Options{}),
		ro:          New(Options{ReadOnly: true}),
		forceReadOn: envBool("SIADIN_MCP_READONLY"),
	}
}

func (h *HTTPHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost {
		// Server stateless: tidak ada stream SSE (GET) maupun sesi (DELETE).
		w.Header().Set("Allow", http.MethodPost)
		writeRPCError(w, http.StatusMethodNotAllowed, "gunakan POST (MCP Streamable HTTP, stateless)")
		return
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeRPCError(w, http.StatusBadRequest, "gagal membaca body")
		return
	}

	srv := h.rw
	if h.forceReadOn || headerBool(r, "X-MCP-Read-Only") {
		srv = h.ro
	}

	resp := srv.HandleMessage(r.Context(), body, credentialsFromRequest(r))
	if resp == nil {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write(resp)
}

func credentialsFromRequest(r *http.Request) Credentials {
	var c Credentials
	auth := strings.TrimSpace(r.Header.Get("Authorization"))
	switch {
	case len(auth) > 6 && strings.EqualFold(auth[:6], "basic "):
		if raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(auth[6:])); err == nil {
			if user, pass, ok := strings.Cut(string(raw), ":"); ok {
				c.Username, c.Password = strings.TrimSpace(user), pass
			}
		}
	case len(auth) > 7 && strings.EqualFold(auth[:7], "bearer "):
		c.SiadinToken = strings.TrimSpace(auth[7:])
	}
	c.KulinoToken = strings.TrimSpace(r.Header.Get("X-Kulino-Token"))
	return c
}

func writeRPCError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	w.Write(mustJSON(errorResponse(nil, codeInvalidRequest, msg)))
}

func headerBool(r *http.Request, name string) bool {
	b, _ := strconv.ParseBool(strings.TrimSpace(r.Header.Get(name)))
	return b
}

func envBool(name string) bool {
	b, _ := strconv.ParseBool(strings.TrimSpace(os.Getenv(name)))
	return b
}
