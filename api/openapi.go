package handler

import (
	_ "embed"
	"net/http"
)

//go:embed openapi.json
var openapiSpec []byte

func handleOpenAPISpec(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=300")
	w.WriteHeader(http.StatusOK)
	w.Write(openapiSpec)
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
