package activities

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

type fakeStore struct{ calls int }

func (f *fakeStore) StageStarted(context.Context, StageStartedInput) error   { f.calls++; return nil }
func (f *fakeStore) StageFinished(context.Context, StageFinishedInput) error { f.calls++; return nil }
func (f *fakeStore) CreateApproval(context.Context, CreateApprovalInput) error {
	f.calls++
	return nil
}
func (f *fakeStore) FinishRun(context.Context, FinishRunInput) error { f.calls++; return nil }

func TestValidation(t *testing.T) {
	s := &fakeStore{}
	a := &Activities{Store: s}
	ctx := context.Background()
	require.Error(t, a.FinishRun(ctx, FinishRunInput{RunStatus: "bogus", StageStatus: "done"}))
	require.Error(t, a.StageFinished(ctx, StageFinishedInput{Status: "bogus"}))
	require.Error(t, a.CreateApproval(ctx, CreateApprovalInput{}))
	require.Equal(t, 0, s.calls)
	require.NoError(t, a.FinishRun(ctx, FinishRunInput{RunStatus: "completed", StageStatus: "done"}))
	require.Equal(t, 1, s.calls)
}
