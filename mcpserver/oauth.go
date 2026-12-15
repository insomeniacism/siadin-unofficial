package mcpserver

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"html/template"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"siadin-api/siadin"
)

// OAuth 2.1 Authorization Server untuk /api/mcp, sesuai spesifikasi otorisasi MCP:
// Protected Resource Metadata (RFC 9728), Authorization Server Metadata (RFC 8414),
// Dynamic Client Registration (RFC 7591), PKCE S256, dan refresh token.
//
// Sepenuhnya stateless: client_id, authorization code, access token, dan refresh token
// adalah payload JSON yang dienkripsi AES-256-GCM dengan kunci dari MCP_OAUTH_SECRET.
// Server tidak menyimpan apa pun; mengganti MCP_OAUTH_SECRET mencabut semua token.
// Token memuat NIM+password terenkripsi agar server bisa login ulang ke SiAdin/Kulino.

const (
	oauthCodeTTL    = 5 * time.Minute
	oauthAccessTTL  = time.Hour
	oauthRefreshTTL = 30 * 24 * time.Hour

	prefixClient  = "smcpc_"
	prefixCode    = "smcpa_"
	prefixAccess  = "smcp_at_"
	prefixRefresh = "smcp_rt_"

	scopeRead  = "read"
	scopeWrite = "write"
)

// siadinLogin dapat diganti di tes agar tidak memanggil server kampus.
var siadinLogin = siadin.Login

// OAuth bernilai nil bila MCP_OAUTH_SECRET tidak diset (OAuth nonaktif).
type OAuth struct {
	aead      cipher.AEAD
	publicURL string
}

func NewOAuthFromEnv() *OAuth {
	secret := strings.TrimSpace(os.Getenv("MCP_OAUTH_SECRET"))
	if secret == "" {
		return nil
	}
	return newOAuth(secret, os.Getenv("MCP_PUBLIC_URL"))
}

func newOAuth(secret, publicURL string) *OAuth {
	key := sha256.Sum256([]byte(secret))
	block, _ := aes.NewCipher(key[:])
	aead, _ := cipher.NewGCM(block)
	return &OAuth{aead: aead, publicURL: strings.TrimRight(strings.TrimSpace(publicURL), "/")}
}

// --- enkripsi token ---

func (o *OAuth) seal(prefix string, v interface{}) string {
	plain, _ := json.Marshal(v)
	nonce := make([]byte, o.aead.NonceSize())
	rand.Read(nonce)
	out := o.aead.Seal(nonce, nonce, plain, []byte(prefix))
	return prefix + base64.RawURLEncoding.EncodeToString(out)
}

var errBadToken = errors.New("token tidak valid")

func (o *OAuth) open(prefix, token string, v interface{}) error {
	if !strings.HasPrefix(token, prefix) {
		return errBadToken
	}
	raw, err := base64.RawURLEncoding.DecodeString(token[len(prefix):])
	if err != nil || len(raw) < o.aead.NonceSize() {
		return errBadToken
	}
	n := o.aead.NonceSize()
	plain, err := o.aead.Open(nil, raw[:n], raw[n:], []byte(prefix))
	if err != nil {
		return errBadToken
	}
	if json.Unmarshal(plain, v) != nil {
		return errBadToken
	}
	return nil
}

type oauthClient struct {
	Name         string   `json:"n"`
	RedirectURIs []string `json:"r"`
	IssuedAt     int64    `json:"i"`
}

type oauthGrant struct {
	ClientID    string `json:"c"`
	Username    string `json:"u"`
	Password    string `json:"p"`
	Write       bool   `json:"w"`
	RedirectURI string `json:"r,omitempty"`
	Challenge   string `json:"x,omitempty"`
	Exp         int64  `json:"e"`
}

func (g oauthGrant) expired() bool { return time.Now().Unix() > g.Exp }

func (g oauthGrant) scope() string {
	if g.Write {
		return scopeRead + " " + scopeWrite
	}
	return scopeRead
}

// --- URL publik ---

