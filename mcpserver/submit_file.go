package mcpserver

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"siadin-api/kulino"
)

const (
	maxSubmitFiles = 20
	maxSubmitBytes = 100 << 20 // total semua file; batas per tugas tetap ditentukan Kulino
)

type submitFile struct {
	name string
	data []byte
}

// kirimTugasFileTool membuat tool pengumpulan file. Argumen file_path hanya tersedia bila
// localFiles true (stdio): pada HTTP, path akan menunjuk ke disk server, bukan milik klien.
func kirimTugasFileTool(localFiles bool) tool {
	fileProps := map[string]interface{}{
		"filename":       strProp("Nama file beserta ekstensi, mis. laporan.pdf."),
		"content_base64": strProp("Isi file dalam base64."),
	}
	item := map[string]interface{}{"type": "object", "properties": fileProps}
	source := "Isi file dikirim sebagai base64 (total sekitar 3 MB); untuk file lebih besar gunakan dashboard atau server MCP stdio."
	if localFiles {
		fileProps["filename"] = strProp("Nama file beserta ekstensi. Wajib untuk content_base64; untuk file_path default-nya nama file asli.")
		fileProps["file_path"] = strProp("Path absolut file di komputer ini. Isi salah satu: file_path atau content_base64.")
		source = "Utamakan file_path untuk file di komputer pengguna."
	} else {
		item["required"] = []string{"filename", "content_base64"}
	}

	return tool{
		Name: "kulino_kirim_tugas_file", Title: "Kirim tugas file", Service: "kulino",
		Description: "Mengunggah satu atau beberapa file sebagai pengumpulan tugas Kulino. " + source +
			" Kirim semua file sekaligus karena pengumpulan baru MENGGANTI seluruh file lama; bila sudah ada file, tool menolak kecuali replace=true. Tugas tanpa konfirmasi draft langsung terkumpul saat disimpan walau finalize=false; cek field submission_status pada hasil.",
		Properties: map[string]interface{}{
			"assignid": intProp("Id tugas (field id dari kulino_tugas, bukan cmid)."),
			"files": map[string]interface{}{
				"type": "array", "description": "Daftar file yang dikumpulkan.",
				"minItems": 1, "maxItems": maxSubmitFiles, "items": item,
			},
			"replace":  boolProp("Setujui penggantian file yang sudah dikumpulkan sebelumnya. Default false."),
			"finalize": boolProp("Kirim untuk dinilai setelah disimpan. Default false (hanya draft bila tugas mendukung draft)."),
		},
		Required: []string{"assignid", "files"},
		run: func(ctx context.Context, s *session, a args) (interface{}, error) {
			assignID, err := a.int("assignid")
			if err != nil {
				return nil, err
			}
			files, err := parseSubmitFiles(a["files"], localFiles)
			if err != nil {
				return nil, err
			}
			c, err := s.kulinoClient(ctx)
			if err != nil {
				return nil, err
			}

			// Cek status sebelum mengunggah: memvalidasi token & assignid, dan melindungi file lama.
			before, err := getSubmissionState(ctx, c, assignID)
			if err != nil {
				return nil, err
			}
			if before.editDenied {
				return nil, errors.New("tugas ini tidak bisa diubah lagi (sudah dikirim untuk dinilai, terkunci, atau melewati batas waktu)")
			}
			if len(before.files) > 0 && !a.bool("replace", false) {
				return nil, fmt.Errorf("tugas ini sudah berisi file: %s. Pengumpulan baru akan mengganti semuanya; konfirmasi ke pengguna lalu ulangi dengan replace=true", strings.Join(before.files, ", "))
			}

			itemID := 0
			names := make([]string, 0, len(files))
			for _, f := range files {
				id, err := c.UploadFileToDraft(ctx, itemID, f.name, f.data)
				if err != nil {
					return nil, fmt.Errorf("gagal mengunggah %s (belum ada yang dikumpulkan): %w", f.name, err)
				}
				if itemID == 0 {
					itemID = id
				}
				names = append(names, f.name)
			}
			if err := c.SaveAssignmentSubmission(ctx, assignID, itemID, false); err != nil {
				return nil, err
			}
			finalize := a.bool("finalize", false)
			if finalize {
				if err := finalizeSubmission(ctx, c, assignID); err != nil {
					return nil, fmt.Errorf("file tersimpan, tetapi gagal dikirim untuk dinilai: %w", err)
				}
			}

			out := map[string]interface{}{"status": true, "files": names, "finalized": finalize}
			if after, err := getSubmissionState(ctx, c, assignID); err == nil {
				out["submission_status"] = after.status // "draft" atau "submitted"
				out["submitted_files"] = after.files
			} else {
				out["warning"] = "file tersimpan, tetapi status akhir gagal dibaca; cek dengan kulino_status_tugas"
			}
			return out, nil
		},
	}
}

