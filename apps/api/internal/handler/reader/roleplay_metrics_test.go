package reader

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"folio.local/apps/agent/roleplay"
	q "folio.local/apps/api/internal/repository/queries/reader"
	fixture "folio.local/apps/api/internal/testsupport/fixtures"
	"github.com/gin-gonic/gin"
)

func TestRoleplayMetricClientRequiresUnambiguousConsent(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("POST", "/", nil)
	h := c.Request.Header
	h.Set("X-Roleplay-Metrics", "ios")
	if metricClient(c) != "ios" {
		t.Fatal("missing known platform")
	}
	h.Add("X-Roleplay-Metrics", "web")
	if metricClient(c) != "" {
		t.Fatal("ambiguous platform")
	}
	h.Set("X-Roleplay-Metrics", "web")
	h.Set("X-Pack-Opt-Out", "0")
	h.Add("X-Pack-Opt-Out", "1")
	if metricClient(c) != "" {
		t.Fatal("conflicting opt-out ignored")
	}
}

func readRoleplayReport(t *testing.T, a explorationTestAPI, client string) []roleplayReportRow {
	t.Helper()
	body := opsCall(t, a.router, "GET", "roleplay-metrics?platform="+client, "Bearer metrics-only", "", 200)
	var payload struct {
		Platform string
		Rows     []roleplayReportRow
	}
	if err := json.Unmarshal([]byte(body), &payload); err != nil || payload.Platform != client || len(payload.Rows) == 0 || payload.Rows[0].Work != "" {
		t.Fatal(body, err)
	}
	for _, private := range []string{a.reader, "run_id", "audience", "request_id", "你为什么"} {
		if strings.Contains(body, private) {
			t.Fatal("exposed private fields")
		}
	}
	return payload.Rows
}

func TestRoleplayMetricWindow(t *testing.T) {
	t.Setenv("PLAYER_METRICS_TOKEN", "metrics-only")
	a := newExplorationTestAPI(t, false)
	opsCall(t, a.router, "GET", "roleplay-metrics", "", "", 401)
	opsCall(t, a.router, "GET", "roleplay-metrics?platform=other", "Bearer metrics-only", "", 400)
	if empty := readRoleplayReport(t, a, "web"); len(empty) != 1 || empty[0].P50 != nil || empty[0].DayBase != 0 {
		t.Fatal(empty)
	}
	now := time.Now().In(time.FixedZone("Shanghai", 8*3600))
	midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
	put := func(who, key, work string, ep int, person string, days int, ms int, outcome string, first bool) {
		a.exec(t, fixture.RoleplayMetricSample, "web", who, key, work, ep, person, first, midnight.AddDate(0, 0, -days).Add(12*time.Hour), ms, outcome)
	}
	put("a", "1", "one", 4, "小雪", 16, 600, "completed", true)
	put("a", "2", "one", 5, "小雨", 15, 120, "completed", false)
	put("a", "3", "one", 4, "小雪", 9, 40, "completed", false)
	put("b", "4", "one", 4, "小雪", 14, 3000, "completed", true)
	put("b", "5", "two", 5, "小雪", 12, 500, "completed", false)
	put("c", "6", "one", 4, "小雪", 7, 900, "expired", true)
	put("c", "7", "one", 4, "小雪", 7, 400, "completed", false)
	put("d", "8", "one", 4, "小雪", 1, 400, "completed", false)
	put("e", "9", "one", 4, "小雪", 31, 500, "completed", true)
	rows := readRoleplayReport(t, a, "web")
	r := rows[0]
	if len(rows) != 4 || r.Attempts != 3 || r.Expired != 1 || r.Failed != 0 || r.P50 == nil || *r.P50 != 600 || *r.P95 != 3000 ||
		r.Readers != 4 || r.DayBase != 3 || r.DayReturns != 1 || r.RoleBase != 2 || r.RoleReturns != 1 ||
		r.EpisodeBase != 1 || r.EpisodeReturns != 1 || rows[1].Work != "one" || rows[1].Character != "小雪" || rows[1].RoleReturns != 1 {
		t.Fatalf("wrong window or denominator %+v", rows)
	}
	if len(readRoleplayReport(t, a, "ios")) != 1 {
		t.Fatal("cross-platform leak")
	}
	// The first eligible day starts at midnight in Shanghai. Include replies
	// accepted just before the boundary and settled just after it.
	a.exec(t, fixture.RoleplayMetricSample, "web", "f", "1", "one", 4, "小雪", true,
		midnight.AddDate(0, 0, -27).Add(-time.Second), 1500, "completed")
	if boundary := readRoleplayReport(t, a, "web")[0]; boundary.Readers != 5 || boundary.Attempts != 4 {
		t.Fatal("cross-midnight completion or reused request ID lost", boundary)
	}
	if res, err := a.db.Exec(a.ctx, q.PruneRoleplayMetrics); err != nil || res.RowsAffected() != 1 {
		t.Fatal(res, err)
	}
}

