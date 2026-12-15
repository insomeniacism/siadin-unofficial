package main

import (
	"log"
	"net/http"
	"os"

	handler "siadin-api/api"
)

func main() {
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/api", handler.Handler)
	mux.HandleFunc("/api/", handler.Handler)
	mux.HandleFunc("/.well-known/", handler.Handler)

	log.Printf("listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, mux))
}
