package workflows

import (
	"encoding/json"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
)

// AskInput is a question about a stage's output. platform-api runs AskWorkflow and waits for the answer.
type AskInput struct {
	RunID    string          `json:"run_id"`
	StoryID  string          `json:"story_id,omitempty"`
	Stage    int             `json:"stage"`
	Agent    string          `json:"agent"`
	Question string          `json:"question"`
	Output   json.RawMessage `json:"output"`
	History  json.RawMessage `json:"history,omitempty"`
}

type AskResult struct {
	Answer  string  `json:"answer"`
	Model   string  `json:"model"`
	CostUSD float64 `json:"cost_usd"`
}

// AskWorkflow answers a question about a stage without changing it.
func AskWorkflow(ctx workflow.Context, in AskInput) (AskResult, error) {
	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		TaskQueue:           AgentsQueue,
		StartToCloseTimeout: 3 * time.Minute,
		RetryPolicy:         &temporal.RetryPolicy{MaximumAttempts: 2},
	})
	var res AskResult
	err := workflow.ExecuteActivity(ctx, ActAskStage, in).Get(ctx, &res)
	return res, err
}
