package reader

import (
	"context"
	_ "embed"
	"encoding/json"
	"fmt"
	"time"

	"folio.local/apps/agent/roleplay"
	q "folio.local/apps/api/internal/repository/queries/reader"
	"github.com/gin-gonic/gin"
)

// Only the domestic reader adapters opt in. Old clients and previews are excluded.
func metricClient(c *gin.Context) string {
	if c.Request == nil {
		return ""
	}
	for _, choice := range c.Request.Header.Values("X-Pack-Opt-Out") {
		if choice != "" && choice != "0" {
			return ""
		}
	}
	sources := c.Request.Header.Values("X-Roleplay-Metrics")
	if len(sources) != 1 {
		return ""
	}
	switch source := sources[0]; source {
	case "web", "ios":
		return source
	}
	return ""
}

//go:embed cast-credits.json
var castCredits []byte

var creditedNames = func() map[[3]string]string {
	var rows []struct{ Work, Slug, Name, Credit string }
	if err := json.Unmarshal(castCredits, &rows); err != nil {
		panic(err)
	}
	out := make(map[[3]string]string)
	for _, row := range rows {
		alias := fmt.Sprintf("cast-%x", tokenDigest(row.Credit)[:6])
		for _, id := range []string{alias, row.Slug} {
			out[[3]string{row.Work, id, row.Credit}] = row.Name
		}
	}
	return out
}()

func metricCharacter(work string, scene roleplay.Scene) string {
	if name := creditedNames[[3]string{work, scene.Character, scene.CharacterName}]; name != "" {
		return name
	}
	return scene.CharacterName
}

// Counts only. No user keys, request identifiers, transcript or per-reader timestamps.
type roleplayReportRow struct {
	Work           string `json:"work"`
	Character      string `json:"character"`
	Attempts       int64  `json:"attempts"`
	Failed         int64  `json:"failed"`
	Expired        int64  `json:"expired"`
	Retried        int64  `json:"retried"`
	Recovered      int64  `json:"recovered"`
	P50            *int64 `json:"p50Ms"`
	P95            *int64 `json:"p95Ms"`
	Readers        int64  `json:"readers"`
	DayBase        int64  `json:"dayBase"`
	DayReturns     int64  `json:"dayReturns"`
	RoleBase       int64  `json:"roleBase"`
	RoleReturns    int64  `json:"roleReturns"`
	EpisodeBase    int64  `json:"episodeBase"`
	EpisodeReturns int64  `json:"episodeReturns"`
}

func (s service) roleplayMetrics(c *gin.Context) {
	platform := c.DefaultQuery("platform", "web")
	if platform != "web" && platform != "ios" {
		c.AbortWithStatus(400)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 5*time.Second)
	defer cancel()
	asOf := time.Now().UTC()
	rows, err := s.db.Query(ctx, q.RoleplayMetrics, asOf, platform)
	if err != nil {
		unavailable(c)
		return
	}
	defer rows.Close()
	var result []roleplayReportRow
	for rows.Next() {
		var r roleplayReportRow
		if rows.Scan(&r.Work, &r.Character, &r.Attempts, &r.Failed, &r.Expired, &r.Retried, &r.Recovered, &r.P50, &r.P95, &r.Readers, &r.DayBase, &r.DayReturns, &r.RoleBase, &r.RoleReturns, &r.EpisodeBase, &r.EpisodeReturns) != nil {
			unavailable(c)
			return
		}
		result = append(result, r)
	}
	if rows.Err() != nil || len(result) == 0 {
		unavailable(c)
		return
	}
	c.JSON(200, gin.H{"asOf": asOf, "platform": platform, "rows": result})
}
