CREATE PROCEDURE config.usp_finish_all
    @run_id VARCHAR(100), @results VARCHAR(8000), @due VARCHAR(MAX) = NULL
AS
BEGIN
    -- @due = Lookup_Due output (the portfolios and windows of THIS run, incl. backfill).
    -- Empty = old behaviour: all due portfolios from the view.
    -- Dates logged: the ones in @results (used by the run), else @due, else the view.
    WITH d AS (
        SELECT portfolio_id, load_mode, from_date, to_date
        FROM config.v_portfolio_due
        WHERE NULLIF(@due, '') IS NULL
        UNION ALL
        SELECT portfolio_id, load_mode,
               TRY_CAST(LEFT(from_date, 10) AS DATE), TRY_CAST(LEFT(to_date, 10) AS DATE)
        FROM OPENJSON(NULLIF(@due, ''))
             WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20), from_date VARCHAR(30), to_date VARCHAR(30))
    )
    INSERT INTO log.etl_log
    SELECT @run_id, d.portfolio_id, d.load_mode,
           COALESCE(TRY_CAST(LEFT(r.from_date, 10) AS DATE), d.from_date),
           COALESCE(TRY_CAST(LEFT(r.to_date, 10) AS DATE), d.to_date),
           COALESCE(r.status, 'Failed'), NULL,
           CASE WHEN r.portfolio_id IS NULL THEN 'No result from the Bronze loop' ELSE r.error END, SYSUTCDATETIME()
    FROM d
    LEFT JOIN OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20), error VARCHAR(1000),
              from_date VARCHAR(30), to_date VARCHAR(30)) r
           ON r.portfolio_id = d.portfolio_id;

    DECLARE @failed VARCHAR(200);
    WITH d AS (
        SELECT portfolio_id FROM config.v_portfolio_due WHERE NULLIF(@due, '') IS NULL
        UNION ALL
        SELECT portfolio_id FROM OPENJSON(NULLIF(@due, '')) WITH (portfolio_id VARCHAR(10))
    )
    SELECT @failed = STRING_AGG(d.portfolio_id, ', ')
    FROM d
    LEFT JOIN OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20)) r ON r.portfolio_id = d.portfolio_id
    WHERE COALESCE(r.status, 'Failed') <> 'Succeeded';

    IF @failed IS NOT NULL
    BEGIN
        DECLARE @msg NVARCHAR(400) = CONCAT('Bronze failed for ', @failed, '. See log.etl_log.');
        THROW 50001, @msg, 1;
    END
END;

GO