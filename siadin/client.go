package siadin

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"
)

const defaultBaseURL = "https://api.dinus.ac.id/"

type Client struct {
	http    *http.Client
	baseURL string
	token   string
}

func NewClient(token string) *Client {
	return &Client{
		http:    &http.Client{Timeout: 15 * time.Second},
		baseURL: defaultBaseURL,
		token:   token,
	}
}

type LoginResponse struct {
	Status  bool   `json:"status"`
	Message string `json:"message"`
	Data    struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
	} `json:"data"`
}

func Login(ctx context.Context, username, password string) (*LoginResponse, error) {
	payload := map[string]string{
		"username": username,
		"password": password,
	}
	body, _ := json.Marshal(payload)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, defaultBaseURL+"api/v1/siadin/login", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("login failed status %d", res.StatusCode)
	}

	var resp LoginResponse
	if err := json.NewDecoder(res.Body).Decode(&resp); err != nil {
		return nil, err
	}
	if resp.Data.AccessToken == "" {
		return nil, errors.New("empty token")
	}

	return &resp, nil
}

func (c *Client) request(ctx context.Context, method, endpoint string, out interface{}) error {
	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+endpoint, nil)
	if err != nil {
		return err
	}

	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}

	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("api request failed status %d", res.StatusCode)
	}

	return json.NewDecoder(res.Body).Decode(out)
}

// Profil & Mahasiswa
func (c *Client) GetProfile(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/profile", &resp)
	return resp, err
}

func (c *Client) GetMiniProfile(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-mini-profile", &resp)
	return resp, err
}

func (c *Client) GetSisaMasaStudi(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-sisa-masa-studi", &resp)
	return resp, err
}

func (c *Client) GetGrafik(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-grafik", &resp)
	return resp, err
}

// Perkuliahan & Nilai
func (c *Client) GetJadwalHariIni(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-jadwal-hari-ini", &resp)
	return resp, err
}

func (c *Client) GetJadwalUts(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-jadwal-uts", &resp)
	return resp, err
}

func (c *Client) GetJadwalUas(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-jadwal-uas", &resp)
	return resp, err
}

func (c *Client) GetKrs(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-krs", &resp)
	return resp, err
}

func (c *Client) GetKhs(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-khs", &resp)
	return resp, err
}

func (c *Client) GetTranskrip(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-transkrip", &resp)
	return resp, err
}

func (c *Client) GetMateriAjar(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-materi-ajar", &resp)
	return resp, err
}

// Keuangan
func (c *Client) GetTagihan(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-tagihan", &resp)
	return resp, err
}

func (c *Client) GetInfoPembayaran(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-info-pembayaranweb", &resp)
	return resp, err
}

// Skripsi & Surat
func (c *Client) GetSkripsi(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-skripsi", &resp)
	return resp, err
}

func (c *Client) GetPermohonanSurat(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-permohonan-surat", &resp)
	return resp, err
}