func TestRoleplayMetricRetryCohorts(t *testing.T) {
	t.Setenv("PLAYER_METRICS_TOKEN", "metrics-only")
	a := newExplorationTestAPI(t, false)
	now := time.Now().In(time.FixedZone("Shanghai", 8*3600))
	start := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location()).AddDate(0, 0, -27)
	put := func(key, person, outcome string, offset time.Duration) {
		t.Helper()
		a.exec(t, fixture.RoleplayMetricSample, "web", "a", key, "one", 4, person, true, start.Add(offset), 200, outcome)
	}
	// The reply counts as activity. It was not a successful first attempt
	// just because the original failure fell outside the reporting window.
	put("prior", "小雪", "failed", -time.Minute)
	put("prior", "小雪", "completed", time.Minute)
	if r := readRoleplayReport(t, a, "web")[0]; r.Readers != 1 || r.Attempts != 0 || r.P50 != nil || r.P95 != nil {
		t.Fatalf("retry at the window boundary was treated as a new attempt: %+v", r)
	}
	// A corrected credit must not split a request's numerator from its
	// denominator. Multiple retries still represent one recovery.
	put("retry", "小雪", "failed", 2*time.Minute)
	put("retry", "小雪", "failed", 3*time.Minute)
	put("retry", "小雪同学", "completed", 4*time.Minute)
	rows := readRoleplayReport(t, a, "web")
	if len(rows) != 3 {
		t.Fatal(rows)
	}
	for _, r := range rows {
		want := int64(1)
		if r.Character == "小雪同学" {
			want = 0
		}
		if r.Attempts != want || r.Failed != want || r.Retried != want || r.Recovered != want || r.P50 != nil || r.P95 != nil {
			t.Fatalf("split retry cohort: %+v", rows)
		}
	}
}

