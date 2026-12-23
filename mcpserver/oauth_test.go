package mcpserver

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"siadin-api/siadin"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	t.Setenv("MCP_OAUTH_SECRET", "test-secret")
	t.Setenv("MCP_PUBLIC_URL", "")
	siadinLogin = func(_ context.Context, u, p string) (*siadin.LoginResponse, error) {
		if u == "A11.2020.00001" && p == "benar" {
			r := &siadin.LoginResponse{Status: true}
			r.Data.AccessToken = "jwt-test"
			return r, nil
		}
		return nil, errors.New("NIM atau password salah. Silakan periksa kembali.")
	}
	t.Cleanup(func() { siadinLogin = siadin.Login })

	h := NewHTTPHandler()
	mux := http.NewServeMux()
	mux.HandleFunc("/.well-known/", h.ServeOAuth)
	mux.HandleFunc("/api/oauth/", h.ServeOAuth)
	mux.Handle("/api/mcp", h)
	return httptest.NewServer(mux)
}

var noRedirect = &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

func postJSON(t *testing.T, u string, body any, headers map[string]string) *http.Response {
	t.Helper()
	b, _ := json.Marshal(body)
	req, _ := http.NewRequest(http.MethodPost, u, strings.NewReader(string(b)))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	return res
}

func decode(t *testing.T, res *http.Response) map[string]any {
	t.Helper()
	defer res.Body.Close()
	var m map[string]any
	if err := json.NewDecoder(res.Body).Decode(&m); err != nil {
		t.Fatalf("decode: %v", err)
	}
	return m
}

func TestOAuthFullFlow(t *testing.T) {
	srv := newTestServer(t)
	defer srv.Close()

	// 1. Tanpa kredensial: 401 + resource_metadata.
	res := postJSON(t, srv.URL+"/api/mcp", map[string]any{"jsonrpc": "2.0", "id": 1, "method": "initialize"}, nil)
	if res.StatusCode != 401 || !strings.Contains(res.Header.Get("WWW-Authenticate"), srv.URL+"/.well-known/oauth-protected-resource") {
		t.Fatalf("expected 401 challenge, got %d %q", res.StatusCode, res.Header.Get("WWW-Authenticate"))
	}

	// 2. Discovery.
	r, _ := http.Get(srv.URL + "/.well-known/oauth-protected-resource")
	pr := decode(t, r)
	if pr["resource"] != srv.URL+"/api/mcp" {
		t.Fatalf("resource: %v", pr["resource"])
	}
	r, _ = http.Get(srv.URL + "/.well-known/oauth-authorization-server")
	meta := decode(t, r)
	if meta["token_endpoint"] != srv.URL+"/api/oauth/token" {
		t.Fatalf("metadata: %v", meta)
	}

	// 3. Dynamic Client Registration.
	redirect := "https://kokoa.example/api/mcp-oauth/callback"
	reg := decode(t, postJSON(t, meta["registration_endpoint"].(string), map[string]any{
		"client_name": "Tes", "redirect_uris": []string{redirect}, "token_endpoint_auth_method": "none",
	}, nil))
	clientID := reg["client_id"].(string)

	verifier := "verifier-verifier-verifier-verifier-1234567"
	sum := sha256.Sum256([]byte(verifier))
	challenge := base64.RawURLEncoding.EncodeToString(sum[:])
	q := url.Values{
		"response_type": {"code"}, "client_id": {clientID}, "redirect_uri": {redirect},
		"state": {"xyz"}, "code_challenge": {challenge}, "code_challenge_method": {"S256"},
	}

	// 4. Halaman login.
	r, _ = http.Get(srv.URL + "/api/oauth/authorize?" + q.Encode())
	if r.StatusCode != 200 || r.Header.Get("X-Frame-Options") != "DENY" {
		t.Fatalf("authorize page: %d", r.StatusCode)
	}
	r.Body.Close()

	// redirect_uri asing ditolak tanpa redirect.
	bad := url.Values{}
	for k, v := range q {
		bad[k] = v
	}
	bad.Set("redirect_uri", "https://evil.example/cb")
	r, _ = noRedirect.Get(srv.URL + "/api/oauth/authorize?" + bad.Encode())
	if r.StatusCode != 400 {
		t.Fatalf("foreign redirect_uri should be 400, got %d", r.StatusCode)
	}

	// 5. Password salah: form tampil lagi dengan error.
	form := url.Values{}
	for k, v := range q {
		form[k] = v
	}
	form.Set("username", "A11.2020.00001")
	form.Set("password", "salah")
	form.Set("action", "allow")
	r, _ = noRedirect.PostForm(srv.URL+"/api/oauth/authorize", form)
	if r.StatusCode != 200 {
		t.Fatalf("wrong password should re-render, got %d", r.StatusCode)
	}

	// 6. Login benar tanpa centang tulis -> code.
	form.Set("password", "benar")
	r, _ = noRedirect.PostForm(srv.URL+"/api/oauth/authorize", form)
	loc, _ := url.Parse(r.Header.Get("Location"))
	if r.StatusCode != 302 || loc.Query().Get("state") != "xyz" || loc.Query().Get("code") == "" {
		t.Fatalf("expected redirect with code, got %d %s", r.StatusCode, loc)
	}
	code := loc.Query().Get("code")

	// 7. PKCE salah ditolak.
	tok := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "redirect_uri": {redirect}, "client_id": {clientID}, "code_verifier": {"salah"}}
	r, _ = http.PostForm(srv.URL+"/api/oauth/token", tok)
	if r.StatusCode != 400 {
		t.Fatalf("bad verifier should fail, got %d", r.StatusCode)
	}

	// 8. Tukar code.
	tok.Set("code_verifier", verifier)
	r, _ = http.PostForm(srv.URL+"/api/oauth/token", tok)
	tokens := decode(t, r)
	access, _ := tokens["access_token"].(string)
	if !strings.HasPrefix(access, prefixAccess) || tokens["scope"] != "read" {
		t.Fatalf("tokens: %v", tokens)
	}

	// 9. Pakai access token: read-only -> 23 tool.
	list := decode(t, postJSON(t, srv.URL+"/api/mcp", map[string]any{"jsonrpc": "2.0", "id": 2, "method": "tools/list"}, map[string]string{"Authorization": "Bearer " + access}))
	tools := list["result"].(map[string]any)["tools"].([]any)
	if len(tools) != 23 {
		t.Fatalf("expected 23 read-only tools, got %d", len(tools))
	}

	// 10. Refresh token.
	r, _ = http.PostForm(srv.URL+"/api/oauth/token", url.Values{"grant_type": {"refresh_token"}, "refresh_token": {tokens["refresh_token"].(string)}, "client_id": {clientID}})
	refreshed := decode(t, r)
	if !strings.HasPrefix(refreshed["access_token"].(string), prefixAccess) {
		t.Fatalf("refresh: %v", refreshed)
	}

	// 11. Token rusak -> 401 invalid_token.
	res = postJSON(t, srv.URL+"/api/mcp", map[string]any{"jsonrpc": "2.0", "id": 3, "method": "tools/list"}, map[string]string{"Authorization": "Bearer " + access[:len(access)-4] + "AAAA"})
	if res.StatusCode != 401 || !strings.Contains(res.Header.Get("WWW-Authenticate"), "invalid_token") {
		t.Fatalf("tampered token should be 401 invalid_token, got %d", res.StatusCode)
	}

	// 12. Code / refresh token tidak bisa dipakai sebagai access token.
	for _, bogus := range []string{code, tokens["refresh_token"].(string)} {
		res = postJSON(t, srv.URL+"/api/mcp", map[string]any{"jsonrpc": "2.0", "id": 4, "method": "tools/list"}, map[string]string{"Authorization": "Bearer " + bogus})
		if res.StatusCode != 401 {
			t.Fatalf("non-access token should be 401, got %d", res.StatusCode)
		}
	}
}

