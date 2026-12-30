package main

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"go.temporal.io/sdk/client"
	tlog "go.temporal.io/sdk/log"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/api"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/auth"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/connections"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/maptiles"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/orchestrator"
	"github.com/arunks2804/agentready-platform/services/platform-api/internal/standards"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(log); err != nil {
		log.Error("platform-api stopped", "error", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	pool, err := pgxpool.New(ctx, env("DATABASE_URL", ""))
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool); err != nil {
		return err
	}
	store := &db.Store{Pool: pool}
	if err := seedStandards(ctx, store); err != nil {
		return err
	}
	tc, err := client.Dial(client.Options{
		HostPort: env("TEMPORAL_ADDRESS", "localhost:7233"), Namespace: env("TEMPORAL_NAMESPACE", "default"),
		Logger: tlog.NewStructuredLogger(log),
	})
	if err != nil {
		return err
	}
	defer tc.Close()

	issuer := env("OIDC_ISSUER", "http://localhost:8080/auth/realms/agentready")
	s := &api.Server{
		Store:        store,
		Docs:         store,
		Orchestrator: &orchestrator.Temporal{Client: tc},
		Verifier:     auth.NewOIDC(ctx, issuer, env("OIDC_JWKS_URL", issuer+"/protocol/openid-connect/certs"), env("OIDC_CLIENT_ID", "agentready-web")),
		Log:          log,
		Ready:        func(ctx context.Context) error { return pool.Ping(ctx) },
		Tiles:        maptiles.New(os.Getenv),
		GatewayURL:   os.Getenv("MODEL_GATEWAY_URL"),
		GatewayKey:   os.Getenv("GATEWAY_ADMIN_TOKEN"),
	}
	if k := connections.InCluster(); k != nil {
		s.Secrets = k
	}
	srv := &http.Server{Addr: ":" + env("PORT", "8080"), Handler: s.Routes(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(sctx)
	}()
	log.Info("platform-api listening", "addr", srv.Addr)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	if def == "" {
		slog.Error("missing required environment variable", "name", k)
		os.Exit(1)
	}
	return def
}

// seedStandards adds the demo company, its design systems, tech profiles and products on first start.
// Documents that already exist are kept, so people's changes survive restarts.
func seedStandards(ctx context.Context, store *db.Store) error {
	seed, err := standards.LoadSeed()
	if err != nil {
		return err
	}
	docs := []db.Doc{{Kind: standards.KindCompany, ID: "nova", Doc: seed.Company}}
	add := func(kind string, items []json.RawMessage) {
		for _, raw := range items {
			var v struct {
				ID string `json:"id"`
			}
			if json.Unmarshal(raw, &v) == nil && v.ID != "" {
				docs = append(docs, db.Doc{Kind: kind, ID: v.ID, Doc: raw})
			}
		}
	}
	add(standards.KindDesignSystem, seed.DesignSystems)
	add(standards.KindTechProfile, seed.TechProfiles)
	add(standards.KindProduct, seed.Products)
	return store.SeedDocs(ctx, docs)
}
