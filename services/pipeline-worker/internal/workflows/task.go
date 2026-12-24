package workflows

import (
	"encoding/json"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
)

// ActAgentTask runs one agent task outside a run on the agents queue; see contracts/temporal.md.
const ActAgentTask = "agent_task"

// TaskInput is one agent task, such as proposing a design system. platform-api runs AgentTaskWorkflow and waits.
type TaskInput struct {
	Task  string          `json:"task"`
	Input json.RawMessage `json:"input"`
}

type TaskResult struct {
	Output  json.RawMessage `json:"output"`
	Model   string          `json:"model"`
	CostUSD float64         `json:"cost_usd"`
}

// AgentTaskWorkflow runs one agent task. The agent already retries invalid output once, so that isn't retried again;
// other failures (a worker restarting, a provider error) get one more try within the person's wait.
func AgentTaskWorkflow(ctx workflow.Context, in TaskInput) (TaskResult, error) {
	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		TaskQueue:           AgentsQueue,
		StartToCloseTimeout: 11 * time.Minute,
		RetryPolicy: &temporal.RetryPolicy{MaximumAttempts: 2,
			NonRetryableErrorTypes: []string{"InvalidAgentOutput", "InvalidInput", "SpecError"}},
	})
	var res TaskResult
	err := workflow.ExecuteActivity(ctx, ActAgentTask, in).Get(ctx, &res)
	return res, err
}
