package workflows

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
	"go.temporal.io/sdk/activity"
	"go.temporal.io/sdk/testsuite"
)

func TestAgentTaskWorkflow(t *testing.T) {
	var s testsuite.WorkflowTestSuite
	env := s.NewTestWorkflowEnvironment()
	env.RegisterActivityWithOptions(func(_ context.Context, in TaskInput) (TaskResult, error) {
		require.Equal(t, "design_system.propose", in.Task)
		return TaskResult{Output: json.RawMessage(`{"tone":["Clear"]}`), Model: "m", CostUSD: 0.01}, nil
	}, activity.RegisterOptions{Name: ActAgentTask})
	env.ExecuteWorkflow(AgentTaskWorkflow, TaskInput{Task: "design_system.propose", Input: json.RawMessage(`{}`)})
	require.True(t, env.IsWorkflowCompleted())
	require.NoError(t, env.GetWorkflowError())
	var res TaskResult
	require.NoError(t, env.GetWorkflowResult(&res))
	require.Equal(t, "m", res.Model)
	require.JSONEq(t, `{"tone":["Clear"]}`, string(res.Output))
}
