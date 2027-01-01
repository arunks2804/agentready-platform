package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/db"
)

const runThread = "/v1/chat/run." + runID

func chatRun(st *fakeStore) {
	r := st.runs[runID]
	r.Title, r.Brief = "Receipts", "Send receipts"
	r.Stages = []db.Stage{
		{Number: 1, CurrentVersion: 3, Output: json.RawMessage(`{"sections":{"goals":{"g":1}}}`)},
		{Number: 2, CurrentVersion: 1, Output: json.RawMessage(`{"prototype":{"screens":[{"title":"Receipts"}]}}`)},
	}
	r.Product = json.RawMessage(`{"id":"merchant","name":"Merchant Dashboard","look":{"brand":{"primary":"#0f766e"}}}`)
	st.runs[runID] = r
}

const planReply = `{"kind":"change","answer":"It starts at the PRD.","changes":[
 {"stage":1,"parts":["requirements"],"summary":"Add FR-10","request":"Add FR-10: SMS receipts"},
 {"stage":2,"parts":["Receipts"],"summary":"Add an SMS toggle","request":"Add the toggle"}],
 "design":{"route":"deviation","what":"pill buttons","styles":{"button":{"shape":"pill"}},"brand":{}}}`

func send(t *testing.T, h http.Handler, token, msg string) chatEntry {
	rec := do(h, "POST", runThread, token, map[string]any{"message": msg, "stage": 2, "pointed_at": []string{"Receipts"}})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var e chatEntry
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &e))
	return e
}

func TestChatSendsThePageToTheAgentAndKeepsTheThread(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(`{"kind":"answer","answer":"One screen."}`)
	e := send(t, h, "pm", "Which screens?")
	require.Equal(t, "", e.Status, "an answer has nothing to decide")
	require.Equal(t, "chat.reply", or.tasks[0].Task)
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	require.JSONEq(t, `{"kind":"stage","run_id":"`+runID+`","stage":2}`, string(in["page"]))
	require.Contains(t, string(in["stages"]), `"Receipts"`)
	require.JSONEq(t, `{"brand":{"primary":"#0f766e"}}`, string(in["look"]))
	require.JSONEq(t, `["Receipts"]`, string(in["pointed_at"]))

	rec := do(h, "GET", runThread, "viewer", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	var th chatThread
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &th))
	require.Len(t, th.Messages, 1)
	require.Equal(t, "Which screens?", th.Messages[0].Text)
}

func TestAViewerOnlyAsks(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(`{"kind":"answer","answer":"ok"}`)
	send(t, h, "viewer", "round the buttons")
	require.Contains(t, string(or.tasks[0].Input), `"mode":"ask"`)
}

func TestMakeTheChangeSendsEachStageToTheWorkflowInOrder(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(planReply)
	e := send(t, h, "pm", "Send receipts by SMS too")
	require.Equal(t, "proposed", e.Status)

	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "pm", map[string]any{"reason": "older users"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, or.signals, 2)
	require.Equal(t, 1, or.signals[0].Stage)
	require.Equal(t, []string{"requirements"}, or.signals[0].Parts)
	require.Nil(t, or.signals[0].Deviation)
	require.Equal(t, 2, or.signals[1].Stage)
	require.JSONEq(t, `{"what":"pill buttons","reason":"older users","styles":{"button":{"shape":"pill"}},"brand":{}}`,
		string(or.signals[1].Deviation))
	var out chatEntry
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	require.Equal(t, "applied", out.Status)
	require.Equal(t, map[int]int{1: 3, 2: 1}, out.Applied.Before, "what undo goes back to")

	again := do(h, "POST", runThread+"/"+e.ID+"/apply", "pm", map[string]any{})
	require.Equal(t, http.StatusConflict, again.Code, "a change is made once")
}

func TestOnlyChangeThisStage(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(planReply)
	e := send(t, h, "pm", "Send receipts by SMS too")
	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "pm", map[string]any{"choice": "here"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, or.signals, 1)
	require.Equal(t, 2, or.signals[0].Stage)
}

