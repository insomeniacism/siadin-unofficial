package mcpserver

import (
	"context"
	"encoding/base64"
	"fmt"
	"strconv"
	"strings"
	"sync"
	"time"

	"siadin-api/kulino"
	"siadin-api/siadin"
)

type args map[string]interface{}

func (a args) str(key string) string {
	switch v := a[key].(type) {
	case string:
		return strings.TrimSpace(v)
	case float64:
		return strconv.FormatInt(int64(v), 10)
	}
	return ""
}

func (a args) int(key string) (int, error) {
	switch v := a[key].(type) {
	case float64:
		if v > 0 {
			return int(v), nil
		}
	case string:
		if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n > 0 {
			return n, nil
		}
	}
	return 0, fmt.Errorf("argumen %q wajib berupa angka positif", key)
}

func (a args) bool(key string, def bool) bool {
	switch v := a[key].(type) {
	case bool:
		return v
	case string:
		if b, err := strconv.ParseBool(v); err == nil {
			return b
		}
	}
	return def
}

// nonNegativeInt membaca argumen bilangan bulat >= 0, dengan nilai default
// bila argumen tidak diberikan.
func (a args) nonNegativeInt(key string, def int) (int, error) {
	v, ok := a[key]
	if !ok || v == nil {
		return def, nil
	}
	switch n := v.(type) {
	case float64:
		if n >= 0 && n == float64(int(n)) {
			return int(n), nil
		}
	case string:
		if parsed, err := strconv.Atoi(strings.TrimSpace(n)); err == nil && parsed >= 0 {
			return parsed, nil
		}
	}
	return 0, fmt.Errorf("argumen %q wajib berupa bilangan bulat >= 0", key)
}

// maxFileChunk membatasi byte mentah per potongan kulino_unduh_file. Hasil
// base64-nya (~80.000 karakter) tetap di bawah batas respons server MCP.
const maxFileChunk = 60_000

// maxFileSize membatasi ukuran file yang boleh diunduh lewat MCP, karena
// DownloadFile membaca seluruh file ke memori.
const maxFileSize = 20 << 20 // 20 MiB

// fileChunk memotong data file menjadi satu potongan base64 beserta metadata
// untuk melanjutkan ke potongan berikutnya (next_offset null bila selesai).
func fileChunk(data []byte, filename, contentType string, offset, length int) (map[string]interface{}, error) {
	if len(data) > maxFileSize {
		return nil, fmt.Errorf("file %q berukuran %d byte, melebihi batas unduh MCP %d byte", filename, len(data), maxFileSize)
	}
	if offset > len(data) {
		return nil, fmt.Errorf("offset %d melebihi ukuran file %d byte", offset, len(data))
	}
	end := offset + length
	if end > len(data) {
		end = len(data)
	}
	var nextOffset interface{}
	if end < len(data) {
		nextOffset = end
	}
	return map[string]interface{}{
		"filename":     filename,
		"content_type": contentType,
		"total_size":   len(data),
		"offset":       offset,
		"length":       end - offset,
		"next_offset":  nextOffset,
		"encoding":     "base64",
		"data":         base64.StdEncoding.EncodeToString(data[offset:end]),
	}, nil
}

func (a args) required(key string) (string, error) {
	if v := a.str(key); v != "" {
		return v, nil
	}
	return "", fmt.Errorf("argumen %q wajib diisi", key)
}

type tool struct {
	Name        string
	Title       string
	Description string
	Properties  map[string]interface{}
	Required    []string
	ReadOnly    bool
	Service     string // "siadin" atau "kulino": untuk retry login saat token kedaluwarsa
	run         func(ctx context.Context, s *session, a args) (interface{}, error)
}

func (t tool) definition() map[string]interface{} {
	props := t.Properties
	if props == nil {
		props = map[string]interface{}{}
	}
	schema := map[string]interface{}{"type": "object", "properties": props}
	if len(t.Required) > 0 {
		schema["required"] = t.Required
	}
	return map[string]interface{}{
		"name":        t.Name,
		"title":       t.Title,
		"description": t.Description,
		"inputSchema": schema,
		"annotations": map[string]interface{}{
			"title":           t.Title,
			"readOnlyHint":    t.ReadOnly,
			"destructiveHint": false,
			"idempotentHint":  t.ReadOnly,
			"openWorldHint":   true,
		},
	}
}

// --- skema argumen ---

