package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"siadin-api/docs"
	"siadin-api/kulino"
	"siadin-api/mcpserver"
	"siadin-api/siadin"
)

var mcpHandler = mcpserver.NewHTTPHandler()

func Handler(w http.ResponseWriter, r *http.Request) {
	if strings.HasPrefix(r.URL.Path, "/.well-known/") || strings.HasPrefix(r.URL.Path, "/api/oauth/") {
		mcpHandler.ServeOAuth(w, r)
		return
	}

	path := strings.TrimPrefix(r.URL.Path, "/api")
	path = strings.TrimSuffix(path, "/")

	switch path {
	case "", "/":
		handleIndex(w, r)
	case "/openapi.json":
		handleOpenAPISpec(w, r)
	case "/docs":
		handleScalarDocs(w, r)
	case "/mcp":
		mcpHandler.ServeHTTP(w, r)
	case "/login":
		handleLogin(w, r)
	case "/profile":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetProfile(ctx) })
	case "/update-profile":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		var payload map[string]interface{}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) {
			return c.UpdateProfile(ctx, payload)
		})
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
	case "/presensi":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPresensi(ctx) })
	case "/krs-online":
		jenis := r.URL.Query().Get("jenis")
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKrsOnline(ctx, jenis) })
	case "/absensi-online":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		var payload map[string]interface{}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		jenis, _ := payload["jenis"].(string)
		delete(payload, "jenis")
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) {
			return c.SubmitAbsensiOnline(ctx, jenis, payload)
		})
	case "/konfirmasi-rps":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		var payload map[string]interface{}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		jenis, _ := payload["jenis"].(string)
		var idMaster string
		switch v := payload["id_master"].(type) {
		case string:
			idMaster = v
		case float64:
			idMaster = strconv.FormatInt(int64(v), 10)
		}
		if idMaster == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id_master is required"})
			return
		}
		delete(payload, "jenis")
		delete(payload, "id_master")
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) {
			return c.KonfirmasiRps(ctx, jenis, idMaster, payload)
		})
	case "/tagihan":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetTagihan(ctx) })
	case "/info-pembayaran":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetInfoPembayaran(ctx) })
	case "/skripsi":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetSkripsi(ctx) })
	case "/permohonan-surat":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPermohonanSurat(ctx) })
	case "/sertifikat-eligibility":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetSertifikatEligibility(ctx) })
	case "/sertifikat-dinus-inside":
		handleDownload(w, r, "sertifikat_dinusinside.pdf", func(c *siadin.Client, ctx context.Context) ([]byte, int, error) { return c.GetSertifikatDinusInsidePDF(ctx) })
	case "/cocard-dinus-inside":
		handleDownload(w, r, "cocard_dinusinside.pdf", func(c *siadin.Client, ctx context.Context) ([]byte, int, error) { return c.GetCocardDinusInsidePDF(ctx) })
	case "/info-akademik":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetInfoAkademik(ctx) })
	case "/pengumuman-akademik":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPengumumanAkademik(ctx) })
	case "/pengumuman-dosen":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPengumumanDosen(ctx) })
	case "/krs-lalu":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKrsLalu(ctx) })
	case "/khs-lalu":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKhsLalu(ctx) })
	case "/kuisioner-uts":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKuisionerUts(ctx) })
	case "/kuisioner-uas":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetKuisionerUas(ctx) })
	case "/tagihan-nonreg":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetTagihanNonReg(ctx) })
	case "/permohonan-cuti":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPermohonanCuti(ctx) })
	case "/permohonan-aktif":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPermohonanAktif(ctx) })
	case "/permohonan-tunjangan":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetPermohonanTunjangan(ctx) })
	case "/status-eticket":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetStatusEticket(ctx) })
	case "/no-ktm":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetNoKTM(ctx) })
	case "/heregistrasi":
		handleProxy(w, r, func(c *siadin.Client, ctx context.Context) (interface{}, error) { return c.GetHeregistrasi(ctx) })
	case "/kartu-krs":
		ta := r.URL.Query().Get("ta")
		if ta == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ta is required"})
			return
		}
		handleDownload(w, r, "kartu_krs_"+ta+".pdf", func(c *siadin.Client, ctx context.Context) ([]byte, int, error) { return c.GetKartuKrsPDF(ctx, ta) })
	case "/kartu-khs":
		ta := r.URL.Query().Get("ta")
		if ta == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "ta is required"})
			return
		}
		handleDownload(w, r, "kartu_khs_"+ta+".pdf", func(c *siadin.Client, ctx context.Context) ([]byte, int, error) { return c.GetKartuKhsPDF(ctx, ta) })
	case "/transkrip-pdf":
		handleDownload(w, r, "transkrip_nilai.pdf", func(c *siadin.Client, ctx context.Context) ([]byte, int, error) { return c.GetTranskripPDF(ctx) })
	case "/surat-pdf":
		id := r.URL.Query().Get("id")
		letterType := r.URL.Query().Get("letter_type")
		if id == "" || letterType == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "id and letter_type are required"})
			return
		}
		handleDownload(w, r, "surat_"+letterType+"_"+id+".pdf", func(c *siadin.Client, ctx context.Context) ([]byte, int, error) { return c.GetSuratPDF(ctx, id, letterType) })
	case "/kulino/login":
		handleKulinoLogin(w, r)
	case "/kulino/courses":
		handleKulinoCourses(w, r)
	case "/kulino/events":
		since := strconv.FormatInt(time.Now().Add(-7*24*time.Hour).Unix(), 10)
		handleKulinoWS(w, r, "core_calendar_get_action_events_by_timesort", map[string]string{
			"limitnum":     "20",
			"timesortfrom": since,
		})
	case "/kulino/course-contents":
		courseID := r.URL.Query().Get("courseid")
		if courseID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "courseid is required"})
			return
		}
		handleKulinoWS(w, r, "core_course_get_contents", map[string]string{"courseid": courseID})
	case "/kulino/file":
		handleKulinoFile(w, r)
	case "/kulino/assign":
		courseID := r.URL.Query().Get("courseid")
		if courseID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "courseid is required"})
			return
		}
		handleKulinoWS(w, r, "mod_assign_get_assignments", map[string]string{"courseids[0]": courseID})
	case "/kulino/assign-status":
		assignID := r.URL.Query().Get("assignid")
		if assignID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "assignid is required"})
			return
		}
		handleKulinoWS(w, r, "mod_assign_get_submission_status", map[string]string{"assignid": assignID})
	case "/kulino/assign-submit":
		handleKulinoAssignSubmit(w, r)
	case "/kulino/forum":
		forumID := r.URL.Query().Get("forumid")
		if forumID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "forumid is required"})
			return
		}
		handleKulinoWS(w, r, "mod_forum_get_forum_discussions", map[string]string{"forumid": forumID})
	case "/kulino/forum-posts":
		discussionID := r.URL.Query().Get("discussionid")
		if discussionID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "discussionid is required"})
			return
		}
		handleKulinoWS(w, r, "mod_forum_get_discussion_posts", map[string]string{"discussionid": discussionID})
	case "/kulino/forum-reply":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		var body struct {
			PostID  int    `json:"postid"`
			Subject string `json:"subject"`
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		if body.PostID <= 0 || strings.TrimSpace(body.Message) == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "postid and message are required"})
			return
		}
		handleKulinoWS(w, r, "mod_forum_add_discussion_post", map[string]string{
			"postid":  strconv.Itoa(body.PostID),
			"subject": body.Subject,
			"message": body.Message,
		})
	case "/kulino/forum-new":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		var body struct {
			ForumID int    `json:"forumid"`
			Subject string `json:"subject"`
			Message string `json:"message"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		if body.ForumID <= 0 || strings.TrimSpace(body.Subject) == "" || strings.TrimSpace(body.Message) == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "forumid, subject, and message are required"})
			return
		}
		handleKulinoWS(w, r, "mod_forum_add_discussion", map[string]string{
			"forumid": strconv.Itoa(body.ForumID),
			"subject": body.Subject,
			"message": body.Message,
		})
	case "/kulino/groups":
		courseID := r.URL.Query().Get("courseid")
		if courseID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "courseid is required"})
			return
		}
		handleKulinoWithUID(w, r, "core_group_get_course_user_groups", func(uid string) map[string]string {
			return map[string]string{"courseid": courseID, "userid": uid}
		})
	case "/kulino/grades":
		courseID := r.URL.Query().Get("courseid")
		if courseID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "courseid is required"})
			return
		}
		handleKulinoWithUID(w, r, "gradereport_user_get_grade_items", func(uid string) map[string]string {
			return map[string]string{"courseid": courseID, "userid": uid}
		})
	case "/kulino/notifications":
		handleKulinoWithUID(w, r, "message_popup_get_popup_notifications", func(uid string) map[string]string {
			return map[string]string{"useridto": uid, "limit": "20"}
		})
	case "/kulino/assign-submit-text":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		token := getKulinoToken(r)
		if token == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
			return
		}
		var body struct {
			AssignID int    `json:"assignid"`
			Text     string `json:"text"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
			return
		}
		if body.AssignID <= 0 || strings.TrimSpace(body.Text) == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "assignid and text are required"})
			return
		}
		if err := kulino.NewClient(token).SaveOnlineTextSubmission(r.Context(), body.AssignID, body.Text); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"status": true})
	case "/kulino/assign-remove":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		token := getKulinoToken(r)
		if token == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
			return
		}
		var body struct {
			AssignID int `json:"assignid"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.AssignID <= 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "assignid is required"})
			return
		}
		if err := kulino.NewClient(token).RemoveAssignmentSubmission(r.Context(), body.AssignID); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"status": true})
	case "/kulino/assign-finalize":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		token := getKulinoToken(r)
		if token == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
			return
		}
		var body struct {
			AssignID int `json:"assignid"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.AssignID <= 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "assignid is required"})
			return
		}
		if err := kulino.NewClient(token).FinalizeAssignmentSubmission(r.Context(), body.AssignID); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"status": true})
	case "/kulino/completion":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		token := getKulinoToken(r)
		if token == "" {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
			return
		}
		var body struct {
			CMID      int  `json:"cmid"`
			Completed bool `json:"completed"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CMID <= 0 {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cmid is required"})
			return
		}
		if err := kulino.NewClient(token).UpdateActivityCompletion(r.Context(), body.CMID, body.Completed); err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]interface{}{"status": true})
	case "/kulino/assign-comments":
		cmid := r.URL.Query().Get("cmid")
		itemID := r.URL.Query().Get("itemid")
		if cmid == "" || itemID == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cmid and itemid are required"})
			return
		}
		handleKulinoWS(w, r, "core_comment_get_comments", map[string]string{
			"contextlevel": "module",
			"instanceid":   cmid,
			"component":    "assignsubmission_comments",
			"itemid":       itemID,
			"area":         "submission_comments",
			"page":         "0",
		})
	case "/kulino/assign-comment":
		if r.Method != http.MethodPost {
			writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
			return
		}
		var body struct {
			CMID    int    `json:"cmid"`
			ItemID  int    `json:"itemid"`
			Content string `json:"content"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.CMID <= 0 || body.ItemID <= 0 || strings.TrimSpace(body.Content) == "" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "cmid, itemid, and content are required"})
			return
		}
		handleKulinoWS(w, r, "core_comment_add_comments", map[string]string{
			"comments[0][contextlevel]": "module",
			"comments[0][instanceid]":   strconv.Itoa(body.CMID),
			"comments[0][component]":    "assignsubmission_comments",
			"comments[0][itemid]":       strconv.Itoa(body.ItemID),
			"comments[0][area]":         "submission_comments",
			"comments[0][content]":      strings.TrimSpace(body.Content),
		})
	default:
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
	}
}

