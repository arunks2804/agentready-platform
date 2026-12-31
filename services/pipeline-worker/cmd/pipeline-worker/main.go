package main

import (
	"context"
	"log/slog"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"
	"go.temporal.io/sdk/client"
	tlog "go.temporal.io/sdk/log"
	"go.temporal.io/sdk/worker"

	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/activities"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/gitbroker"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/sandbox"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/store"
	"github.com/arunks2804/agentready-platform/services/pipeline-worker/internal/workflows"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	if err := run(logger); err != nil {
		logger.Error("pipeline-worker stopped", "error", err)
		os.Exit(1)
	}
}

func run(logger *slog.Logger) error {
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, mustEnv("DATABASE_URL"))
	if err != nil {
		return err
	}
	defer pool.Close()

	c, err := client.Dial(client.Options{
		HostPort:  getenv("TEMPORAL_ADDRESS", "localhost:7233"),
		Namespace: getenv("TEMPORAL_NAMESPACE", "default"),
		Logger:    tlog.NewStructuredLogger(logger),
	})
	if err != nil {
		return err
	}
	defer c.Close()

	w := worker.New(c, workflows.TaskQueue, worker.Options{})
	w.RegisterWorkflow(workflows.RunWorkflow)
	w.RegisterWorkflow(workflows.AskWorkflow)
	w.RegisterWorkflow(workflows.AgentTaskWorkflow)
	w.RegisterWorkflow(workflows.StoryWorkflow)
	db := &store.Store{DB: pool}
	w.RegisterActivity(&activities.Activities{Store: db})
	sandboxes := sandbox.New(getenv("SANDBOX_CONTROLLER_URL", "http://sandbox-controller:8080"))
	sandboxes.Key = os.Getenv("SANDBOX_KEY")
	// The code stages' activities: sandboxes, and the git broker (the only holder of the GitHub token).
	w.RegisterActivity(&activities.Code{
		Git:       gitbroker.New(os.Getenv("GITHUB_TOKEN")),
		Sandboxes: sandboxes,
		Boxes:     db,
	})
	logger.Info("pipeline-worker started", "task_queue", workflows.TaskQueue)
	return w.Run(worker.InterruptCh())
}

func getenv(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func mustEnv(k string) string {
	v := os.Getenv(k)
	if v == "" {
		slog.Error("missing required environment variable", "name", k)
		os.Exit(1)
	}
	return v
}
