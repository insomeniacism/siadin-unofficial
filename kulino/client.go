package kulino

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
)

const (
	kulinoBaseURL = "https://kulino.dinus.ac.id"
	santunOrigin  = "https://santun.dinus.ac.id"
)

var (
	errMobileRedirect = errors.New("mobile redirect intercepted")
	reOAuthLink       = regexp.MustCompile(`href="(https://kulino\.dinus\.ac\.id/auth/oauth2/login\.php\?[^"]+)"`)
	reCSRF            = regexp.MustCompile(`name="csrfmiddlewaretoken"\s+value="([^"]+)"`)
	reNext            = regexp.MustCompile(`name="next"\s+value="([^"]+)"`)
	reInputTag        = regexp.MustCompile(`(?i)<input[^>]+>`)
	reAttrName        = regexp.MustCompile(`name="([^"]+)"`)
	reAttrValue       = regexp.MustCompile(`value="([^"]*)"`)
	reUserID          = regexp.MustCompile(`"userId":(\d+)`)
)

type LoginResult struct {
	WSToken string `json:"wstoken"`
	UserID  int    `json:"userid"`
}

type Client struct {
	http  *http.Client
	token string
}

func NewClient(token string) *Client {
	return &Client{
		http:  &http.Client{Timeout: 60 * time.Second},
		token: token,
	}
}

