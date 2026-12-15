package mcpserver

import (
	"bufio"
	"context"
	"io"
	"os"
	"strings"
	"sync"
)

// CredentialsFromEnv membaca kredensial untuk mode stdio:
// SIADIN_USERNAME + SIADIN_PASSWORD, dan/atau SIADIN_TOKEN + KULINO_TOKEN.
func CredentialsFromEnv() Credentials {
	return Credentials{
		Username:    strings.TrimSpace(os.Getenv("SIADIN_USERNAME")),
		Password:    os.Getenv("SIADIN_PASSWORD"),
		SiadinToken: strings.TrimSpace(os.Getenv("SIADIN_TOKEN")),
		KulinoToken: strings.TrimSpace(os.Getenv("KULINO_TOKEN")),
	}
}

// ServeStdio menjalankan transport stdio MCP: satu pesan JSON-RPC per baris.
// Request diproses paralel agar tool lambat (login SSO Kulino) tidak memblokir ping.
func (s *Server) ServeStdio(ctx context.Context, in io.Reader, out io.Writer, creds Credentials) error {
	reader := bufio.NewReaderSize(in, 1<<20)
	var (
		writeMu sync.Mutex
		wg      sync.WaitGroup
	)
	defer wg.Wait()
	for {
		line, err := reader.ReadBytes('\n')
		if len(strings.TrimSpace(string(line))) > 0 {
			msg := append([]byte(nil), line...)
			wg.Add(1)
			go func() {
				defer wg.Done()
				if resp := s.HandleMessage(ctx, msg, creds); resp != nil {
					writeMu.Lock()
					out.Write(append(resp, '\n'))
					writeMu.Unlock()
				}
			}()
		}
		if err != nil {
			if err == io.EOF {
				return nil
			}
			return err
		}
	}
}
