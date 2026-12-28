package catalog_test

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"folio.local/apps/api/internal/repository/catalog"
	"folio.local/apps/api/internal/testsupport"
	sqltest "folio.local/apps/api/internal/testsupport/fixtures"
)

func TestWorldReadRestoresPooledSession(t *testing.T) {
	ctx := t.Context()
	db := testsupport.Database(t)
	cfg := db.Config()
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["jit"] = "on"
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	type session struct {
		pid           int
		jit, readOnly string
	}
	settings := func() session {
		t.Helper()
		var s session
		if err := pool.QueryRow(ctx, sqltest.WorldConnectionSettings).Scan(&s.pid, &s.jit, &s.readOnly); err != nil {
			t.Fatal(err)
		}
		return s
	}
	before := settings()
	if before.jit != "on" {
		t.Fatalf("expected jit enabled before reading a work: %+v", before)
	}
	for i, pages := range []string{`{"world":{"work":{"slug":"sample"}}}`, `{}`} {
		if _, err := db.Exec(ctx, sqltest.SeedSubscribedCharacterHead, "sample", i+1, "fixture", pages); err != nil {
			t.Fatal(err)
		}
		body, err := catalog.World(ctx, pool, "sample")
		if i == 0 {
			var result struct{ Work struct{ Slug string } }
			if err != nil || json.Unmarshal(body, &result) != nil || result.Work.Slug != "sample" {
				t.Fatalf("published work: %v %s", err, body)
			}
		} else if !errors.Is(err, pgx.ErrNoRows) || body != nil {
			t.Fatalf("withdrawn work: %v %s", err, body)
		}
		if after := settings(); after != before {
			t.Fatalf("pooled session changed after revision %d: before %+v, after %+v", i+1, before, after)
		}
	}
}
