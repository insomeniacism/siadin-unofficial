package mcpserver

import (
	"encoding/base64"
	"strings"
	"testing"
)

func TestFileChunkReassembles(t *testing.T) {
	data := []byte(strings.Repeat("materi-pertemuan-12 ", 5000)) // 100.000 byte
	var got []byte
	offset := 0
	for {
		chunk, err := fileChunk(data, "Materi Pertemuan 12.pdf", "application/pdf", offset, maxFileChunk)
		if err != nil {
			t.Fatalf("fileChunk offset %d: %v", offset, err)
		}
		if chunk["total_size"] != len(data) || chunk["filename"] != "Materi Pertemuan 12.pdf" {
			t.Fatalf("metadata tidak cocok: %v", chunk)
		}
		raw, err := base64.StdEncoding.DecodeString(chunk["data"].(string))
		if err != nil {
			t.Fatalf("decode base64: %v", err)
		}
		if len(raw) != chunk["length"] {
			t.Fatalf("length %v != byte ter-decode %d", chunk["length"], len(raw))
		}
		got = append(got, raw...)
		next := chunk["next_offset"]
		if next == nil {
			break
		}
		offset = next.(int)
	}
	if string(got) != string(data) {
		t.Fatalf("hasil gabungan potongan berbeda dari data asli (%d vs %d byte)", len(got), len(data))
	}
}

func TestFileChunkRejectsBadOffset(t *testing.T) {
	if _, err := fileChunk([]byte("abc"), "a.txt", "text/plain", 4, 10); err == nil {
		t.Fatal("offset melebihi ukuran file seharusnya ditolak")
	}
	chunk, err := fileChunk([]byte("abc"), "a.txt", "text/plain", 3, 10)
	if err != nil {
		t.Fatalf("offset tepat di akhir file seharusnya boleh: %v", err)
	}
	if chunk["length"] != 0 || chunk["next_offset"] != nil {
		t.Fatalf("potongan akhir kosong tidak cocok: %v", chunk)
	}
}

func TestNonNegativeInt(t *testing.T) {
	a := args{"offset": float64(0), "length": "1200"}
	if v, err := a.nonNegativeInt("offset", 99); err != nil || v != 0 {
		t.Fatalf("offset 0: %d, %v", v, err)
	}
	if v, err := a.nonNegativeInt("length", 99); err != nil || v != 1200 {
		t.Fatalf("length string: %d, %v", v, err)
	}
	if v, err := a.nonNegativeInt("hilang", 42); err != nil || v != 42 {
		t.Fatalf("default: %d, %v", v, err)
	}
	if _, err := (args{"offset": float64(-1)}).nonNegativeInt("offset", 0); err == nil {
		t.Fatal("offset negatif seharusnya ditolak")
	}
}

func TestKulinoUnduhFileRegisteredReadOnly(t *testing.T) {
	s := New(Options{ReadOnly: true})
	tool, ok := s.tools["kulino_unduh_file"]
	if !ok {
		t.Fatal("kulino_unduh_file tidak terdaftar di server read-only")
	}
	if !tool.ReadOnly || tool.Service != "kulino" {
		t.Fatalf("kulino_unduh_file harus read-only service kulino: %+v", tool)
	}
}
