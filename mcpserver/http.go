package mcpserver

import (
	"encoding/base64"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
)

// maxHTTPBody mengikuti batas body Vercel Functions (4,5 MB), cukup untuk file base64 sekitar 3 MB.
const maxHTTPBody = 4_500_000

// HTTPHandler melayani MCP Streamable HTTP secara stateless (cocok untuk Vercel):
// setiap POST berisi satu pesan/batch JSON-RPC dan dibalas langsung sebagai JSON.
//
// Kredensial dikirim klien per request lewat header:
//
//	Authorization: Basic base64(NIM:password)   -> login SiAdin & Kulino otomatis (token di-cache)
//	Authorization: Bearer <token SiAdin>         -> pakai token SiAdin langsung
//	X-Kulino-Token: <wstoken Kulino>             -> pakai token Kulino langsung
//	Authorization: Bearer smcp_at_...            -> access token OAuth 2.1 (lihat oauth.go)
//	X-MCP-Read-Only: true                        -> sembunyikan tool yang mengubah data
//
// Bila MCP_OAUTH_SECRET diset, request tanpa kredensial dibalas 401 + WWW-Authenticate
// sehingga klien MCP membuka layar login di browser.
// Env SIADIN_MCP_READONLY=true memaksa mode read-only untuk semua klien.
type HTTPHandler struct {
	rw, ro      *Server
	forceReadOn bool
	oauth       *OAuth
}

func NewHTTPHandler() *HTTPHandler {
	return &HTTPHandler{
		rw:          New(Options{}),
		ro:          New(Options{ReadOnly: true}),
		forceReadOn: envBool("SIADIN_MCP_READONLY"),
		oauth:       NewOAuthFromEnv(),
	}
}

// ServeOAuth melayani endpoint /.well-known/* dan /api/oauth/*.
func (h *HTTPHandler) ServeOAuth(w http.ResponseWriter, r *http.Request) {
	if h.oauth == nil {
		OAuthNotConfigured(w, r)
		return
	}
	h.oauth.ServeHTTP(w, r)
}

func (h *HTTPHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodPost {
		// Server stateless: tidak ada stream SSE (GET) maupun sesi (DELETE).
		w.Header().Set("Allow", http.MethodPost)
		writeRPCError(w, http.StatusMethodNotAllowed, "gunakan POST (MCP Streamable HTTP, stateless)")
		return
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, maxHTTPBody+1))
	if err != nil {
		writeRPCError(w, http.StatusBadRequest, "gagal membaca body")
		return
	}
	if len(body) > maxHTTPBody {
		writeRPCError(w, http.StatusRequestEntityTooLarge, "body melebihi 4,5 MB; untuk file besar gunakan dashboard atau server MCP stdio")
		return
	}

	readOnly := h.forceReadOn || headerBool(r, "X-MCP-Read-Only")
	creds := credentialsFromRequest(r)
	if oc, write, isOAuth, err := h.oauth.CredentialsFromAccessToken(creds.SiadinToken); isOAuth {
		if err != nil {
			h.oauth.Challenge401(w, r, "invalid_token", err.Error())
			return
		}
		creds = oc
		readOnly = readOnly || !write
	}
	if creds.empty() && h.oauth != nil {
		h.oauth.Challenge401(w, r, "", "login dengan akun SiAdin")
		return
	}

	srv := h.rw
	if readOnly {
		srv = h.ro
	}

	resp := srv.HandleMessage(r.Context(), body, creds)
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