func TestOAuthWriteScope(t *testing.T) {
	srv := newTestServer(t)
	defer srv.Close()
	redirect := "http://127.0.0.1:33418/callback"
	reg := decode(t, postJSON(t, srv.URL+"/api/oauth/register", map[string]any{"redirect_uris": []string{redirect}}, nil))
	verifier := "another-verifier-another-verifier-1234567"
	sum := sha256.Sum256([]byte(verifier))
	form := url.Values{
		"client_id": {reg["client_id"].(string)}, "redirect_uri": {redirect},
		"code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])}, "code_challenge_method": {"S256"},
		"username": {"A11.2020.00001"}, "password": {"benar"}, "write": {"1"}, "action": {"allow"},
	}
	r, _ := noRedirect.PostForm(srv.URL+"/api/oauth/authorize", form)
	loc, _ := url.Parse(r.Header.Get("Location"))
	r, _ = http.PostForm(srv.URL+"/api/oauth/token", url.Values{
		"grant_type": {"authorization_code"}, "code": {loc.Query().Get("code")}, "redirect_uri": {redirect}, "code_verifier": {verifier},
	})
	tokens := decode(t, r)
	if tokens["scope"] != "read write" {
		t.Fatalf("scope: %v", tokens["scope"])
	}
	list := decode(t, postJSON(t, srv.URL+"/api/mcp", map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, map[string]string{"Authorization": "Bearer " + tokens["access_token"].(string)}))
	if n := len(list["result"].(map[string]any)["tools"].([]any)); n != 29 {
		t.Fatalf("expected 29 tools, got %d", n)
	}
}

func TestRegisterRejectsBadRedirect(t *testing.T) {
	srv := newTestServer(t)
	defer srv.Close()
	for _, u := range []string{"http://evil.example/cb", "javascript:alert(1)", "https://x.example/cb#frag"} {
		res := postJSON(t, srv.URL+"/api/oauth/register", map[string]any{"redirect_uris": []string{u}}, nil)
		if res.StatusCode != 400 {
			t.Errorf("%s should be rejected, got %d", u, res.StatusCode)
		}
	}
}