// finalizeSubmission mengirim draft untuk dinilai. Tugas tanpa konfirmasi draft sudah
// otomatis terkirim saat disimpan, sehingga penolakan Moodle untuk kasus itu diabaikan.
func finalizeSubmission(ctx context.Context, c *kulino.Client, assignID int) error {
	err := c.FinalizeAssignmentSubmission(ctx, assignID)
	if err == nil {
		return nil
	}
	msg := strings.ToLower(err.Error())
	if strings.Contains(msg, "nothing was submitted") || strings.Contains(msg, "already") {
		return nil
	}
	return err
}

func parseSubmitFiles(raw interface{}, localFiles bool) ([]submitFile, error) {
	list, _ := raw.([]interface{})
	if len(list) == 0 {
		return nil, errors.New("argumen \"files\" wajib berisi minimal satu file")
	}
	if len(list) > maxSubmitFiles {
		return nil, fmt.Errorf("maksimal %d file", maxSubmitFiles)
	}
	seen := map[string]bool{}
	total := 0
	out := make([]submitFile, 0, len(list))
	for i, v := range list {
		m, ok := v.(map[string]interface{})
		if !ok {
			return nil, fmt.Errorf("files[%d] harus berupa objek", i)
		}
		f, err := parseSubmitFile(args(m), localFiles, maxSubmitBytes-total)
		if err != nil {
			return nil, fmt.Errorf("files[%d]: %w", i, err)
		}
		if seen[f.name] {
			return nil, fmt.Errorf("files[%d]: nama file %q dipakai lebih dari sekali", i, f.name)
		}
		seen[f.name] = true
		total += len(f.data)
		out = append(out, f)
	}
	return out, nil
}

func parseSubmitFile(a args, localFiles bool, remaining int) (submitFile, error) {
	var f submitFile
	path, content := a.str("file_path"), a.str("content_base64")
	name := a.str("filename")
	switch {
	case path != "" && !localFiles:
		return f, errors.New("file_path hanya didukung di server MCP stdio; gunakan content_base64")
	case (path == "") == (content == ""):
		if localFiles {
			return f, errors.New("isi salah satu: file_path atau content_base64")
		}
		return f, errors.New("content_base64 wajib diisi")
	case path != "":
		data, err := readLocalFile(path, remaining)
		if err != nil {
			return f, err
		}
		f.data = data
		if name == "" {
			name = filepath.Base(path)
		}
	default:
		if strings.HasPrefix(content, "data:") {
			_, content, _ = strings.Cut(content, ",")
		}
		data, err := base64.StdEncoding.DecodeString(content)
		if err != nil {
			return f, errors.New("content_base64 tidak valid")
		}
		f.data = data
	}
	if name == "" {
		return f, errors.New("filename wajib diisi")
	}
	if name == "." || name == ".." || strings.ContainsAny(name, "/\\\r\n\x00") {
		return f, errors.New("filename tidak boleh berisi path")
	}
	if len(f.data) == 0 {
		return f, errors.New("file kosong")
	}
	if len(f.data) > remaining {
		return f, errTooLarge()
	}
	f.name = name
	return f, nil
}

func errTooLarge() error {
	return fmt.Errorf("total ukuran file melebihi %d MB", maxSubmitBytes>>20)
}

func readLocalFile(path string, remaining int) ([]byte, error) {
	if !filepath.IsAbs(path) {
		return nil, errors.New("file_path harus path absolut")
	}
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, fmt.Errorf("%s bukan file biasa", path)
	}
	if info.Size() > int64(remaining) {
		return nil, errTooLarge()
	}
	fh, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer fh.Close()
	return io.ReadAll(io.LimitReader(fh, int64(remaining)+1))
}

type submissionState struct {
	status     string
	files      []string
	editDenied bool
}

func getSubmissionState(ctx context.Context, c *kulino.Client, assignID int) (submissionState, error) {
	var st submissionState
	res, err := c.Call(ctx, "mod_assign_get_submission_status", map[string]string{"assignid": strconv.Itoa(assignID)})
	if err != nil {
		return st, err
	}
	root, _ := res.(map[string]interface{})
	attempt, _ := root["lastattempt"].(map[string]interface{})
	if canEdit, ok := attempt["canedit"].(bool); ok {
		st.editDenied = !canEdit
	}
	// Tugas kelompok menyimpan file di teamsubmission.
	for _, key := range []string{"submission", "teamsubmission"} {
		sub, ok := attempt[key].(map[string]interface{})
		if !ok {
			continue
		}
		if v, _ := sub["status"].(string); v != "" {
			st.status = v
		}
		plugins, _ := sub["plugins"].([]interface{})
		for _, p := range plugins {
			plugin, _ := p.(map[string]interface{})
			if plugin["type"] != "file" {
				continue
			}
			areas, _ := plugin["fileareas"].([]interface{})
			for _, ar := range areas {
				area, _ := ar.(map[string]interface{})
				files, _ := area["files"].([]interface{})
				for _, fl := range files {
					file, _ := fl.(map[string]interface{})
					if n, _ := file["filename"].(string); n != "" {
						st.files = append(st.files, n)
					}
				}
			}
		}
	}
	return st, nil
}