func (o *OAuth) baseURL(r *http.Request) string {
	if o.publicURL != "" {
		return o.publicURL
	}
	proto := r.Header.Get("X-Forwarded-Proto")
	if proto == "" {
		proto = "http"
		if r.TLS != nil {
			proto = "https"
		}
	}
	host := r.Header.Get("X-Forwarded-Host")
	if host == "" {
		host = r.Host
	}
	return proto + "://" + strings.Split(host, ",")[0]
}

func (o *OAuth) resourceMetadataURL(r *http.Request) string {
	return o.baseURL(r) + "/.well-known/oauth-protected-resource"
}

// Challenge401 menulis respons 401 yang memicu alur login OAuth di klien MCP.
func (o *OAuth) Challenge401(w http.ResponseWriter, r *http.Request, errCode, desc string) {
	v := `Bearer resource_metadata="` + o.resourceMetadataURL(r) + `"`
	if errCode != "" {
		v += `, error="` + errCode + `", error_description="` + desc + `"`
	}
	w.Header().Set("WWW-Authenticate", v)
	w.Header().Set("Access-Control-Expose-Headers", "WWW-Authenticate")
	writeRPCError(w, http.StatusUnauthorized, "autentikasi diperlukan: "+desc)
}

// CredentialsFromAccessToken mengurai access token OAuth milik server ini.
// ok=false bila token bukan token OAuth kita (mis. token SiAdin biasa).
func (o *OAuth) CredentialsFromAccessToken(token string) (creds Credentials, write bool, ok bool, err error) {
	// Semua token berawalan "smcp" milik server ini; selain access token (mis. code atau
	// refresh token) ditolak alih-alih diteruskan ke SiAdin sebagai token biasa.
	if o == nil || !strings.HasPrefix(token, "smcp") {
		return Credentials{}, false, false, nil
	}
	var g oauthGrant
	if err := o.open(prefixAccess, token, &g); err != nil {
		return Credentials{}, false, true, err
	}
	if g.expired() {
		return Credentials{}, false, true, errors.New("access token kedaluwarsa")
	}
	return Credentials{Username: g.Username, Password: g.Password}, g.Write, true, nil
}

// --- router ---

// ServeHTTP menangani endpoint OAuth & metadata. path adalah path asli request
// (mis. /.well-known/oauth-authorization-server atau /api/oauth/token).
func (o *OAuth) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	path := strings.TrimSuffix(r.URL.Path, "/")
	isAPI := strings.HasPrefix(path, "/api/oauth/") && !strings.HasSuffix(path, "/authorize")
	if strings.HasPrefix(path, "/.well-known/") || isAPI {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, MCP-Protocol-Version")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
	}

	switch {
	case strings.HasPrefix(path, "/.well-known/oauth-protected-resource"):
		o.handleResourceMetadata(w, r)
	case strings.HasPrefix(path, "/.well-known/oauth-authorization-server"),
		strings.HasPrefix(path, "/.well-known/openid-configuration"):
		o.handleServerMetadata(w, r)
	case path == "/api/oauth/register":
		o.handleRegister(w, r)
	case path == "/api/oauth/authorize":
		o.handleAuthorize(w, r)
	case path == "/api/oauth/token":
		o.handleToken(w, r)
	default:
		writeOAuthJSON(w, http.StatusNotFound, map[string]string{"error": "not_found"})
	}
}

// NotConfigured dipakai saat MCP_OAUTH_SECRET belum diset.
func OAuthNotConfigured(w http.ResponseWriter, r *http.Request) {
	writeOAuthJSON(w, http.StatusNotFound, map[string]string{
		"error":             "oauth_not_configured",
		"error_description": "OAuth MCP belum aktif: set environment variable MCP_OAUTH_SECRET di server.",
	})
}

func (o *OAuth) handleResourceMetadata(w http.ResponseWriter, r *http.Request) {
	base := o.baseURL(r)
	writeOAuthJSON(w, http.StatusOK, map[string]interface{}{
		"resource":                 base + "/api/mcp",
		"authorization_servers":    []string{base},
		"bearer_methods_supported": []string{"header"},
		"scopes_supported":         []string{scopeRead, scopeWrite},
		"resource_name":            "SiAdin+ MCP (UDINUS)",
		"resource_documentation":   base + "/llms.txt",
	})
}

