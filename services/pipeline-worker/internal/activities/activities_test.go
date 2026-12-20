package activities

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidation(t *testing.T) {
	a := &Activities{}
	ctx := context.Background()
	require.Error(t, a.SetStageStatus(ctx, SetStageStatusInput{Status: "bogus"}))
	require.Error(t, a.SetStageStatus(ctx, SetStageStatusInput{Status: "done", RunStatus: "completed"}), "finishing a run goes through FinishRun")
	require.Error(t, a.SaveVersion(ctx, SaveVersionInput{Source: "agent", Version: 1, CreatedBy: "a", Output: json.RawMessage(`not json`)}))
	require.Error(t, a.SaveVersion(ctx, SaveVersionInput{Source: "robot", Version: 1, CreatedBy: "a", Output: json.RawMessage(`{}`)}))
	require.Error(t, a.SaveVersion(ctx, SaveVersionInput{Source: "agent", Version: 0, CreatedBy: "a", Output: json.RawMessage(`{}`)}))
	require.Error(t, a.CreateApproval(ctx, CreateApprovalInput{ApprovalID: "x", Kind: "approval"}), "role required")
	require.Error(t, a.CreateApproval(ctx, CreateApprovalInput{ApprovalID: "x", Kind: "nope", Role: "pm"}))
	require.Error(t, a.CloseApproval(ctx, CloseApprovalInput{ApprovalID: "x", Status: "approved"}))
	require.Error(t, a.SetRunControl(ctx, SetRunControlInput{Mode: "yolo"}))
	require.Error(t, a.FinishRun(ctx, FinishRunInput{RunStatus: "waiting"}))
	require.Error(t, a.SaveReadiness(ctx, ReadinessReport{}))
	require.Error(t, a.ApproveVersion(ctx, ApproveVersionInput{Version: 1}))
}
