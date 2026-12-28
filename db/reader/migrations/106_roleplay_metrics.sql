-- Short-lived first-party roleplay measurements. No transcript, IP, account ID,
-- campaign ID or client-supplied analytics identity. Guest claims delete runs,
-- so completed observations must outlive the reservation.
CREATE TABLE reader_roleplay_metrics (
    run_id uuid PRIMARY KEY,
    platform text NOT NULL CHECK (platform IN ('web','ios')),
    audience bytea NOT NULL,
    turn_key bytea NOT NULL,
    work text NOT NULL,
    episode integer NOT NULL CHECK (episode > 0),
    person text NOT NULL,
    opening boolean NOT NULL,
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz,
    outcome text CHECK (outcome IN ('completed','failed','expired')),
    CHECK ((outcome IS NULL) = (finished_at IS NULL))
);
CREATE INDEX roleplay_metrics_by_start ON reader_roleplay_metrics(started_at);
CREATE INDEX roleplay_metrics_by_audience ON reader_roleplay_metrics(audience);

-- Observe the same transaction that settles a reservation. A late model reply,
-- replay or rollback must never count as another completion.
CREATE FUNCTION settle_roleplay_metric() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- Guest claim/expiry cascades can remove a running reservation before
    -- the worker finishes. As with expiry, its provider result is unknown.
    UPDATE reader_roleplay_metrics
       SET outcome=CASE WHEN TG_OP='DELETE' THEN 'expired' ELSE NEW.status END,
           finished_at=clock_timestamp()
     WHERE run_id=OLD.run_id AND outcome IS NULL;
    RETURN NULL;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'roleplay metrics unavailable (%)', SQLSTATE;
    RETURN NULL;
END
$$;
CREATE TRIGGER settle_roleplay_metric AFTER UPDATE OF status ON reader_roleplay_runs
    FOR EACH ROW WHEN (OLD.status='running' AND NEW.status<>'running')
    EXECUTE FUNCTION settle_roleplay_metric();
CREATE TRIGGER interrupt_roleplay_metric AFTER DELETE ON reader_roleplay_runs
    FOR EACH ROW WHEN (OLD.status='running')
    EXECUTE FUNCTION settle_roleplay_metric();

CREATE FUNCTION erase_roleplay_metrics() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM reader_roleplay_metrics m USING reader_guest_salt s
    WHERE m.audience IN (
        sha256(convert_to(s.salt::text||'/audience/web/'||NEW.id::text,'UTF8')),
        sha256(convert_to(s.salt::text||'/audience/ios/'||NEW.id::text,'UTF8'))
    );
    RETURN NULL;
END
$$;
CREATE TRIGGER erase_roleplay_metrics AFTER UPDATE OF deleted_at ON reader_identities
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION erase_roleplay_metrics();

REVOKE ALL ON FUNCTION settle_roleplay_metric(), erase_roleplay_metrics() FROM PUBLIC;
DO $$
BEGIN
    EXECUTE format('ALTER FUNCTION settle_roleplay_metric() SET search_path TO %I, pg_temp', current_schema());
    EXECUTE format('ALTER FUNCTION erase_roleplay_metrics() SET search_path TO %I, pg_temp', current_schema());
    IF EXISTS (SELECT FROM pg_roles WHERE rolname='reader_app') THEN
        GRANT SELECT,INSERT,DELETE,UPDATE(audience,finished_at,outcome) ON reader_roleplay_metrics TO reader_app;
    END IF;
END
$$;
