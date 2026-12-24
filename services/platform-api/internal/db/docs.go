package db

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Doc is one company-standards document: the company, a design system, a tech profile or a product.
type Doc struct {
	Kind string
	ID   string
	Doc  json.RawMessage
}

// ListDocs returns a kind's documents, newest first; documents seeded together keep their seed order.
func (s *Store) ListDocs(ctx context.Context, kind string) ([]json.RawMessage, error) {
	rows, err := s.Pool.Query(ctx, `SELECT doc FROM standard_docs WHERE kind=$1 ORDER BY created_at DESC, seq`, kind)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[json.RawMessage])
}

func (s *Store) GetDoc(ctx context.Context, kind, id string) (json.RawMessage, error) {
	var d json.RawMessage
	err := s.Pool.QueryRow(ctx, `SELECT doc FROM standard_docs WHERE kind=$1 AND id=$2`, kind, id).Scan(&d)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return d, err
}

// CreateDoc inserts a document; ErrConflict if one with that id exists.
func (s *Store) CreateDoc(ctx context.Context, kind, id string, doc json.RawMessage) error {
	_, err := s.Pool.Exec(ctx, `INSERT INTO standard_docs (kind, id, doc) VALUES ($1, $2, $3)`, kind, id, doc)
	var pe *pgconn.PgError
	if errors.As(err, &pe) && pe.Code == "23505" {
		return ErrConflict
	}
	return err
}

// UpdateDoc changes a document under a row lock, so concurrent edits don't overwrite each other.
func (s *Store) UpdateDoc(ctx context.Context, kind, id string, fn func(json.RawMessage) (json.RawMessage, error)) (json.RawMessage, error) {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	var cur json.RawMessage
	err = tx.QueryRow(ctx, `SELECT doc FROM standard_docs WHERE kind=$1 AND id=$2 FOR UPDATE`, kind, id).Scan(&cur)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	next, err := fn(cur)
	if err != nil {
		return nil, err
	}
	if _, err := tx.Exec(ctx, `UPDATE standard_docs SET doc=$3, updated_at=now() WHERE kind=$1 AND id=$2`, kind, id, next); err != nil {
		return nil, err
	}
	return next, tx.Commit(ctx)
}

// SeedDocs inserts documents that don't exist yet, in order, in one transaction. Existing documents are kept.
func (s *Store) SeedDocs(ctx context.Context, docs []Doc) error {
	tx, err := s.Pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx) //nolint:errcheck
	for _, d := range docs {
		if _, err := tx.Exec(ctx, `INSERT INTO standard_docs (kind, id, doc) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, d.Kind, d.ID, d.Doc); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
