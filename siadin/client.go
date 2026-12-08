package siadin

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

var ErrUnauthorized = errors.New("Sesi login Anda telah berakhir. Silakan keluar dan masuk kembali.")

const defaultBaseURL = "https://api.dinus.ac.id/"

type Client struct {
	http    *http.Client
	baseURL string
	token   string
}

func NewClient(token string) *Client {
	return &Client{
		http:    &http.Client{Timeout: 180 * time.Second},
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
		switch res.StatusCode {
		case http.StatusBadRequest, http.StatusUnauthorized:
			return nil, errors.New("NIM atau password salah. Silakan periksa kembali.")
		case http.StatusTooManyRequests:
			return nil, errors.New("Terlalu banyak percobaan login. Silakan tunggu sebentar.")
		default:
			if res.StatusCode >= 500 {
				return nil, errors.New("Server SiAdin sedang mengalami gangguan. Silakan coba beberapa saat lagi.")
			}
			return nil, fmt.Errorf("Gagal masuk ke SiAdin (kode %d).", res.StatusCode)
		}
	}

	var resp LoginResponse
	if err := json.NewDecoder(res.Body).Decode(&resp); err != nil {
		return nil, errors.New("Respons server SiAdin tidak dapat dibaca.")
	}
	if resp.Data.AccessToken == "" {
		if resp.Message != "" {
			return nil, errors.New(resp.Message)
		}
		return nil, errors.New("Gagal mendapatkan sesi login dari SiAdin.")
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
		switch res.StatusCode {
		case http.StatusUnauthorized:
			return ErrUnauthorized
		case http.StatusForbidden:
			return errors.New("Anda tidak memiliki akses untuk membuka data ini.")
		case http.StatusNotFound:
			return errors.New("Data yang diminta tidak ditemukan.")
		default:
			if res.StatusCode >= 500 {
				return errors.New("Server SiAdin sedang mengalami gangguan. Silakan coba lagi nanti.")
			}
			return fmt.Errorf("Gagal memuat data dari SiAdin (kode %d).", res.StatusCode)
		}
	}

	if err := json.NewDecoder(res.Body).Decode(out); err != nil {
		return err
	}
	if mPtr, ok := out.(*map[string]interface{}); ok && mPtr != nil {
		if m := *mPtr; m != nil {
			if codeVal, hasCode := m["code"].(float64); hasCode && int(codeVal) == http.StatusUnauthorized {
				return ErrUnauthorized
			}
			if statusBool, hasStatus := m["status"].(bool); hasStatus && !statusBool {
				msg := strings.ToLower(fmt.Sprintf("%v", m["message"]))
				if strings.Contains(msg, "unauthenticated") ||
					strings.Contains(msg, "expired") ||
					strings.Contains(msg, "invalid token") {
					return ErrUnauthorized
				}
			}
		}
	}
	return nil
}

// Profil & Mahasiswa
func (c *Client) GetProfile(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/profile", &resp)
	return resp, err
}

func (c *Client) UpdateProfile(ctx context.Context, payload map[string]interface{}) (map[string]interface{}, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+"api/v1/siadin/update-profile", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized {
		return nil, ErrUnauthorized
	}
	if res.StatusCode == http.StatusUnauthorized {
		return nil, ErrUnauthorized
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		msg, _ := io.ReadAll(res.Body)
		return nil, fmt.Errorf("update profile failed status %d: %s", res.StatusCode, string(msg))
	}
	var resp map[string]interface{}
	if err := json.NewDecoder(res.Body).Decode(&resp); err != nil {
		return nil, err
	}
	return resp, nil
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

func (c *Client) GetPresensi(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/get-presensi", &resp)
	return resp, err
}

func (c *Client) postJSON(ctx context.Context, endpoint string, payload interface{}) (map[string]interface{}, error) {
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.baseURL+endpoint, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusUnauthorized {
		return nil, ErrUnauthorized
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		msg, _ := io.ReadAll(res.Body)
		return nil, fmt.Errorf("request failed status %d: %s", res.StatusCode, string(msg))
	}
	var resp map[string]interface{}
	if err := json.NewDecoder(res.Body).Decode(&resp); err != nil {
		return nil, err
	}
	return resp, nil
}

func onlinePresensiEndpoint(base string, jenis string) (string, error) {
	switch jenis {
	case "", "online":
		return base, nil
	case "matr":
		return base + "-matr", nil
	case "sa":
		return base + "-sa", nil
	default:
		return "", fmt.Errorf("jenis presensi tidak dikenal: %s", jenis)
	}
}

func (c *Client) GetKrsOnline(ctx context.Context, jenis string) (map[string]interface{}, error) {
	ep, err := onlinePresensiEndpoint("api/v1/siadin/get-krs-online", jenis)
	if err != nil {
		return nil, err
	}
	var resp map[string]interface{}
	err = c.request(ctx, http.MethodGet, ep, &resp)
	return resp, err
}

func (c *Client) SubmitAbsensiOnline(ctx context.Context, jenis string, payload map[string]interface{}) (map[string]interface{}, error) {
	ep, err := onlinePresensiEndpoint("api/v1/siadin/absensi-online", jenis)
	if err != nil {
		return nil, err
	}
	return c.postJSON(ctx, ep, payload)
}

func (c *Client) KonfirmasiRps(ctx context.Context, jenis string, idMaster string, payload map[string]interface{}) (map[string]interface{}, error) {
	ep, err := onlinePresensiEndpoint("api/v1/siadin/konfirmasi-rps", jenis)
	if err != nil {
		return nil, err
	}
	return c.postJSON(ctx, ep+"?id_master="+url.QueryEscape(idMaster), payload)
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

// Dinus Inside
func (c *Client) GetSertifikatEligibility(ctx context.Context) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, "api/v1/siadin/elegible-sertifikat", &resp)
	return resp, err
}

