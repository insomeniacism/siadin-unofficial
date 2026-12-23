// Command mcp menjalankan server MCP SiAdin+ lewat stdio untuk klien AI lokal.
//
//	SIADIN_USERNAME=<NIM> SIADIN_PASSWORD=<password> go run ./cmd/mcp
//
// Flag -read-only (atau env SIADIN_MCP_READONLY=true) menyembunyikan tool yang mengubah data.
package main

import (
	"context"
	"flag"
	"log"
	"os"
	"os/signal"
	"strconv"
	"syscall"

	"siadin-api/mcpserver"
)

func main() {
	envRO, _ := strconv.ParseBool(os.Getenv("SIADIN_MCP_READONLY"))
	readOnly := flag.Bool("read-only", envRO, "sembunyikan tool yang mengubah data")
	flag.Parse()

	// stdout khusus untuk protokol; log ke stderr.
	log.SetOutput(os.Stderr)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	srv := mcpserver.New(mcpserver.Options{ReadOnly: *readOnly, LocalFiles: true})
	if err := srv.ServeStdio(ctx, os.Stdin, os.Stdout, mcpserver.CredentialsFromEnv()); err != nil {
		log.Fatal(err)
	}
}