func strProp(desc string, enum ...string) map[string]interface{} {
	p := map[string]interface{}{"type": "string", "description": desc}
	if len(enum) > 0 {
		p["enum"] = enum
	}
	return p
}

func intProp(desc string) map[string]interface{} {
	return map[string]interface{}{"type": "integer", "description": desc}
}

func boolProp(desc string) map[string]interface{} {
	return map[string]interface{}{"type": "boolean", "description": desc}
}

var jenisPresensiProp = strProp("Jenis kelas presensi online: online (reguler), matr (matrikulasi), sa (semester antara).", "online", "matr", "sa")

// --- helper SiAdin ---

type siadinFn func(*siadin.Client, context.Context) (map[string]interface{}, error)

func siadinRead(fn siadinFn) func(context.Context, *session, args) (interface{}, error) {
	return func(ctx context.Context, s *session, _ args) (interface{}, error) {
		c, err := s.siadinClient(ctx)
		if err != nil {
			return nil, err
		}
		return fn(c, ctx)
	}
}

// siadinMany memanggil beberapa endpoint SiAdin secara paralel dan menggabungkannya per kunci.
func siadinMany(ctx context.Context, s *session, fns map[string]siadinFn) (interface{}, error) {
	c, err := s.siadinClient(ctx)
	if err != nil {
		return nil, err
	}
	var (
		mu      sync.Mutex
		wg      sync.WaitGroup
		out     = map[string]interface{}{}
		lastErr error
		failed  int
	)
	for key, fn := range fns {
		wg.Add(1)
		go func(key string, fn siadinFn) {
			defer wg.Done()
			data, err := fn(c, ctx)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				failed++
				lastErr = err
				out[key] = map[string]string{"error": err.Error()}
				return
			}
			out[key] = data
		}(key, fn)
	}
	wg.Wait()
	if failed == len(fns) {
		return nil, lastErr
	}
	return out, nil
}

// --- helper Kulino ---

func kulinoCall(wsFn string, build func(a args) (map[string]string, error)) func(context.Context, *session, args) (interface{}, error) {
	return func(ctx context.Context, s *session, a args) (interface{}, error) {
		params, err := build(a)
		if err != nil {
			return nil, err
		}
		c, err := s.kulinoClient(ctx)
		if err != nil {
			return nil, err
		}
		return c.Call(ctx, wsFn, params)
	}
}

func kulinoCallWithUID(wsFn string, build func(a args, uid string) (map[string]string, error)) func(context.Context, *session, args) (interface{}, error) {
	return func(ctx context.Context, s *session, a args) (interface{}, error) {
		c, err := s.kulinoClient(ctx)
		if err != nil {
			return nil, err
		}
		uid, err := kulinoUserID(ctx, c)
		if err != nil {
			return nil, err
		}
		params, err := build(a, uid)
		if err != nil {
			return nil, err
		}
		return c.Call(ctx, wsFn, params)
	}
}

func kulinoUserID(ctx context.Context, c *kulino.Client) (string, error) {
	info, err := c.GetSiteInfo(ctx)
	if err != nil {
		return "", err
	}
	if v, ok := info["userid"].(float64); ok {
		return strconv.Itoa(int(v)), nil
	}
	return "", fmt.Errorf("userid Kulino tidak ditemukan")
}

func courseParam(key string) func(a args) (map[string]string, error) {
	return func(a args) (map[string]string, error) {
		id, err := a.int("courseid")
		if err != nil {
			return nil, err
		}
		return map[string]string{key: strconv.Itoa(id)}, nil
	}
}

// --- daftar tool ---

var administrasiBagian = map[string]siadinFn{
	"heregistrasi":         (*siadin.Client).GetHeregistrasi,
	"eticket":              (*siadin.Client).GetStatusEticket,
	"ktm":                  (*siadin.Client).GetNoKTM,
	"kuisioner_uts":        (*siadin.Client).GetKuisionerUts,
	"kuisioner_uas":        (*siadin.Client).GetKuisionerUas,
	"skripsi":              (*siadin.Client).GetSkripsi,
	"permohonan_surat":     (*siadin.Client).GetPermohonanSurat,
	"permohonan_cuti":      (*siadin.Client).GetPermohonanCuti,
	"permohonan_aktif":     (*siadin.Client).GetPermohonanAktif,
	"permohonan_tunjangan": (*siadin.Client).GetPermohonanTunjangan,
	"sertifikat":           (*siadin.Client).GetSertifikatEligibility,
}