func TestEachStagesOwnerMakesTheirPart(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(planReply)
	e := send(t, h, "tl", "Send receipts by SMS too")
	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "tl", map[string]any{})
	require.Equal(t, http.StatusForbidden, rec.Code)
	require.Contains(t, rec.Body.String(), "PRD needs the pm")
	require.Empty(t, or.signals, "nothing is half-applied")
	require.Equal(t, http.StatusOK, do(h, "POST", runThread+"/"+e.ID+"/apply", "pm", map[string]any{}).Code,
		"the PM makes it from the same chat")
}

func TestADesignSystemChangeNeedsAChoice(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(`{"kind":"change","answer":"This changes the look.","changes":[
	 {"stage":2,"parts":[],"summary":"New brand colour","request":"Use red"}],
	 "design":{"route":"design_system","what":"red brand","styles":{},"brand":{"primary":"#ff0000"}}}`)
	e := send(t, h, "dl", "make it red")
	require.Equal(t, http.StatusConflict, do(h, "POST", runThread+"/"+e.ID+"/apply", "dl", map[string]any{}).Code)
	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "dl", map[string]any{"choice": "just_this_run", "reason": "campaign"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Contains(t, string(or.signals[0].Deviation), `"primary":"#ff0000"`)
}

func TestNotNowChangesNothing(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(planReply)
	e := send(t, h, "pm", "Send receipts by SMS too")
	rec := do(h, "POST", runThread+"/"+e.ID+"/decline", "pm", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"status":"declined"`)
	require.Empty(t, or.signals)
}

func TestUndoPutsBackTheVersionBeforeTheChange(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(`{"kind":"change","answer":"ok","changes":[{"stage":2,"parts":[],"summary":"s","request":"r"}]}`)
	e := send(t, h, "pm", "tweak")
	require.Equal(t, http.StatusOK, do(h, "POST", runThread+"/"+e.ID+"/apply", "pm", map[string]any{}).Code)
	rec := do(h, "POST", runThread+"/"+e.ID+"/undo", "pm", map[string]any{})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	last := or.signals[len(or.signals)-1]
	require.Equal(t, "edit", last.Type)
	require.JSONEq(t, `{"a":1}`, string(last.Output), "version 1, the one before the change")
	require.Contains(t, last.Text, "Undo")
	require.Contains(t, rec.Body.String(), `"status":"undone"`)
	require.Equal(t, http.StatusConflict, do(h, "POST", runThread+"/"+e.ID+"/undo", "pm", map[string]any{}).Code)
}

func TestRestoreAVersion(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	rec := do(h, "POST", "/v1/runs/"+runID+"/stages/2/restore", "pm", map[string]any{"version": 1})
	require.Equal(t, http.StatusAccepted, rec.Code, rec.Body.String())
	require.Equal(t, "Restored v1", or.signals[0].Text)
	require.Equal(t, http.StatusNotFound, do(h, "POST", "/v1/runs/"+runID+"/stages/2/restore", "pm", map[string]any{"version": 9}).Code)
	require.Equal(t, http.StatusForbidden, do(h, "POST", "/v1/runs/"+runID+"/stages/1/restore", "tl", map[string]any{"version": 1}).Code)
}

func TestMergePartPutsBackOneSection(t *testing.T) {
	cur := json.RawMessage(`{"sections":{"goals":"new","requirements":"new"},"prd":"x"}`)
	old := json.RawMessage(`{"sections":{"goals":"old","requirements":"old"}}`)
	out, err := mergePart(1, cur, old, "FR-04")
	require.NoError(t, err)
	require.JSONEq(t, `{"sections":{"goals":"new","requirements":"old"},"prd":"x"}`, string(out))
	_, err = mergePart(2, cur, old, "Receipts")
	require.Error(t, err)
}

func TestChatThreadsAreOnlyForKnownPages(t *testing.T) {
	_, _, h := setup()
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/chat/nonsense", "pm", nil).Code)
	require.Equal(t, http.StatusNotFound, do(h, "GET", "/v1/chat/run."+runID+".7", "pm", nil).Code)
	rec := do(h, "POST", "/v1/chat/run."+runID, "pm", map[string]any{"message": "hi"})
	require.Equal(t, http.StatusBadRequest, rec.Code, "a run's chat needs the stage")
	require.Equal(t, http.StatusOK, do(h, "GET", "/v1/chat/new-run", "pm", nil).Code)
}

func TestTheGeneralChatIsEachPersonsOwnAndKnowsWhatExists(t *testing.T) {
	st, or, h := setup()
	chatRun(st)
	or.taskOut = json.RawMessage(`{"kind":"answer","answer":"Receipts is waiting on the Design."}`)
	rec := do(h, "POST", "/v1/chat/general", "pm", map[string]any{"message": "What's waiting?"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	require.JSONEq(t, `{"kind":"general","stage":0}`, string(in["page"]))
	require.Contains(t, string(in["runs"]), `"Receipts"`)
	require.Contains(t, string(in["design_systems"]), `"nova-merchant"`)
	require.Contains(t, string(in["products"]), `"merchant-dashboard"`)

	var th chatThread
	rec = do(h, "GET", "/v1/chat/general", "dl", nil)
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &th))
	require.Empty(t, th.Messages, "another person's general chat is their own")
}

// storyRun is a lean run building its stories: S-1 is merged, S-2 is being built and S-3 hasn't started.
func storyRun(st *fakeStore) {
	chatRun(st)
	r := st.runs[runID]
	r.Flow = "lean"
	r.Stages = append(r.Stages,
		db.Stage{Number: 3, ApprovedVersion: 1, CurrentVersion: 1, Output: json.RawMessage(`{"runtime":"node"}`)},
		db.Stage{Number: 4, ApprovedVersion: 1, CurrentVersion: 1, Output: json.RawMessage(`{"stories":[{"id":"S-1","title":"Log"},{"id":"S-2","title":"Streak"},{"id":"S-3","title":"Nudge"}]}`)},
		db.Stage{Number: 5, ApprovedVersion: 1, CurrentVersion: 1, Output: json.RawMessage(`{"repo":"arun/fitness"}`)},
		db.Stage{Number: 12, StoryID: "S-1", ApprovedVersion: 1, CurrentVersion: 1, Output: json.RawMessage(`{"pr":{"number":7}}`)},
		db.Stage{Number: 8, StoryID: "S-2", CurrentVersion: 1, Output: json.RawMessage(`{"files":["src/streak.js"]}`)},
	)
	st.runs[runID] = r
}

func codeChange(story string) json.RawMessage {
	return json.RawMessage(`{"kind":"change","answer":"I'll rename it.","changes":[{"stage":8,"story":"` + story + `","parts":[],"summary":"Rename streak to run","request":"Rename the streak field to run"}]}`)
}

func sendOn(t *testing.T, h http.Handler, stage int, story string) chatEntry {
	rec := do(h, "POST", runThread, "tl", map[string]any{"message": "rename streak to run", "stage": stage, "story": story})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var e chatEntry
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &e))
	return e
}

func TestTheChatOnAStorysCodeChangesThatStory(t *testing.T) {
	st, or, h := setup()
	storyRun(st)
	or.taskOut = codeChange("")
	e := sendOn(t, h, 8, "S-2")
	var in map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(or.tasks[0].Input, &in))
	require.Contains(t, string(in["story"]), `src/streak.js`, "the agent reads the story's own stages")
	require.Contains(t, string(in["stories"]), `"state":"merged"`)
	require.Contains(t, string(in["stages"]), `"stories"`, "and the tech plan")

	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "tl", map[string]any{})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Len(t, or.signals, 1)
	require.Equal(t, 8, or.signals[0].Stage)
	require.Equal(t, "S-2", or.signals[0].StoryID, "a change to this code is for the story the person is on")
	require.Equal(t, http.StatusConflict, do(h, "POST", runThread+"/"+e.ID+"/undo", "tl", map[string]any{}).Code,
		"code is changed again by asking, not undone")
}

func TestAChangeToAMergedStoryBecomesAFixRun(t *testing.T) {
	st, or, h := setup()
	storyRun(st)
	or.taskOut = codeChange("S-1")
	e := sendOn(t, h, 8, "S-1")
	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "tl", map[string]any{})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	require.Empty(t, or.signals, "S-1's merged pull request isn't touched")
	require.Len(t, or.started, 1)
	require.Equal(t, "bug", or.started[0].StartFrom)
	require.Equal(t, "code", or.started[0].BugKind)
	var out chatEntry
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &out))
	require.Equal(t, []string{or.started[0].RunID}, out.Applied.FixRuns)
}

func TestAStoryThatHasntStartedCantBeChangedYet(t *testing.T) {
	st, or, h := setup()
	storyRun(st)
	or.taskOut = codeChange("S-3")
	e := sendOn(t, h, 8, "S-2")
	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "tl", map[string]any{})
	require.Equal(t, http.StatusConflict, rec.Code)
	require.Contains(t, rec.Body.String(), "S-3 hasn't started yet")
	require.Equal(t, http.StatusBadRequest, do(h, "POST", runThread, "tl", map[string]any{"message": "x", "stage": 8}).Code,
		"a story stage needs its story")
}

func TestOnlyAPMOrTechLeadStartsAFixRunFromTheChat(t *testing.T) {
	st, or, h := setup()
	storyRun(st)
	or.taskOut = json.RawMessage(`{"kind":"change","answer":"ok","changes":[{"stage":13,"story":"S-1","parts":[],"summary":"Change the preview","request":"Change the preview"}]}`)
	rec := do(h, "POST", runThread, "sre", map[string]any{"message": "change the preview", "stage": 13, "story": "S-1"})
	require.Equal(t, http.StatusOK, rec.Code, rec.Body.String())
	var e chatEntry
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &e))
	require.Equal(t, http.StatusForbidden, do(h, "POST", runThread+"/"+e.ID+"/apply", "sre", map[string]any{}).Code)
	require.Empty(t, or.started, "no fix run")
}

func TestAPartlyMadeChangeIsNotMadeTwice(t *testing.T) {
	st, or, h := setup()
	storyRun(st)
	or.taskOut = json.RawMessage(`{"kind":"change","answer":"ok","changes":[
	 {"stage":8,"story":"S-1","parts":[],"summary":"Rename it in S-1","request":"Rename it"},
	 {"stage":8,"story":"S-2","parts":[],"summary":"Rename it in S-2","request":"Rename it"}]}`)
	e := sendOn(t, h, 8, "S-2")
	or.sigErr = errors.New("temporal down")
	rec := do(h, "POST", runThread+"/"+e.ID+"/apply", "tl", map[string]any{})
	require.Equal(t, http.StatusServiceUnavailable, rec.Code)
	require.Contains(t, rec.Body.String(), "Part of the change was made")
	require.Len(t, or.started, 1, "S-1's fix run started")
	or.sigErr = nil
	require.Equal(t, http.StatusConflict, do(h, "POST", runThread+"/"+e.ID+"/apply", "tl", map[string]any{}).Code,
		"a retry doesn't start S-1's fix run again")
	require.Len(t, or.started, 1)
}

func TestTheRunPageGetsItsStoriesStages(t *testing.T) {
	st, _, h := setup()
	storyRun(st)
	rec := do(h, "GET", "/v1/runs/"+runID, "viewer", nil)
	require.Equal(t, http.StatusOK, rec.Code)
	require.Contains(t, rec.Body.String(), `"story_id":"S-2"`)
}