func getBearerToken(r *http.Request) string {
	return strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
}

func handleProxy(w http.ResponseWriter, r *http.Request, fn func(*siadin.Client, context.Context) (interface{}, error)) {
	if getBearerToken(r) == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Sesi login tidak ditemukan. Silakan masuk kembali."})
		return
	}
	client := getClient(r)
	data, err := fn(client, r.Context())
	if err != nil {
		if errors.Is(err, siadin.ErrUnauthorized) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, data)
}

func handleDownload(w http.ResponseWriter, r *http.Request, filename string, fn func(*siadin.Client, context.Context) ([]byte, int, error)) {
	if getBearerToken(r) == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "Sesi login tidak ditemukan. Silakan masuk kembali."})
		return
	}
	client := getClient(r)
	data, status, err := fn(client, r.Context())
	if err != nil {
		if status == http.StatusUnauthorized || errors.Is(err, siadin.ErrUnauthorized) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": siadin.ErrUnauthorized.Error()})
			return
		}
		if status == 0 {
			status = http.StatusInternalServerError
		}
		writeJSON(w, status, map[string]string{"error": err.Error()})
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+filename+`"`)
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Write(data)
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func getKulinoToken(r *http.Request) string {
	return strings.TrimSpace(r.Header.Get("X-Kulino-Token"))
}

func handleKulinoLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid json"})
		return
	}
	res, err := kulino.LoginAuto(r.Context(), body.Username, body.Password)
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"data": res})
}

func handleKulinoWithUID(w http.ResponseWriter, r *http.Request, wsFn string, buildParams func(uid string) map[string]string) {
	token := getKulinoToken(r)
	if token == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
		return
	}
	c := kulino.NewClient(token)
	uid := r.URL.Query().Get("userid")
	if uid == "" {
		info, err := c.GetSiteInfo(r.Context())
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
			return
		}
		if v, ok := info["userid"].(float64); ok {
			uid = strconv.Itoa(int(v))
		}
	}
	data, err := c.Call(r.Context(), wsFn, buildParams(uid))
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"data": data})
}

func handleKulinoCourses(w http.ResponseWriter, r *http.Request) {
	handleKulinoWithUID(w, r, "core_enrol_get_users_courses", func(uid string) map[string]string {
		return map[string]string{"userid": uid}
	})
}

func handleKulinoWS(w http.ResponseWriter, r *http.Request, wsFn string, params map[string]string) {
	token := getKulinoToken(r)
	if token == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
		return
	}
	c := kulino.NewClient(token)
	data, err := c.Call(r.Context(), wsFn, params)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"data": data})
}