func allTools() []tool {
	return []tool{
		// ===== SiAdin: baca =====
		{
			Name: "siadin_profil", Title: "Profil mahasiswa", ReadOnly: true, Service: "siadin",
			Description: "Biodata lengkap mahasiswa dari SiAdin (nama, NIM, program studi, dosen wali, kontak, alamat).",
			run:         siadinRead((*siadin.Client).GetProfile),
		},
		{
			Name: "siadin_ringkasan_akademik", Title: "Ringkasan akademik", ReadOnly: true, Service: "siadin",
			Description: "Ringkasan akademik: profil singkat, IPK, total SKS, sisa masa studi, dan riwayat IPS/IPK per semester (grafik). Pakai ini untuk pertanyaan seperti 'IPK saya berapa?'.",
			run: func(ctx context.Context, s *session, _ args) (interface{}, error) {
				return siadinMany(ctx, s, map[string]siadinFn{
					"profil_singkat":  (*siadin.Client).GetMiniProfile,
					"sisa_masa_studi": (*siadin.Client).GetSisaMasaStudi,
					"grafik_ips_ipk":  (*siadin.Client).GetGrafik,
				})
			},
		},
		{
			Name: "siadin_jadwal_hari_ini", Title: "Jadwal kuliah hari ini", ReadOnly: true, Service: "siadin",
			Description: "Jadwal kuliah mahasiswa untuk hari ini (mata kuliah, jam, ruang, dosen).",
			run:         siadinRead((*siadin.Client).GetJadwalHariIni),
		},
		{
			Name: "siadin_jadwal_ujian", Title: "Jadwal ujian", ReadOnly: true, Service: "siadin",
			Description: "Jadwal ujian UTS atau UAS semester berjalan.",
			Properties:  map[string]interface{}{"jenis": strProp("Jenis ujian.", "uts", "uas")},
			Required:    []string{"jenis"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				switch a.str("jenis") {
				case "uts":
					return siadinRead((*siadin.Client).GetJadwalUts)(ctx, s, a)
				case "uas":
					return siadinRead((*siadin.Client).GetJadwalUas)(ctx, s, a)
				}
				return nil, fmt.Errorf("jenis harus 'uts' atau 'uas'")
			},
		},
		{
			Name: "siadin_krs", Title: "KRS", ReadOnly: true, Service: "siadin",
			Description: "Kartu Rencana Studi: daftar mata kuliah yang diambil beserta jadwal mingguan, kelas, dosen, dan SKS. periode=sekarang untuk semester berjalan, lalu untuk semester-semester sebelumnya.",
			Properties:  map[string]interface{}{"periode": strProp("Default: sekarang.", "sekarang", "lalu")},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				if a.str("periode") == "lalu" {
					return siadinRead((*siadin.Client).GetKrsLalu)(ctx, s, a)
				}
				return siadinRead((*siadin.Client).GetKrs)(ctx, s, a)
			},
		},
		{
			Name: "siadin_khs", Title: "KHS", ReadOnly: true, Service: "siadin",
			Description: "Kartu Hasil Studi: nilai mata kuliah per semester. periode=sekarang untuk semester terakhir, lalu untuk semester-semester sebelumnya.",
			Properties:  map[string]interface{}{"periode": strProp("Default: sekarang.", "sekarang", "lalu")},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				if a.str("periode") == "lalu" {
					return siadinRead((*siadin.Client).GetKhsLalu)(ctx, s, a)
				}
				return siadinRead((*siadin.Client).GetKhs)(ctx, s, a)
			},
		},
		{
			Name: "siadin_transkrip", Title: "Transkrip nilai", ReadOnly: true, Service: "siadin",
			Description: "Transkrip nilai lengkap seluruh mata kuliah yang sudah ditempuh beserta IPK dan total SKS.",
			run:         siadinRead((*siadin.Client).GetTranskrip),
		},
		{
			Name: "siadin_presensi", Title: "Rekap kehadiran", ReadOnly: true, Service: "siadin",
			Description: "Rekap kehadiran (presensi) per mata kuliah semester berjalan.",
			run:         siadinRead((*siadin.Client).GetPresensi),
		},
		{
			Name: "siadin_presensi_online", Title: "Sesi presensi online", ReadOnly: true, Service: "siadin",
			Description: "Daftar sesi presensi kuliah online yang sedang dibuka dan konfirmasi realisasi RPS yang menunggu. Setiap item memuat id_master dan kdds yang dibutuhkan siadin_isi_presensi_online / siadin_konfirmasi_rps. Tanpa argumen jenis: ambil ketiga jenis.",
			Properties:  map[string]interface{}{"jenis": jenisPresensiProp},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				byJenis := func(j string) siadinFn {
					return func(c *siadin.Client, ctx context.Context) (map[string]interface{}, error) {
						return c.GetKrsOnline(ctx, j)
					}
				}
				if j := a.str("jenis"); j != "" {
					return siadinRead(byJenis(j))(ctx, s, a)
				}
				return siadinMany(ctx, s, map[string]siadinFn{"online": byJenis("online"), "matr": byJenis("matr"), "sa": byJenis("sa")})
			},
		},
		{
			Name: "siadin_pengumuman", Title: "Pengumuman", ReadOnly: true, Service: "siadin",
			Description: "Pengumuman kampus. sumber=dosen (pengumuman dosen per kelas, termasuk link grup kelas), akademik (pengumuman resmi akademik), info (info penting), atau semua (default).",
			Properties:  map[string]interface{}{"sumber": strProp("Default: semua.", "semua", "dosen", "akademik", "info")},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				all := map[string]siadinFn{
					"dosen":    (*siadin.Client).GetPengumumanDosen,
					"akademik": (*siadin.Client).GetPengumumanAkademik,
					"info":     (*siadin.Client).GetInfoAkademik,
				}
				if fn, ok := all[a.str("sumber")]; ok {
					return siadinRead(fn)(ctx, s, a)
				}
				return siadinMany(ctx, s, all)
			},
		},
		{
			Name: "siadin_keuangan", Title: "Tagihan & pembayaran", ReadOnly: true, Service: "siadin",
			Description: "Tagihan kuliah reguler, tagihan non-reguler, dan informasi cara pembayaran.",
			run: func(ctx context.Context, s *session, _ args) (interface{}, error) {
				return siadinMany(ctx, s, map[string]siadinFn{
					"tagihan":         (*siadin.Client).GetTagihan,
					"tagihan_nonreg":  (*siadin.Client).GetTagihanNonReg,
					"info_pembayaran": (*siadin.Client).GetInfoPembayaran,
				})
			},
		},
		{
			Name: "siadin_materi_ajar", Title: "Materi ajar", ReadOnly: true, Service: "siadin",
			Description: "Daftar materi ajar (RPS/bahan kuliah) dari SiAdin per mata kuliah.",
			run:         siadinRead((*siadin.Client).GetMateriAjar),
		},
		{
			Name: "siadin_administrasi", Title: "Status administrasi", ReadOnly: true, Service: "siadin",
			Description: "Status administrasi mahasiswa. bagian: heregistrasi, eticket (kelengkapan berkas), ktm (nomor KTM), kuisioner_uts, kuisioner_uas, skripsi, permohonan_surat, permohonan_cuti, permohonan_aktif, permohonan_tunjangan, sertifikat (eligibility Dinus Inside).",
			Properties: map[string]interface{}{"bagian": strProp("Bagian yang ingin dilihat.",
				"heregistrasi", "eticket", "ktm", "kuisioner_uts", "kuisioner_uas", "skripsi",
				"permohonan_surat", "permohonan_cuti", "permohonan_aktif", "permohonan_tunjangan", "sertifikat")},
			Required: []string{"bagian"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				fn, ok := administrasiBagian[a.str("bagian")]
				if !ok {
					return nil, fmt.Errorf("bagian tidak dikenal: %q", a.str("bagian"))
				}
				return siadinRead(fn)(ctx, s, a)
			},
		},

		// ===== SiAdin: tulis =====
		{
			Name: "siadin_isi_presensi_online", Title: "Isi presensi online", Service: "siadin",
			Description: "Mengisi presensi kuliah online untuk satu sesi (aksi nyata atas nama mahasiswa). Ambil id_master dan kdds dari siadin_presensi_online terlebih dahulu.",
			Properties: map[string]interface{}{
				"jenis":     jenisPresensiProp,
				"id_master": strProp("id_master sesi dari siadin_presensi_online."),
				"kdds":      strProp("kdds (kode dosen) sesi dari siadin_presensi_online."),
				"comment":   strProp("Komentar/catatan presensi (opsional)."),
			},
			Required: []string{"id_master", "kdds"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				idMaster, err := a.required("id_master")
				if err != nil {
					return nil, err
				}
				kdds, err := a.required("kdds")
				if err != nil {
					return nil, err
				}
				c, err := s.siadinClient(ctx)
				if err != nil {
					return nil, err
				}
				return c.SubmitAbsensiOnline(ctx, a.str("jenis"), map[string]interface{}{
					"id_master": idMaster, "kdds": kdds, "comment": a.str("comment"),
				})
			},
		},
		{
			Name: "siadin_konfirmasi_rps", Title: "Konfirmasi realisasi RPS", Service: "siadin",
			Description: "Mengirim konfirmasi realisasi RPS (kesesuaian materi perkuliahan dengan RPS) untuk satu sesi. Ambil id_master dari siadin_presensi_online.",
			Properties: map[string]interface{}{
				"jenis":     jenisPresensiProp,
				"id_master": strProp("id_master sesi dari siadin_presensi_online."),
				"sesuai":    boolProp("true bila materi sesuai RPS."),
				"comment":   strProp("Komentar (opsional)."),
			},
			Required: []string{"id_master", "sesuai"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				idMaster, err := a.required("id_master")
				if err != nil {
					return nil, err
				}
				if _, ok := a["sesuai"]; !ok {
					return nil, fmt.Errorf("argumen \"sesuai\" wajib diisi")
				}
				kesesuaian := 0
				if a.bool("sesuai", false) {
					kesesuaian = 1
				}
				c, err := s.siadinClient(ctx)
				if err != nil {
					return nil, err
				}
				return c.KonfirmasiRps(ctx, a.str("jenis"), idMaster, map[string]interface{}{
					"kesesuaian": kesesuaian, "comment": a.str("comment"),
				})
			},
		},

		// ===== Kulino: baca =====
		{
			Name: "kulino_kelas", Title: "Kelas Kulino", ReadOnly: true, Service: "kulino",
			Description: "Daftar kelas (course) LMS Kulino yang diikuti, beserta id course, nama, dan progres. id dipakai di tool kulino_* lainnya sebagai courseid.",
			run: kulinoCallWithUID("core_enrol_get_users_courses", func(_ args, uid string) (map[string]string, error) {
				return map[string]string{"userid": uid}, nil
			}),
		},
		{
			Name: "kulino_tenggat", Title: "Tenggat tugas Kulino", ReadOnly: true, Service: "kulino",
			Description: "Tenggat (deadline) tugas, kuis, dan aktivitas Kulino yang akan datang, diurutkan dari yang terdekat (termasuk yang terlewat hingga 7 hari lalu).",
			Properties:  map[string]interface{}{"limit": intProp("Jumlah maksimum item (default 20, maks 50).")},
			run: kulinoCall("core_calendar_get_action_events_by_timesort", func(a args) (map[string]string, error) {
				limit, err := a.int("limit")
				if err != nil {
					limit = 20
				}
				if limit > 50 {
					limit = 50
				}
				return map[string]string{
					"limitnum":     strconv.Itoa(limit),
					"timesortfrom": strconv.FormatInt(time.Now().Add(-7*24*time.Hour).Unix(), 10),
				}, nil
			}),
		},
		{
			Name: "kulino_isi_kelas", Title: "Isi kelas Kulino", ReadOnly: true, Service: "kulino",
			Description: "Isi satu kelas Kulino: topik/pertemuan beserta modul (materi file, tugas, forum, kuis, link) dan status penyelesaiannya. Id modul (id/cmid dan instance) dipakai di tool lain.",
			Properties:  map[string]interface{}{"courseid": intProp("Id course dari kulino_kelas.")},
			Required:    []string{"courseid"},
			run:         kulinoCall("core_course_get_contents", courseParam("courseid")),
		},
		{
			Name: "kulino_tugas", Title: "Tugas kelas Kulino", ReadOnly: true, Service: "kulino",
			Description: "Daftar tugas (assignment) di satu kelas Kulino: id tugas, nama, deskripsi, tanggal buka/tenggat.",
			Properties:  map[string]interface{}{"courseid": intProp("Id course dari kulino_kelas.")},
			Required:    []string{"courseid"},
			run:         kulinoCall("mod_assign_get_assignments", courseParam("courseids[0]")),
		},
		{
			Name: "kulino_status_tugas", Title: "Status pengumpulan tugas", ReadOnly: true, Service: "kulino",
			Description: "Status pengumpulan satu tugas: sudah/belum dikumpulkan, file/teks yang dikirim, nilai, dan feedback dosen.",
			Properties:  map[string]interface{}{"assignid": intProp("Id tugas (field id dari kulino_tugas, bukan cmid).")},
			Required:    []string{"assignid"},
			run: kulinoCall("mod_assign_get_submission_status", func(a args) (map[string]string, error) {
				id, err := a.int("assignid")
				if err != nil {
					return nil, err
				}
				return map[string]string{"assignid": strconv.Itoa(id)}, nil
			}),
		},
		{
			Name: "kulino_nilai", Title: "Nilai kelas Kulino", ReadOnly: true, Service: "kulino",
			Description: "Item nilai (grade) mahasiswa di satu kelas Kulino: nilai tugas, kuis, dan total.",
			Properties:  map[string]interface{}{"courseid": intProp("Id course dari kulino_kelas.")},
			Required:    []string{"courseid"},
			run: kulinoCallWithUID("gradereport_user_get_grade_items", func(a args, uid string) (map[string]string, error) {
				id, err := a.int("courseid")
				if err != nil {
					return nil, err
				}
				return map[string]string{"courseid": strconv.Itoa(id), "userid": uid}, nil
			}),
		},
		{
			Name: "kulino_notifikasi", Title: "Notifikasi Kulino", ReadOnly: true, Service: "kulino",
			Description: "20 notifikasi terbaru dari Kulino (tugas baru, nilai, posting forum, dll).",
			run: kulinoCallWithUID("message_popup_get_popup_notifications", func(_ args, uid string) (map[string]string, error) {
				return map[string]string{"useridto": uid, "limit": "20"}, nil
			}),
		},
		{
			Name: "kulino_forum", Title: "Diskusi forum", ReadOnly: true, Service: "kulino",
			Description: "Daftar diskusi di satu forum Kulino. forumid adalah field instance dari modul forum di kulino_isi_kelas.",
			Properties:  map[string]interface{}{"forumid": intProp("Id forum (instance modul forum).")},
			Required:    []string{"forumid"},
			run: kulinoCall("mod_forum_get_forum_discussions", func(a args) (map[string]string, error) {
				id, err := a.int("forumid")
				if err != nil {
					return nil, err
				}
				return map[string]string{"forumid": strconv.Itoa(id)}, nil
			}),
		},
		{
			Name: "kulino_forum_posts", Title: "Isi diskusi forum", ReadOnly: true, Service: "kulino",
			Description: "Semua posting dalam satu diskusi forum Kulino. discussionid dari kulino_forum.",
			Properties:  map[string]interface{}{"discussionid": intProp("Id diskusi dari kulino_forum.")},
			Required:    []string{"discussionid"},
			run: kulinoCall("mod_forum_get_discussion_posts", func(a args) (map[string]string, error) {
				id, err := a.int("discussionid")
				if err != nil {
					return nil, err
				}
				return map[string]string{"discussionid": strconv.Itoa(id)}, nil
			}),
		},

		{
			Name: "kulino_unduh_file", Title: "Unduh file Kulino", ReadOnly: true, Service: "kulino",
			Description: "Mengunduh isi file materi/lampiran Kulino (mis. PDF/PPT/gambar) dari field fileurl di kulino_isi_kelas, memakai sesi Kulino yang terhubung. Isi file dikembalikan ter-encode base64 per potongan (chunk) maksimal 60000 byte mentah agar respons tidak terpotong: mulai offset=0, lalu ulangi dengan offset=next_offset sampai next_offset null, gabungkan potongan-potongan datanya, lalu decode base64-nya. filename, content_type, dan total_size disertakan di setiap potongan.",
			Properties: map[string]interface{}{
				"url":    strProp("URL file Kulino (field fileurl dari kulino_isi_kelas)."),
				"offset": intProp("Posisi byte awal potongan (default 0)."),
				"length": intProp("Jumlah byte mentah per potongan, 1-60000 (default 60000)."),
			},
			Required: []string{"url"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				rawURL, err := a.required("url")
				if err != nil {
					return nil, err
				}
				offset, err := a.nonNegativeInt("offset", 0)
				if err != nil {
					return nil, err
				}
				length, err := a.nonNegativeInt("length", maxFileChunk)
				if err != nil {
					return nil, err
				}
				if length < 1 || length > maxFileChunk {
					return nil, fmt.Errorf("argumen \"length\" harus antara 1 dan %d", maxFileChunk)
				}
				c, err := s.kulinoClient(ctx)
				if err != nil {
					return nil, err
				}
				data, contentType, filename, err := c.DownloadFile(ctx, rawURL)
				if err != nil {
					return nil, err
				}
				return fileChunk(data, filename, contentType, offset, length)
			},
		},

		// ===== Kulino: tulis =====
		{
			Name: "kulino_tandai_selesai", Title: "Tandai aktivitas selesai", Service: "kulino",
			Description: "Menandai (atau membatalkan tanda) sebuah aktivitas/materi Kulino sebagai selesai. cmid adalah field id modul di kulino_isi_kelas.",
			Properties: map[string]interface{}{
				"cmid":      intProp("Id modul (cmid)."),
				"completed": boolProp("true = tandai selesai, false = batalkan. Default true."),
			},
			Required: []string{"cmid"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				cmid, err := a.int("cmid")
				if err != nil {
					return nil, err
				}
				c, err := s.kulinoClient(ctx)
				if err != nil {
					return nil, err
				}
				if err := c.UpdateActivityCompletion(ctx, cmid, a.bool("completed", true)); err != nil {
					return nil, err
				}
				return map[string]interface{}{"status": true}, nil
			},
		},
		{
			Name: "kulino_balas_forum", Title: "Balas posting forum", Service: "kulino",
			Description: "Membalas sebuah posting di forum Kulino atas nama mahasiswa (terlihat oleh dosen & teman sekelas). postid dari kulino_forum_posts.",
			Properties: map[string]interface{}{
				"postid":  intProp("Id posting yang dibalas."),
				"subject": strProp("Subjek balasan (opsional, default 'Re: ...' dari Kulino)."),
				"message": strProp("Isi balasan (boleh HTML sederhana)."),
			},
			Required: []string{"postid", "message"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				postID, err := a.int("postid")
				if err != nil {
					return nil, err
				}
				msg, err := a.required("message")
				if err != nil {
					return nil, err
				}
				c, err := s.kulinoClient(ctx)
				if err != nil {
					return nil, err
				}
				return c.Call(ctx, "mod_forum_add_discussion_post", map[string]string{
					"postid": strconv.Itoa(postID), "subject": a.str("subject"), "message": msg,
				})
			},
		},
		{
			Name: "kulino_kirim_tugas_teks", Title: "Kirim tugas teks online", Service: "kulino",
			Description: "Menyimpan jawaban teks online (online text) untuk sebuah tugas Kulino. Dengan finalize=true, tugas langsung dikirim untuk dinilai (tidak bisa diubah lagi bila dosen mewajibkan konfirmasi).",
			Properties: map[string]interface{}{
				"assignid": intProp("Id tugas (field id dari kulino_tugas)."),
				"text":     strProp("Isi jawaban (boleh HTML sederhana)."),
				"finalize": boolProp("Kirim untuk dinilai setelah disimpan. Default false (hanya draft)."),
			},
			Required: []string{"assignid", "text"},
			run: func(ctx context.Context, s *session, a args) (interface{}, error) {
				assignID, err := a.int("assignid")
				if err != nil {
					return nil, err
				}
				text, err := a.required("text")
				if err != nil {
					return nil, err
				}
				c, err := s.kulinoClient(ctx)
				if err != nil {
					return nil, err
				}
				if err := c.SaveOnlineTextSubmission(ctx, assignID, text); err != nil {
					return nil, err
				}
				finalized := false
				if a.bool("finalize", false) {
					if err := c.FinalizeAssignmentSubmission(ctx, assignID); err != nil {
						// Tugas tanpa konfirmasi draft sudah otomatis terkirim saat disimpan.
						msg := strings.ToLower(err.Error())
						if !strings.Contains(msg, "nothing was submitted") && !strings.Contains(msg, "already") {
							return nil, fmt.Errorf("teks tersimpan sebagai draft, tetapi gagal dikirim untuk dinilai: %w", err)
						}
					}
					finalized = true
				}
				return map[string]interface{}{"status": true, "finalized": finalized}, nil
			},
		},
	}
}
