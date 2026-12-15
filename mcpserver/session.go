package mcpserver

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strings"
	"sync"
	"time"

	"siadin-api/kulino"
	"siadin-api/siadin"
)

// Credentials menentukan cara MCP mengakses SiAdin & Kulino atas nama mahasiswa.
// Isi Username+Password (login otomatis + token di-cache), atau token langsung.
type Credentials struct {
	Username    string
	Password    string
	SiadinToken string
	KulinoToken string
}

func (c Credentials) hasPassword() bool { return c.Username != "" && c.Password != "" }
func (c Credentials) empty() bool {
	return !c.hasPassword() && c.SiadinToken == "" && c.KulinoToken == ""
}

var errNoCredentials = errors.New("kredensial belum dikonfigurasi: kirim header Authorization (Basic base64(NIM:password) atau Bearer <token SiAdin>) dan/atau X-Kulino-Token, atau set SIADIN_USERNAME & SIADIN_PASSWORD untuk mode stdio")

const (
	siadinTokenTTL = 30 * time.Minute
	kulinoTokenTTL = 12 * time.Hour
)

type cachedTokens struct {
	siadin    string
	siadinExp time.Time
	kulino    string
	kulinoExp time.Time
}

// Cache token per akun (kunci = hash NIM+password) agar instance yang tetap hangat
// tidak perlu login ulang di setiap tool call.
var (
	tokenCacheMu sync.Mutex
	tokenCache   = map[string]*cachedTokens{}
)

type session struct {
	creds Credentials
	key   string
	mu    sync.Mutex
}

func newSession(creds Credentials) *session {
	s := &session{creds: creds}
	if creds.hasPassword() {
		sum := sha256.Sum256([]byte(creds.Username + "\x00" + creds.Password))
		s.key = hex.EncodeToString(sum[:])
	}
	return s
}

func (s *session) cached() *cachedTokens {
	tokenCacheMu.Lock()
	defer tokenCacheMu.Unlock()
	t := tokenCache[s.key]
	if t == nil {
		t = &cachedTokens{}
		tokenCache[s.key] = t
	}
	return t
}

func (s *session) siadinClient(ctx context.Context) (*siadin.Client, error) {
	if s.creds.SiadinToken != "" {
		return siadin.NewClient(s.creds.SiadinToken), nil
	}
	if !s.creds.hasPassword() {
		return nil, errNoCredentials
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.cached()
	tokenCacheMu.Lock()
	tok, exp := t.siadin, t.siadinExp
	tokenCacheMu.Unlock()
	if tok != "" && time.Now().Before(exp) {
		return siadin.NewClient(tok), nil
	}
	res, err := siadin.Login(ctx, s.creds.Username, s.creds.Password)
	if err != nil {
		return nil, err
	}
	tokenCacheMu.Lock()
	t.siadin, t.siadinExp = res.Data.AccessToken, time.Now().Add(siadinTokenTTL)
	tokenCacheMu.Unlock()
	return siadin.NewClient(res.Data.AccessToken), nil
}

func (s *session) kulinoClient(ctx context.Context) (*kulino.Client, error) {
	if s.creds.KulinoToken != "" {
		return kulino.NewClient(s.creds.KulinoToken), nil
	}
	if !s.creds.hasPassword() {
		return nil, errNoCredentials
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	t := s.cached()
	tokenCacheMu.Lock()
	tok, exp := t.kulino, t.kulinoExp
	tokenCacheMu.Unlock()
	if tok != "" && time.Now().Before(exp) {
		return kulino.NewClient(tok), nil
	}
	res, err := kulino.LoginAuto(ctx, s.creds.Username, s.creds.Password)
	if err != nil {
		return nil, err
	}
	tokenCacheMu.Lock()
	t.kulino, t.kulinoExp = res.WSToken, time.Now().Add(kulinoTokenTTL)
	tokenCacheMu.Unlock()
	return kulino.NewClient(res.WSToken), nil
}

// invalidate menghapus token cache setelah server menolak token, agar percobaan
// berikutnya login ulang. Hanya bermakna bila kredensialnya NIM+password.
func (s *session) invalidate(service string) bool {
	if !s.creds.hasPassword() {
		return false
	}
	t := s.cached()
	tokenCacheMu.Lock()
	defer tokenCacheMu.Unlock()
	switch service {
	case "siadin":
		t.siadin = ""
	case "kulino":
		t.kulino = ""
	}
	return true
}

func isKulinoTokenError(err error) bool {
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "invalid token") || strings.Contains(msg, "invalidtoken") || strings.Contains(msg, "token not found")
}

// primeSiadinToken mengisi cache dengan token hasil login (mis. dari halaman OAuth)
// agar tool call pertama tidak perlu login ulang.
func primeSiadinToken(creds Credentials, token string) {
	if token == "" || !creds.hasPassword() {
		return
	}
	s := newSession(creds)
	t := s.cached()
	tokenCacheMu.Lock()
	t.siadin, t.siadinExp = token, time.Now().Add(siadinTokenTTL)
	tokenCacheMu.Unlock()
}