func handleKulinoFile(w http.ResponseWriter, r *http.Request) {
	token := getKulinoToken(r)
	if token == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
		return
	}
	fileURL := r.URL.Query().Get("url")
	if fileURL == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "url is required"})
		return
	}
	data, ct, filename, err := kulino.NewClient(token).DownloadFile(r.Context(), fileURL)
	if err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Content-Disposition", `inline; filename="`+filename+`"`)
	w.Header().Set("Content-Length", strconv.Itoa(len(data)))
	w.Write(data)
}

func handleKulinoAssignSubmit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]string{"error": "method not allowed"})
		return
	}
	token := getKulinoToken(r)
	if token == "" {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "missing X-Kulino-Token"})
		return
	}
	if err := r.ParseMultipartForm(25 << 20); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid multipart form"})
		return
	}
	assignID, err := strconv.Atoi(r.FormValue("assignid"))
	if err != nil || assignID <= 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid assignid"})
		return
	}

	c := kulino.NewClient(token)
	itemID := 0

	headers := r.MultipartForm.File["files"]
	customNames := r.MultipartForm.Value["filenames"]
	if len(headers) > 0 {
		for idx, fh := range headers {
			f, err := fh.Open()
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
				return
			}
			fileBytes, readErr := io.ReadAll(f)
			f.Close()
			if readErr != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": readErr.Error()})
				return
			}
			name := fh.Filename
			if idx < len(customNames) && strings.TrimSpace(customNames[idx]) != "" {
				name = strings.TrimSpace(customNames[idx])
			}
			uploadedID, err := c.UploadFileToDraft(r.Context(), itemID, name, fileBytes)
			if err != nil {
				writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
				return
			}
			if itemID == 0 {
				itemID = uploadedID
			}
		}
	} else {
		file, header, err := r.FormFile("file")
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "file is required"})
			return
		}
		fileBytes, readErr := io.ReadAll(file)
		file.Close()
		if readErr != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": readErr.Error()})
			return
		}
		name := header.Filename
		if custom := strings.TrimSpace(r.FormValue("filename")); custom != "" {
			name = custom
		}
		itemID, err = c.UploadFileToDraft(r.Context(), 0, name, fileBytes)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
			return
		}
	}

	submitFinal := r.FormValue("submit") == "1"
	if err := c.SaveAssignmentSubmission(r.Context(), assignID, itemID, submitFinal); err != nil {
		writeJSON(w, http.StatusBadGateway, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, map[string]interface{}{"status": true, "itemid": itemID})
}

func handleIndex(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"name":    "siadin-api",
		"version": "1.0.0",
		"endpoints": []string{
			"GET  /api/docs",
			"GET  /api/openapi.json",
			"POST /api/mcp  (Model Context Protocol untuk AI)",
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
			"GET  /api/sertifikat-eligibility",
			"GET  /api/sertifikat-dinus-inside",
			"GET  /api/cocard-dinus-inside",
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

	var (
		resp       *siadin.LoginResponse
		siadinErr  error
		kulinoRes  *kulino.LoginResult
		wg         sync.WaitGroup
	)

	wg.Add(2)
	go func() {
		defer wg.Done()
		resp, siadinErr = siadin.Login(r.Context(), body.Username, body.Password)
	}()
	go func() {
		defer wg.Done()
		kCtx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		if k, err := kulino.LoginAuto(kCtx, body.Username, body.Password); err == nil {
			kulinoRes = k
		}
	}()
	wg.Wait()

	if siadinErr != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": siadinErr.Error()})
		return
	}

	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":  resp.Status,
		"message": resp.Message,
		"data":    resp.Data,
		"kulino":  kulinoRes,
	})
}

func getClient(r *http.Request) *siadin.Client {
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	return siadin.NewClient(token)
}

func handleOpenAPISpec(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.WriteHeader(http.StatusOK)
	w.Write(docs.OpenAPISpec)
}

func handleScalarDocs(w http.ResponseWriter, r *http.Request) {
	darkMode := "false"
	if r.URL.Query().Get("theme") == "dark" {
		darkMode = "true"
	}

	page := `<!doctype html>
<html lang="id">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>SiAdin+ API Documentation</title>
    <style>
      html, body { margin: 0; padding: 0; }
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
    <script>
      Scalar.createApiReference('#app', {
        url: '/api/openapi.json',
        theme: 'bluePlanet',
        darkMode: ` + darkMode + `,
        defaultHttpClient: {
          targetKey: 'js',
          clientKey: 'fetch'
        }
      })
    </script>
  </body>
</html>`

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte(page))
}