func TestRoleplayMetricRetryAndPrivacy(t *testing.T) {
	t.Setenv("PLAYER_METRICS_TOKEN", "metrics-only")
	a := newExplorationTestAPI(t, false)
	work, chapter, scene, _, _ := roleplayFixture(t)
	var calls atomic.Int32
	model := mockRoleplayReply(t, func(_, _ string) (string, int) {
		if calls.Add(1) == 1 {
			return "", 504
		}
		return "先听他说完。", 200
	})
	t.Setenv("EXPLORATION_MODEL_BASE_URL", model.URL)
	role := "roleplay/" + work + "/" + chapter
	a.exec(t, q.ConfirmEpisodeWatched, a.reader, work, chapter)
	id := eventID()
	a.exec(t, q.CreateRoleplaySession, a.reader, work, chapter, id, scene.ID, 1)
	send := func(turn, platform, optOut string, want int) {
		body, _ := json.Marshal(roleplay.Input{ID: turn, Action: roleplay.Speak, Text: scene.Prompt})
		req := httptest.NewRequest("POST", "/api/v1/reader/"+role+"/sessions/"+id, bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer "+a.token)
		req.Header.Set("X-Reader-ID", a.reader)
		req.Header.Set("X-Roleplay-Metrics", platform)
		req.Header.Set("X-Pack-Opt-Out", optOut)
		out := httptest.NewRecorder()
		a.router.ServeHTTP(out, req)
		if out.Code != want {
			t.Fatal(out.Code, out.Body)
		}
	}
	turn := eventID()
	send(turn, "web", "", 504)
	send(turn, "web", "", 200)
	send(turn, "web", "", 200)
	send(eventID(), "web", "1", 200)
	send(eventID(), "", "", 200)
	r := readRoleplayReport(t, a, "web")[0]
	if r.Attempts != 1 || r.Failed != 1 || r.Retried != 1 || r.Recovered != 1 || r.P95 != nil || r.Readers != 1 {
		t.Fatalf("%+v", r)
	}
	var count int
	if err := a.db.QueryRow(a.ctx, fixture.RoleplayMetricCount).Scan(&count); err != nil || count != 2 {
		t.Fatal(count, err)
	}
	a.exec(t, q.DeleteReaderAccount, tokenDigest(a.token))
	if len(readRoleplayReport(t, a, "web")) != 1 {
		t.Fatal("account deletion left events")
	}
}

func TestRoleplayMetricNames(t *testing.T) {
	s := roleplay.Scene{Character: "cast-49f5c143ee85", CharacterName: "寿子"}
	if metricCharacter("seitokai-ana-tv-2026", s) != "古都吹寿子" || metricCharacter("other", s) != "寿子" {
		t.Fatal("alias scope")
	}
}

func TestRoleplayMetricGuestClaimAndUnavailableCollector(t *testing.T) {
	t.Setenv("PLAYER_METRICS_TOKEN", "metrics-only")
	t.Setenv("FOLIO_GUEST_AI_TRIAL_TURNS", "3")
	a := newExplorationTestAPI(t, true)
	work, chapter, scene, _, _ := roleplayFixture(t)
	role := "roleplay/" + work + "/" + chapter
	g := trialClient{api: a, metrics: "ios"}.issue(t)
	g.call(t, "POST", role+"/confirm", map[string]bool{"watched": true}, 200)
	id := eventID()
	g.call(t, "POST", role+"/sessions", map[string]string{"id": id, "scene": scene.ID, "readerIdentity": scene.ReaderIdentity}, 200)
	room := role + "/sessions/" + id
	speak := func() {
		g.call(t, "POST", room, roleplay.Input{ID: eventID(), Action: roleplay.Speak, Text: scene.Prompt}, 200)
	}
	speak()
	if r := readRoleplayReport(t, a, "ios")[0]; r.Attempts != 1 || r.Readers != 1 || r.P50 == nil {
		t.Fatal(r)
	}
	// A broken optional collector must not roll back the actual next reply.
	a.exec(t, fixture.RejectNewRoleplayMetrics)
	speak()
	var count int
	if err := a.db.QueryRow(a.ctx, fixture.RoleplayMetricCount).Scan(&count); err != nil || count != 1 {
		t.Fatal(count, err)
	}
	claimMetricGuest(t, a, g)
	if readRoleplayReport(t, a, "ios")[0].Readers != 1 {
		t.Fatal("claim lost a guest completion")
	}
	a.exec(t, q.DeleteReaderAccount, tokenDigest(a.token))
	if readRoleplayReport(t, a, "ios")[0].Readers != 0 {
		t.Fatal("guest activity was not reassigned on claim")
	}
}

func claimMetricGuest(t *testing.T, a explorationTestAPI, g trialClient) {
	t.Helper()
	code, hash, err := generateCode()
	if err != nil {
		t.Fatal(err)
	}
	const email = "runtime-fixture@example.invalid"
	a.exec(t, q.IssueCode, email, hash)
	g.call(t, "POST", "verify", map[string]string{"email": email, "code": code}, 200)
}

func TestRoleplayMetricRetryAfterClaim(t *testing.T) {
	t.Setenv("PLAYER_METRICS_TOKEN", "metrics-only")
	t.Setenv("FOLIO_GUEST_AI_TRIAL_TURNS", "3")
	a := newExplorationTestAPI(t, false)
	work, chapter, scene, _, _ := roleplayFixture(t)
	var calls atomic.Int32
	model := mockRoleplayReply(t, func(_, _ string) (string, int) {
		if calls.Add(1) == 1 {
			return "", 504
		}
		return "再听听看。", 200
	})
	t.Setenv("EXPLORATION_MODEL_BASE_URL", model.URL)
	role := "roleplay/" + work + "/" + chapter
	g := trialClient{api: a, metrics: "web"}.issue(t)
	g.call(t, "POST", role+"/confirm", map[string]bool{"watched": true}, 200)
	id := eventID()
	g.call(t, "POST", role+"/sessions", map[string]string{"id": id, "scene": scene.ID, "readerIdentity": scene.ReaderIdentity}, 200)
	room := role + "/sessions/" + id
	turn := roleplay.Input{ID: eventID(), Action: roleplay.Speak, Text: scene.Prompt}
	g.call(t, "POST", room, turn, 504)
	claimMetricGuest(t, a, g)
	body, _ := json.Marshal(turn)
	req := httptest.NewRequest("POST", "/api/v1/reader/"+room, bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.token)
	req.Header.Set("X-Reader-ID", a.reader)
	req.Header.Set("X-Roleplay-Metrics", "web")
	out := httptest.NewRecorder()
	a.router.ServeHTTP(out, req)
	if out.Code != 200 {
		t.Fatal(out.Code, out.Body)
	}
	r := readRoleplayReport(t, a, "web")[0]
	if r.Attempts != 1 || r.Failed != 1 || r.Retried != 1 || r.Recovered != 1 || r.P95 != nil || r.Readers != 1 {
		t.Fatalf("retry after claim counted as a new attempt: %+v", r)
	}
}
