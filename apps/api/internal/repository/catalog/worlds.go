package catalog

import (
	"context"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"folio.local/apps/api/internal/repository/database"
	queries "folio.local/apps/api/internal/repository/queries/catalog"
)

func Discovery(ctx context.Context, db *pgxpool.Pool) ([]byte, error) {
	return database.ReadJSON(ctx, db, queries.Discovery)
}

func HomeWorlds(ctx context.Context, db *pgxpool.Pool) ([]byte, error) {
	return database.ReadJSON(ctx, db, queries.HomeWorlds)
}

func World(ctx context.Context, db *pgxpool.Pool, work string) ([]byte, error) {
	// Compiling the legacy overview costs more than executing it. Limit the
	// setting to this read so pooled connections keep their session defaults.
	var body []byte
	err := pgx.BeginTxFunc(ctx, db, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, queries.DisableWorldJIT); err != nil {
			return err
		}
		var err error
		body, err = database.ReadJSON(ctx, tx, queries.World, work)
		return err
	})
	if err != nil {
		return nil, err
	}
	return body, nil
}

func Character(ctx context.Context, db *pgxpool.Pool, work, person string) ([]byte, error) {
	return database.ReadJSON(ctx, db, queries.Character, work, person)
}

func Chapter(ctx context.Context, db *pgxpool.Pool, work, chapter string) ([]byte, error) {
	return database.ReadJSON(ctx, db, queries.Chapter, work, chapter)
}

func Scene(ctx context.Context, db *pgxpool.Pool, work, scene string) ([]byte, error) {
	return database.ReadJSON(ctx, db, queries.Scene, work, scene)
}

func SitemapEntries(ctx context.Context, db *pgxpool.Pool) ([]byte, error) {
	return database.ReadJSON(ctx, db, queries.SitemapEntries)
}