func (o *OAuth) handleServerMetadata(w http.ResponseWriter, r *http.Request) {
	base := o.baseURL(r)
	writeOAuthJSON(w, http.StatusOK, map[string]interface{}{
		"issuer":                                base,
		"authorization_endpoint":                base + "/api/oauth/authorize",
		"token_endpoint":                        base + "/api/oauth/token",
		"registration_endpoint":                 base + "/api/oauth/register",
		"response_types_supported":              []string{"code"},
		"grant_types_supported":                 []string{"authorization_code", "refresh_token"},
		"code_challenge_methods_supported":      []string{"S256"},
		"token_endpoint_auth_methods_supported": []string{"none"},
		"scopes_supported":                      []string{scopeRead, scopeWrite},
		"service_documentation":                 base + "/llms.txt",
	})
}

// --- Dynamic Client Registration (RFC 7591) ---

func (o *OAuth) handleRegister(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeOAuthJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "invalid_request"})
		return
	}
	var req struct {
		ClientName   string   `json:"client_name"`
		RedirectURIs []string `json:"redirect_uris"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&req); err != nil {
		oauthError(w, http.StatusBadRequest, "invalid_client_metadata", "body JSON tidak valid")
		return
	}
	if len(req.RedirectURIs) == 0 || len(req.RedirectURIs) > 10 {
		oauthError(w, http.StatusBadRequest, "invalid_redirect_uri", "redirect_uris wajib diisi (maks 10)")
		return
	}
	for _, u := range req.RedirectURIs {
		if !validRedirectURI(u) {
			oauthError(w, http.StatusBadRequest, "invalid_redirect_uri", "redirect_uri harus https://, http://localhost/127.0.0.1, atau skema aplikasi native: "+u)
			return
		}
	}
	name := strings.TrimSpace(req.ClientName)
	if len(name) > 100 {
		name = name[:100]
	}
	now := time.Now().Unix()
	clientID := o.seal(prefixClient, oauthClient{Name: name, RedirectURIs: req.RedirectURIs, IssuedAt: now})
	writeOAuthJSON(w, http.StatusCreated, map[string]interface{}{
		"client_id":                  clientID,
		"client_id_issued_at":        now,
		"client_name":                name,
		"redirect_uris":              req.RedirectURIs,
		"grant_types":                []string{"authorization_code", "refresh_token"},
		"response_types":             []string{"code"},
		"token_endpoint_auth_method": "none",
	})
}

func validRedirectURI(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme == "" || u.Fragment != "" {
		return false
	}
	switch u.Scheme {
	case "https":
		return u.Host != ""
	case "http":
		h := u.Hostname()
		return h == "localhost" || h == "127.0.0.1" || h == "::1"
	case "javascript", "data", "file", "vbscript":
		return false
	}
	return true // skema kustom aplikasi native (mis. cursor://)
}

func (o *OAuth) lookupClient(clientID string) (*oauthClient, error) {
	var c oauthClient
	if err := o.open(prefixClient, clientID, &c); err != nil {
		return nil, errors.New("client_id tidak dikenal")
	}
	return &c, nil
}

// --- Authorization endpoint ---

type authorizeParams struct {
	ClientID, RedirectURI, State, Challenge, Method, Scope, Resource string
}

func readAuthorizeParams(v url.Values) authorizeParams {
	return authorizeParams{
		ClientID:    v.Get("client_id"),
		RedirectURI: v.Get("redirect_uri"),
		State:       v.Get("state"),
		Challenge:   v.Get("code_challenge"),
		Method:      v.Get("code_challenge_method"),
		Scope:       v.Get("scope"),
		Resource:    v.Get("resource"),
	}
}

func (o *OAuth) handleAuthorize(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("X-Frame-Options", "DENY")
	w.Header().Set("Content-Security-Policy", "frame-ancestors 'none'")
	w.Header().Set("Referrer-Policy", "no-referrer")

	if r.Method == http.MethodPost {
		r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
		if err := r.ParseForm(); err != nil {
			renderAuthorizeError(w, "Form tidak valid.")
			return
		}
	}
	var p authorizeParams
	if r.Method == http.MethodPost {
		p = readAuthorizeParams(r.PostForm)
	} else {
		p = readAuthorizeParams(r.URL.Query())
	}

	// Kesalahan client/redirect_uri tidak boleh di-redirect (RFC 6749 §4.1.2.1).
	client, err := o.lookupClient(p.ClientID)
	if err != nil {
		renderAuthorizeError(w, "Aplikasi tidak dikenal (client_id tidak valid). Hubungkan ulang server MCP dari aplikasi AI kamu.")
		return
	}
	if !slices.Contains(client.RedirectURIs, p.RedirectURI) {
		renderAuthorizeError(w, "redirect_uri tidak terdaftar untuk aplikasi ini.")
		return
	}
	if r.URL.Query().Get("response_type") != "code" && r.Method == http.MethodGet {
		redirectAuthError(w, r, p, "unsupported_response_type", "response_type harus code")
		return
	}
	if p.Challenge == "" || p.Method != "S256" {
		redirectAuthError(w, r, p, "invalid_request", "PKCE S256 wajib (code_challenge & code_challenge_method=S256)")
		return
	}

	writeAllowed := p.Scope == "" || slices.Contains(strings.Fields(p.Scope), scopeWrite)
	view := authorizeView{
		Params:       p,
		ClientName:   client.Name,
		RedirectHost: redirectHost(p.RedirectURI),
		WriteAllowed: writeAllowed,
		Write:        writeAllowed,
	}

	if r.Method != http.MethodPost {
		renderAuthorize(w, http.StatusOK, view)
		return
	}

	if r.PostForm.Get("action") == "deny" {
		redirectAuthError(w, r, p, "access_denied", "pengguna menolak akses")
		return
	}

	username := strings.TrimSpace(r.PostForm.Get("username"))
	password := r.PostForm.Get("password")
	view.Username = username
	view.Write = writeAllowed && r.PostForm.Get("write") == "1"
	if username == "" || password == "" {
		view.Error = "NIM dan password wajib diisi."
		renderAuthorize(w, http.StatusOK, view)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()
	res, err := siadinLogin(ctx, username, password)
	if err != nil {
		view.Error = err.Error()
		renderAuthorize(w, http.StatusOK, view)
		return
	}
	primeSiadinToken(Credentials{Username: username, Password: password}, res.Data.AccessToken)

	code := o.seal(prefixCode, oauthGrant{
		ClientID:    p.ClientID,
		Username:    username,
		Password:    password,
		Write:       view.Write,
		RedirectURI: p.RedirectURI,
		Challenge:   p.Challenge,
		Exp:         time.Now().Add(oauthCodeTTL).Unix(),
	})
	q := url.Values{"code": {code}}
	if p.State != "" {
		q.Set("state", p.State)
	}
	q.Set("iss", o.baseURL(r))
	http.Redirect(w, r, appendQuery(p.RedirectURI, q), http.StatusFound)
}

func redirectAuthError(w http.ResponseWriter, r *http.Request, p authorizeParams, code, desc string) {
	q := url.Values{"error": {code}, "error_description": {desc}}
	if p.State != "" {
		q.Set("state", p.State)
	}
	http.Redirect(w, r, appendQuery(p.RedirectURI, q), http.StatusFound)
}

func appendQuery(rawURL string, q url.Values) string {
	sep := "?"
	if strings.Contains(rawURL, "?") {
		sep = "&"
	}
	return rawURL + sep + q.Encode()
}

func redirectHost(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return raw
	}
	if u.Host != "" {
		return u.Host
	}
	return u.Scheme + "://"
}

// --- Token endpoint ---

func (o *OAuth) handleToken(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		oauthError(w, http.StatusMethodNotAllowed, "invalid_request", "gunakan POST")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	if err := r.ParseForm(); err != nil {
		oauthError(w, http.StatusBadRequest, "invalid_request", "body form tidak valid")
		return
	}
	f := r.PostForm

	switch f.Get("grant_type") {
	case "authorization_code":
		var g oauthGrant
		if err := o.open(prefixCode, f.Get("code"), &g); err != nil || g.expired() {
			oauthError(w, http.StatusBadRequest, "invalid_grant", "authorization code tidak valid atau kedaluwarsa")
			return
		}
		if f.Get("client_id") != "" && f.Get("client_id") != g.ClientID {
			oauthError(w, http.StatusBadRequest, "invalid_grant", "client_id tidak cocok")
			return
		}
		if f.Get("redirect_uri") != g.RedirectURI {
			oauthError(w, http.StatusBadRequest, "invalid_grant", "redirect_uri tidak cocok")
			return
		}
		sum := sha256.Sum256([]byte(f.Get("code_verifier")))
		expected := base64.RawURLEncoding.EncodeToString(sum[:])
		if f.Get("code_verifier") == "" || subtle.ConstantTimeCompare([]byte(expected), []byte(g.Challenge)) != 1 {
			oauthError(w, http.StatusBadRequest, "invalid_grant", "code_verifier PKCE tidak cocok")
			return
		}
		o.issueTokens(w, g)

	case "refresh_token":
		var g oauthGrant
		if err := o.open(prefixRefresh, f.Get("refresh_token"), &g); err != nil || g.expired() {
			oauthError(w, http.StatusBadRequest, "invalid_grant", "refresh token tidak valid atau kedaluwarsa; login ulang")
			return
		}
		if f.Get("client_id") != "" && f.Get("client_id") != g.ClientID {
			oauthError(w, http.StatusBadRequest, "invalid_grant", "client_id tidak cocok")
			return
		}
		// Scope boleh dipersempit saat refresh, tidak boleh diperluas.
		if s := f.Get("scope"); s != "" && !slices.Contains(strings.Fields(s), scopeWrite) {
			g.Write = false
		}
		o.issueTokens(w, g)

	default:
		oauthError(w, http.StatusBadRequest, "unsupported_grant_type", "grant_type harus authorization_code atau refresh_token")
	}
}

func (o *OAuth) issueTokens(w http.ResponseWriter, g oauthGrant) {
	base := oauthGrant{ClientID: g.ClientID, Username: g.Username, Password: g.Password, Write: g.Write}

	access := base
	access.Exp = time.Now().Add(oauthAccessTTL).Unix()
	refresh := base
	refresh.Exp = time.Now().Add(oauthRefreshTTL).Unix()

	writeOAuthJSON(w, http.StatusOK, map[string]interface{}{
		"access_token":  o.seal(prefixAccess, access),
		"token_type":    "Bearer",
		"expires_in":    int(oauthAccessTTL.Seconds()),
		"refresh_token": o.seal(prefixRefresh, refresh),
		"scope":         base.scope(),
	})
}

// --- helper respons ---

func writeOAuthJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func oauthError(w http.ResponseWriter, status int, code, desc string) {
	writeOAuthJSON(w, status, map[string]string{"error": code, "error_description": desc})
}

// --- halaman login ---

type authorizeView struct {
	Params       authorizeParams
	ClientName   string
	RedirectHost string
	Username     string
	Error        string
	WriteAllowed bool
	Write        bool
}

func renderAuthorize(w http.ResponseWriter, status int, v authorizeView) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	authorizeTmpl.Execute(w, v)
}

func renderAuthorizeError(w http.ResponseWriter, msg string) {
	renderAuthorize(w, http.StatusBadRequest, authorizeView{Error: msg})
}

var authorizeTmpl = template.Must(template.New("authorize").Parse(`<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<link rel="icon" href="data:,">
<title>Hubungkan AI ke SiAdin+</title>
<style>
  :root { color-scheme: light dark; --bg:#f4f6fb; --card:#fff; --fg:#0f172a; --muted:#64748b; --line:#e2e8f0; --brand:#1b3a7a; --err:#b91c1c; }
  @media (prefers-color-scheme: dark) { :root { --bg:#0b1120; --card:#111a2e; --fg:#e2e8f0; --muted:#94a3b8; --line:#1e293b; --brand:#5b8def; --err:#f87171; } }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100svh; display:grid; place-items:center; padding:24px; background:var(--bg); color:var(--fg); font:15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { width:100%; max-width:400px; background:var(--card); border:1px solid var(--line); border-radius:16px; padding:28px; }
  h1 { font-size:20px; margin:0 0 4px; }
  p { margin:0 0 16px; color:var(--muted); }
  .client { background:var(--bg); border:1px solid var(--line); border-radius:10px; padding:10px 12px; margin-bottom:18px; font-size:14px; }
  .client strong { color:var(--fg); }
  label { display:block; font-size:13px; font-weight:600; margin:12px 0 6px; }
  input[type=text], input[type=password] { width:100%; padding:10px 12px; border:1px solid var(--line); border-radius:10px; background:transparent; color:inherit; font:inherit; }
  input:focus { outline:2px solid var(--brand); outline-offset:1px; }
  .check { display:flex; gap:10px; align-items:flex-start; margin:16px 0 4px; font-weight:400; font-size:14px; }
  .check input { margin-top:3px; }
  .check small { display:block; color:var(--muted); }
  .err { color:var(--err); background:color-mix(in srgb, var(--err) 10%, transparent); border-radius:10px; padding:10px 12px; margin-bottom:12px; font-size:14px; }
  .actions { display:flex; gap:10px; margin-top:20px; }
  button { flex:1; padding:11px; border-radius:10px; border:1px solid var(--line); font:inherit; font-weight:600; cursor:pointer; background:transparent; color:inherit; }
  button.primary { background:var(--brand); border-color:var(--brand); color:#fff; }
  .note { font-size:12px; margin:16px 0 0; }
</style>
</head>
<body>
<main>
  <h1>Hubungkan AI ke SiAdin+</h1>
  {{if .RedirectHost}}
  <p>Masuk dengan akun SiAdin (NIM & password) untuk memberi akses ke data akademik dan Kulino kamu.</p>
  <div class="client">Aplikasi: <strong>{{if .ClientName}}{{.ClientName}}{{else}}Klien MCP{{end}}</strong><br>Kembali ke: <strong>{{.RedirectHost}}</strong></div>
  {{if .Error}}<div class="err">{{.Error}}</div>{{end}}
  <form method="post" action="/api/oauth/authorize" autocomplete="on">
    <input type="hidden" name="client_id" value="{{.Params.ClientID}}">
    <input type="hidden" name="redirect_uri" value="{{.Params.RedirectURI}}">
    <input type="hidden" name="state" value="{{.Params.State}}">
    <input type="hidden" name="code_challenge" value="{{.Params.Challenge}}">
    <input type="hidden" name="code_challenge_method" value="{{.Params.Method}}">
    <input type="hidden" name="scope" value="{{.Params.Scope}}">
    <input type="hidden" name="resource" value="{{.Params.Resource}}">
    <label for="username">NIM</label>
    <input id="username" name="username" type="text" value="{{.Username}}" autocomplete="username" required autofocus>
    <label for="password">Password</label>
    <input id="password" name="password" type="password" autocomplete="current-password" required>
    {{if .WriteAllowed}}
    <label class="check"><input type="checkbox" name="write" value="1"{{if .Write}} checked{{end}}>
      <span>Izinkan aksi tulis<small>Isi presensi online, konfirmasi RPS, kirim tugas teks, balas forum, tandai materi selesai. Tanpa ini AI hanya bisa membaca.</small></span></label>
    {{end}}
    <div class="actions">
      <button type="submit" name="action" value="deny" formnovalidate>Tolak</button>
      <button type="submit" name="action" value="allow" class="primary">Izinkan</button>
    </div>
  </form>
  <p class="note">Password hanya dipakai untuk login ke server resmi UDINUS dan disimpan terenkripsi di dalam token aplikasi, bukan di server SiAdin+. Akses berlaku hingga 30 hari.</p>
  {{else}}
  <p>Tidak dapat melanjutkan.</p>
  <div class="err">{{.Error}}</div>
  {{end}}
</main>
</body>
</html>`))
