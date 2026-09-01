package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"siadin-api/siadin"
)

func Handler(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api")
	path = strings.TrimSuffix(path, "/")

	switch path {
	case "", "/":
		handleIndex(w, r)
	case "/login":
		handleLogin(w, r)
	case "/profile":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetProfile(ctx) })
	case "/mini-profile":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetMiniProfile(ctx) })
	case "/sisa-masa-studi":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetSisaMasaStudi(ctx) })
	case "/grafik":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetGrafik(ctx) })
	case "/jadwal-hari-ini":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetJadwalHariIni(ctx) })
	case "/jadwal-uts":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetJadwalUts(ctx) })
	case "/jadwal-uas":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetJadwalUas(ctx) })
	case "/krs":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKrs(ctx) })
	case "/khs":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKhs(ctx) })
	case "/transkrip":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetTranskrip(ctx) })
	case "/materi-ajar":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetMateriAjar(ctx) })
	case "/tagihan":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetTagihan(ctx) })
	case "/info-pembayaran":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetInfoPembayaran(ctx) })
	case "/skripsi":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetSkripsi(ctx) })
	case "/permohonan-surat":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPermohonanSurat(ctx) })
	default:
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
	}
}

func handleProxy(w http.ResponseWriter, r *http.Request, fn func(*siadin.Client, context.Context) (interface{}, error)) {
	client := getClient(r)
	data, err := fn(client, r.Context())
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, data)
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func handleIndex(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"name":    "siadin-api",
		"version": "1.0.0",
		"endpoints": []string{
			"POST /api/login",
			"GET  /api/profile",
			"GET  /api/mini-profile",
			"GET  /api/sisa-masa-studi",
			"GET  /api/grafik",
			"GET  /api/jadwal-hari-ini",
			"GET  /api/jadwal-uts",
			"GET  /api/jadwal-uas",
			"GET  /api/krs",
			"GET  /api/khs",
			"GET  /api/transkrip",
			"GET  /api/materi-ajar",
			"GET  /api/tagihan",
			"GET  /api/info-pembayaran",
			"GET  /api/skripsi",
			"GET  /api/permohonan-surat",
		},
	})
}

func handleLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}

	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}

	resp, err := siadin.Login(r.Context(), body.Username, body.Password)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
		return
	}

	writeJSON(w, http.StatusOK, resp)
}

func getClient(r *http.Request) *siadin.Client {
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	return siadin.NewClient(token)
}