func randomPassport() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func LoginDirect(ctx context.Context, username, password string) (*LoginResult, error) {
	form := url.Values{}
	form.Set("username", username)
	form.Set("password", password)
	form.Set("service", "moodle_mobile_app")

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, kulinoBaseURL+"/login/token.php", strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")

	hc := &http.Client{Timeout: 30 * time.Second}
	res, err := hc.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	var body struct {
		Token string `json:"token"`
		Error string `json:"error"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return nil, err
	}
	if body.Token == "" {
		if body.Error != "" {
			return nil, errors.New(body.Error)
		}
		return nil, errors.New("gagal login langsung ke Kulino")
	}

	info, err := NewClient(body.Token).GetSiteInfo(ctx)
	if err != nil {
		return nil, err
	}
	uid := 0
	if v, ok := info["userid"].(float64); ok {
		uid = int(v)
	}
	return &LoginResult{
		WSToken: body.Token,
		UserID:  uid,
	}, nil
}

func LoginAuto(ctx context.Context, username, password string) (*LoginResult, error) {
	if res, err := LoginDirect(ctx, username, password); err == nil {
		return res, nil
	}
	return LoginViaSantun(ctx, username, password)
}

func LoginViaSantun(ctx context.Context, username, password string) (*LoginResult, error) {
	jar, err := cookiejar.New(nil)
	if err != nil {
		return nil, err
	}

	var interceptedLocation string
	hc := &http.Client{
		Timeout: 60 * time.Second,
		Jar:     jar,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if req.URL.Scheme != "http" && req.URL.Scheme != "https" {
				interceptedLocation = req.URL.String()
				return errMobileRedirect
			}
			if len(via) >= 12 {
				return errors.New("too many redirects")
			}
			return nil
		},
	}

	// 1. Fetch Kulino login page and extract SANTUN OAuth2 URL
	req1, err := http.NewRequestWithContext(ctx, http.MethodGet, kulinoBaseURL+"/login/index.php", nil)
	if err != nil {
		return nil, err
	}
	res1, err := hc.Do(req1)
	if err != nil {
		return nil, err
	}
	b1, _ := io.ReadAll(res1.Body)
	res1.Body.Close()

	mOAuth := reOAuthLink.FindSubmatch(b1)
	if len(mOAuth) < 2 {
		return nil, errors.New("link login SANTUN tidak ditemukan di Kulino")
	}
	oauthURL := html.UnescapeString(string(mOAuth[1]))

	// 2. Follow OAuth2 URL to SANTUN login page
	req2, err := http.NewRequestWithContext(ctx, http.MethodGet, oauthURL, nil)
	if err != nil {
		return nil, err
	}
	res2, err := hc.Do(req2)
	if err != nil {
		return nil, err
	}
	santunLoginURL := res2.Request.URL.String()
	b2, _ := io.ReadAll(res2.Body)
	res2.Body.Close()

	mCSRF := reCSRF.FindSubmatch(b2)
	if len(mCSRF) < 2 {
		return nil, errors.New("csrf token SANTUN tidak ditemukan")
	}

	form := url.Values{}
	form.Set("csrfmiddlewaretoken", string(mCSRF[1]))
	form.Set("username", username)
	form.Set("password", password)
	if mNext := reNext.FindSubmatch(b2); len(mNext) >= 2 {
		form.Set("next", html.UnescapeString(string(mNext[1])))
	}

	// 3. Submit credentials to SANTUN
	req3, err := http.NewRequestWithContext(ctx, http.MethodPost, santunLoginURL, strings.NewReader(form.Encode()))
	if err != nil {
		return nil, err
	}
	req3.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req3.Header.Set("Referer", santunLoginURL)
	req3.Header.Set("Origin", santunOrigin)

	res3, err := hc.Do(req3)
	if err != nil {
		return nil, err
	}
	afterLoginURL := res3.Request.URL.String()
	b3, _ := io.ReadAll(res3.Body)
	res3.Body.Close()
	html3 := string(b3)

	// 4. Handle first-time OAuth2 consent screen if present
	if strings.Contains(html3, "Persetujuan akses") {
		cForm := url.Values{}
		for _, tag := range reInputTag.FindAllString(html3, -1) {
			if strings.Contains(strings.ToLower(tag), `type="submit"`) {
				continue
			}
			nm := reAttrName.FindStringSubmatch(tag)
			if len(nm) < 2 {
				continue
			}
			val := ""
			if vm := reAttrValue.FindStringSubmatch(tag); len(vm) >= 2 {
				val = html.UnescapeString(vm[1])
			}
			cForm.Set(nm[1], val)
		}
		cForm.Set("allow", "Authorize")

		reqC, err := http.NewRequestWithContext(ctx, http.MethodPost, afterLoginURL, strings.NewReader(cForm.Encode()))
		if err != nil {
			return nil, err
		}
		reqC.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		reqC.Header.Set("Referer", afterLoginURL)
		reqC.Header.Set("Origin", santunOrigin)

		resC, err := hc.Do(reqC)
		if err != nil {
			return nil, err
		}
		bC, _ := io.ReadAll(resC.Body)
		resC.Body.Close()
		html3 = string(bC)
	}

	mUID := reUserID.FindStringSubmatch(html3)
	if len(mUID) < 2 || mUID[1] == "0" {
		return nil, errors.New("login SANTUN gagal: periksa username atau password")
	}
	uid, _ := strconv.Atoi(mUID[1])

	// 5. Launch Moodle Mobile SSO to obtain persistent wstoken
	launchURL := fmt.Sprintf(
		"%s/admin/tool/mobile/launch.php?service=moodle_mobile_app&passport=%s&urlscheme=moodlemobile",
		kulinoBaseURL,
		randomPassport(),
	)
	req5, err := http.NewRequestWithContext(ctx, http.MethodGet, launchURL, nil)
	if err != nil {
		return nil, err
	}
	res5, err := hc.Do(req5)
	if res5 != nil {
		res5.Body.Close()
	}
	if err != nil && !errors.Is(err, errMobileRedirect) {
		return nil, err
	}
	if !strings.Contains(interceptedLocation, "token=") {
		return nil, errors.New("gagal mendapatkan token Moodle Mobile dari Kulino")
	}

	parts := strings.SplitN(interceptedLocation, "token=", 2)
	rawTokenB64 := strings.SplitN(parts[1], "&", 2)[0]
	decoded, err := base64.StdEncoding.DecodeString(rawTokenB64)
	if err != nil {
		decoded, err = base64.RawStdEncoding.DecodeString(rawTokenB64)
		if err != nil {
			return nil, fmt.Errorf("gagal decode token kulino: %w", err)
		}
	}
	segments := strings.Split(string(decoded), ":::")
	if len(segments) < 2 || segments[1] == "" {
		return nil, errors.New("format token kulino tidak valid")
	}

	return &LoginResult{
		WSToken: segments[1],
		UserID:  uid,
	}, nil
}

func (c *Client) decodeWSResponse(req *http.Request) (interface{}, error) {
	res, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("kulino api status %d", res.StatusCode)
	}
	var out interface{}
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		return nil, err
	}
	if m, ok := out.(map[string]interface{}); ok {
		if msg, hasErr := m["message"]; hasErr && m["exception"] != nil {
			return nil, fmt.Errorf("%v", msg)
		}
	}
	return out, nil
}

func (c *Client) buildWSParams(wsFunction string, params map[string]string) url.Values {
	q := url.Values{}
	q.Set("wstoken", c.token)
	q.Set("wsfunction", wsFunction)
	q.Set("moodlewsrestformat", "json")
	for k, v := range params {
		q.Set(k, v)
	}
	return q
}

func (c *Client) Call(ctx context.Context, wsFunction string, params map[string]string) (interface{}, error) {
	u, _ := url.Parse(kulinoBaseURL + "/webservice/rest/server.php")
	u.RawQuery = c.buildWSParams(wsFunction, params).Encode()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, err
	}
	return c.decodeWSResponse(req)
}

func (c *Client) CallPost(ctx context.Context, wsFunction string, params map[string]string) (interface{}, error) {
	form := c.buildWSParams(wsFunction, params).Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, kulinoBaseURL+"/webservice/rest/server.php", strings.NewReader(form))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	return c.decodeWSResponse(req)
}

func (c *Client) GetSiteInfo(ctx context.Context) (map[string]interface{}, error) {
	res, err := c.Call(ctx, "core_webservice_get_site_info", nil)
	if err != nil {
		return nil, err
	}
	m, ok := res.(map[string]interface{})
	if !ok {
		return nil, errors.New("invalid site info response")
	}
	return m, nil
}

func (c *Client) DownloadFile(ctx context.Context, rawURL string) ([]byte, string, string, error) {
	if !strings.HasPrefix(rawURL, kulinoBaseURL+"/") {
		return nil, "", "", errors.New("invalid kulino file url")
	}
	u, err := url.Parse(rawURL)
	if err != nil {
		return nil, "", "", err
	}
	q := u.Query()
	q.Set("token", c.token)
	u.RawQuery = q.Encode()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, "", "", err
	}
	res, err := c.http.Do(req)
	if err != nil {
		return nil, "", "", err
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return nil, "", "", fmt.Errorf("download failed status %d", res.StatusCode)
	}
	data, err := io.ReadAll(res.Body)
	if err != nil {
		return nil, "", "", err
	}
	ct := res.Header.Get("Content-Type")
	if ct == "" {
		ct = "application/octet-stream"
	}
	filename := path.Base(u.Path)
	if filename == "" || filename == "." || filename == "/" {
		filename = "file"
	}
	return data, ct, filename, nil
}

func (c *Client) UploadFileToDraft(ctx context.Context, itemID int, filename string, fileData []byte) (int, error) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	if itemID > 0 {
		if err := mw.WriteField("itemid", strconv.Itoa(itemID)); err != nil {
			return 0, err
		}
	}
	fw, err := mw.CreateFormFile("file_1", filename)
	if err != nil {
		return 0, err
	}
	if _, err := fw.Write(fileData); err != nil {
		return 0, err
	}
	if err := mw.Close(); err != nil {
		return 0, err
	}

	uploadURL := fmt.Sprintf("%s/webservice/upload.php?token=%s", kulinoBaseURL, url.QueryEscape(c.token))
	if itemID > 0 {
		uploadURL += "&itemid=" + strconv.Itoa(itemID)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, uploadURL, &body)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())

	res, err := c.http.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()

	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("upload failed status %d", res.StatusCode)
	}

	var uploaded []struct {
		ItemID int    `json:"itemid"`
		Error  string `json:"error"`
	}
	raw, err := io.ReadAll(res.Body)
	if err != nil {
		return 0, err
	}
	if err := json.Unmarshal(raw, &uploaded); err != nil {
		// Moodle membalas objek (bukan array) saat upload ditolak, mis. file terlalu besar.
		var failed struct {
			Error string `json:"error"`
		}
		if json.Unmarshal(raw, &failed) == nil && failed.Error != "" {
			return 0, errors.New(failed.Error)
		}
		return 0, err
	}
	if len(uploaded) == 0 {
		return 0, errors.New("upload returned empty response")
	}
	if uploaded[0].Error != "" {
		return 0, errors.New(uploaded[0].Error)
	}
	return uploaded[0].ItemID, nil
}

func (c *Client) UploadFile(ctx context.Context, filename string, fileData []byte) (int, error) {
	return c.UploadFileToDraft(ctx, 0, filename, fileData)
}

func (c *Client) GetUnusedDraftItemID(ctx context.Context) (int, error) {
	res, err := c.Call(ctx, "core_files_get_unused_draft_itemid", nil)
	if err != nil {
		return 0, err
	}
	m, ok := res.(map[string]interface{})
	if !ok {
		return 0, errors.New("invalid draft itemid response")
	}
	if v, ok := m["itemid"].(float64); ok && v > 0 {
		return int(v), nil
	}
	return 0, errors.New("gagal membuat area draft kosong")
}

func (c *Client) FinalizeAssignmentSubmission(ctx context.Context, assignID int) error {
	submitParams := map[string]string{
		"assignmentid":              strconv.Itoa(assignID),
		"acceptsubmissionstatement": "1",
	}
	_, err := c.CallPost(ctx, "mod_assign_submit_for_grading", submitParams)
	return err
}

func (c *Client) SaveAssignmentSubmission(ctx context.Context, assignID, itemID int, submit bool) error {
	params := map[string]string{
		"assignmentid":                  strconv.Itoa(assignID),
		"plugindata[files_filemanager]": strconv.Itoa(itemID),
	}
	if _, err := c.CallPost(ctx, "mod_assign_save_submission", params); err != nil {
		return err
	}
	if submit {
		if err := c.FinalizeAssignmentSubmission(ctx, assignID); err != nil {
			msg := strings.ToLower(err.Error())
			// Some assignments without draft confirmation auto-submit on save and reject submit_for_grading
			if !strings.Contains(msg, "nothing was submitted") && !strings.Contains(msg, "already") {
				return err
			}
		}
	}
	return nil
}

func (c *Client) SaveOnlineTextSubmission(ctx context.Context, assignID int, htmlText string) error {
	params := map[string]string{
		"assignmentid":                          strconv.Itoa(assignID),
		"plugindata[onlinetext_editor][text]":   htmlText,
		"plugindata[onlinetext_editor][format]": "1",
		"plugindata[onlinetext_editor][itemid]": "0",
	}
	_, err := c.CallPost(ctx, "mod_assign_save_submission", params)
	return err
}

func (c *Client) RemoveAssignmentSubmission(ctx context.Context, assignID int) error {
	emptyDraftID, err := c.GetUnusedDraftItemID(ctx)
	if err != nil {
		return err
	}
	aidStr := strconv.Itoa(assignID)
	draftStr := strconv.Itoa(emptyDraftID)

	attempts := []map[string]string{
		{
			"assignmentid":                          aidStr,
			"plugindata[files_filemanager]":         draftStr,
			"plugindata[onlinetext_editor][text]":   "",
			"plugindata[onlinetext_editor][format]": "1",
			"plugindata[onlinetext_editor][itemid]": "0",
		},
		{
			"assignmentid":                  aidStr,
			"plugindata[files_filemanager]": draftStr,
		},
		{
			"assignmentid":                          aidStr,
			"plugindata[onlinetext_editor][text]":   "",
			"plugindata[onlinetext_editor][format]": "1",
			"plugindata[onlinetext_editor][itemid]": "0",
		},
	}

	var lastErr error
	for _, params := range attempts {
		if _, err := c.CallPost(ctx, "mod_assign_save_submission", params); err == nil {
			return nil
		} else {
			lastErr = err
		}
	}
	return lastErr
}

func (c *Client) UpdateActivityCompletion(ctx context.Context, cmid int, completed bool) error {
	val := "0"
	if completed {
		val = "1"
	}
	_, err := c.CallPost(ctx, "core_completion_update_activity_completion_status_manually", map[string]string{
		"cmid":      strconv.Itoa(cmid),
		"completed": val,
	})
	return err
}