func (c *Client) download(ctx context.Context, endpoint string) ([]byte, int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL+endpoint, nil)
	if err != nil {
		return nil, 0, err
	}

	if c.token != "" {
		req.Header.Set("Authorization", "Bearer "+c.token)
	}

	res, err := c.http.Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer res.Body.Close()

	body, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, res.StatusCode, err
	}

	if res.StatusCode != http.StatusOK {
		return nil, res.StatusCode, errors.New(string(body))
	}

	return body, res.StatusCode, nil
}

func (c *Client) GetSertifikatDinusInsidePDF(ctx context.Context) ([]byte, int, error) {
	return c.download(ctx, "api/v1/siadin/get-sertifikat-dinusinside-pdf")
}

func (c *Client) GetCocardDinusInsidePDF(ctx context.Context) ([]byte, int, error) {
	return c.download(ctx, "api/v1/siadin/get-cocard-dinusinside-pdf")
}

func (c *Client) getEndpoint(ctx context.Context, endpoint string) (map[string]interface{}, error) {
	var resp map[string]interface{}
	err := c.request(ctx, http.MethodGet, endpoint, &resp)
	return resp, err
}

// Pengumuman
func (c *Client) GetInfoAkademik(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-list-infoakdmk-web")
}

func (c *Client) GetPengumumanAkademik(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-list-pengakdmk")
}

func (c *Client) GetPengumumanDosen(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/list-pengumuman-dosen")
}

// Riwayat Akademik & Kuisioner
func (c *Client) GetKrsLalu(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-krs-lalu")
}

func (c *Client) GetKhsLalu(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-khs-lalu")
}

func (c *Client) GetKuisionerUts(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-kuisioner-uts")
}

func (c *Client) GetKuisionerUas(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-kuisioner-uas")
}

// Keuangan & Administrasi Tambahan
func (c *Client) GetTagihanNonReg(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-tagihan-nonreg")
}

func (c *Client) GetPermohonanCuti(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-history-permohonan-cuti")
}

func (c *Client) GetPermohonanAktif(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-history-permohonan-aktif")
}

func (c *Client) GetPermohonanTunjangan(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/get-history-permohonan-tunjangan")
}

func (c *Client) GetStatusEticket(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/status-eticket")
}

func (c *Client) GetNoKTM(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/no-ktm")
}

func (c *Client) GetHeregistrasi(ctx context.Context) (map[string]interface{}, error) {
	return c.getEndpoint(ctx, "api/v1/siadin/heregistrasi")
}

// Unduh PDF Akademik & Surat
func (c *Client) GetKartuKrsPDF(ctx context.Context, ta string) ([]byte, int, error) {
	return c.download(ctx, "api/v1/siadin/get-kartu-krs?ta="+url.QueryEscape(ta))
}

func (c *Client) GetKartuKhsPDF(ctx context.Context, ta string) ([]byte, int, error) {
	return c.download(ctx, "api/v1/siadin/get-kartu-khs?ta="+url.QueryEscape(ta))
}

func (c *Client) GetTranskripPDF(ctx context.Context) ([]byte, int, error) {
	return c.download(ctx, "api/v1/siadin/get-transkrip-nilai")
}

func (c *Client) GetSuratPDF(ctx context.Context, id string, letterType string) ([]byte, int, error) {
	return c.download(ctx, "api/v1/siadin/get-surat?id="+url.QueryEscape(id)+"&letter_type="+url.QueryEscape(letterType))
}
