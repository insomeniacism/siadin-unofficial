package mcpserver

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

type fakeKulino struct {
	existing  string
	canEdit   bool
	uploads   []string
	itemIDs   []string
	saved     string
	finalized bool
}

func (f *fakeKulino) RoundTrip(r *http.Request) (*http.Response, error) {
	reply := func(s string) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(s)), Request: r}, nil
	}
	if strings.HasSuffix(r.URL.Path, "/upload.php") {
		f.itemIDs = append(f.itemIDs, r.URL.Query().Get("itemid"))
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			return nil, err
		}
		fh := r.MultipartForm.File["file_1"][0]
		fl, _ := fh.Open()
		b, _ := io.ReadAll(fl)
		f.uploads = append(f.uploads, fh.Filename+"="+string(b))
		return reply(`[{"itemid":77}]`)
	}
	if err := r.ParseForm(); err != nil {
		return nil, err
	}
	switch r.Form.Get("wsfunction") {
	case "mod_assign_get_submission_status":
		status, files := "draft", []any{}
		if f.finalized {
			status = "submitted"
		}
		if f.existing != "" {
			files = append(files, map[string]any{"filename": f.existing})
		}
		b, _ := json.Marshal(map[string]any{"lastattempt": map[string]any{"canedit": f.canEdit, "submission": map[string]any{
			"status": status, "plugins": []any{map[string]any{"type": "file", "fileareas": []any{map[string]any{"files": files}}}},
		}}})
		return reply(string(b))
	case "mod_assign_save_submission":
		f.saved = r.Form.Get("plugindata[files_filemanager]")
	case "mod_assign_submit_for_grading":
		f.finalized = true
	}
	return reply(`[]`)
}

func submitFiles(t *testing.T, f *fakeKulino, local bool, a map[string]any) (string, bool) {
	t.Helper()
	old := http.DefaultTransport
	http.DefaultTransport = f
	defer func() { http.DefaultTransport = old }()
	msg, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/call",
		"params": map[string]any{"name": "kulino_kirim_tugas_file", "arguments": a}})
	raw := New(Options{LocalFiles: local}).HandleMessage(context.Background(), msg, Credentials{KulinoToken: "tok"})
	var out struct {
		Result struct {
			Content []struct{ Text string }
			IsError bool
		}
	}
	if err := json.Unmarshal(raw, &out); err != nil || len(out.Result.Content) == 0 {
		t.Fatalf("respons tidak terduga: %s", raw)
	}
	return out.Result.Content[0].Text, out.Result.IsError
}

func TestSubmitFilesLocalAndBase64(t *testing.T) {
	p := filepath.Join(t.TempDir(), "laporan.pdf")
	if err := os.WriteFile(p, []byte("isi"), 0o600); err != nil {
		t.Fatal(err)
	}
	f := &fakeKulino{canEdit: true}
	text, isErr := submitFiles(t, f, true, map[string]any{"assignid": 5, "finalize": true, "files": []any{
		map[string]any{"file_path": p},
		map[string]any{"filename": "b.txt", "content_base64": "aGFsbw=="},
	}})
	if isErr || !strings.Contains(text, `"submission_status":"submitted"`) {
		t.Fatalf("hasil: %s", text)
	}
	if got := strings.Join(f.uploads, ","); got != "laporan.pdf=isi,b.txt=halo" {
		t.Fatalf("uploads: %s", got)
	}
	if strings.Join(f.itemIDs, ",") != ",77" || f.saved != "77" || !f.finalized {
		t.Fatalf("itemid=%v saved=%s finalized=%v", f.itemIDs, f.saved, f.finalized)
	}
}

func TestSubmitFilesGuards(t *testing.T) {
	ok := []any{map[string]any{"filename": "a.txt", "content_base64": "aGFsbw=="}}
	cases := []struct {
		name  string
		fake  *fakeKulino
		local bool
		files []any
		want  string
	}{
		{"file lama", &fakeKulino{canEdit: true, existing: "lama.pdf"}, false, ok, "lama.pdf"},
		{"terkunci", &fakeKulino{}, false, ok, "tidak bisa diubah"},
		{"path di HTTP", &fakeKulino{canEdit: true}, false, []any{map[string]any{"file_path": "/etc/passwd", "filename": "x"}}, "hanya didukung"},
		{"path relatif", &fakeKulino{canEdit: true}, true, []any{map[string]any{"file_path": "x.pdf"}}, "absolut"},
		{"nama berisi path", &fakeKulino{canEdit: true}, false, []any{map[string]any{"filename": "../a", "content_base64": "aGFsbw=="}}, "path"},
		{"base64 rusak", &fakeKulino{canEdit: true}, false, []any{map[string]any{"filename": "a", "content_base64": "%%"}}, "tidak valid"},
		{"nama ganda", &fakeKulino{canEdit: true}, false, []any{ok[0], ok[0]}, "lebih dari sekali"},
		{"kosong", &fakeKulino{canEdit: true}, false, nil, "minimal satu"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			text, isErr := submitFiles(t, c.fake, c.local, map[string]any{"assignid": 5, "files": c.files})
			if !isErr || !strings.Contains(text, c.want) {
				t.Fatalf("hasil: %s", text)
			}
			if len(c.fake.uploads) > 0 || c.fake.saved != "" {
				t.Fatal("tidak boleh ada yang diunggah")
			}
		})
	}
	f := &fakeKulino{canEdit: true, existing: "lama.pdf"}
	if text, isErr := submitFiles(t, f, false, map[string]any{"assignid": 5, "files": ok, "replace": true}); isErr || f.saved != "77" || f.finalized {
		t.Fatalf("replace: %s", text)
	}
}

func TestHTTPHidesFilePathAndLimitsBody(t *testing.T) {
	h := NewHTTPHandler()
	post := func(body []byte) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodPost, "/api/mcp", bytes.NewReader(body))
		r.Header.Set("X-Kulino-Token", "tok")
		h.ServeHTTP(w, r)
		return w
	}
	list := post([]byte(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`)).Body.String()
	if !strings.Contains(list, "kulino_kirim_tugas_file") || strings.Contains(list, "file_path") {
		t.Fatal("skema HTTP salah")
	}
	if w := post(bytes.Repeat([]byte("x"), maxHTTPBody+1)); w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status %d", w.Code)
	}
}
