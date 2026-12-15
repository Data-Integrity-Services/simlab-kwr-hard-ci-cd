CREATE   PROCEDURE config.usp_silver_finish
    @run_id     VARCHAR(100),
    @portfolios VARCHAR(MAX),
    @results    VARCHAR(MAX),
    @backfill   BIT = 0
AS
BEGIN
    -- per portfolio: rows written, warnings, next start from the Dim_Property result (same CTE in both inserts)
    WITH res AS (
        SELECT r2.portfolio_id,
               SUM(r2.rows_written) AS rows_written,
               STRING_AGG(CASE WHEN r2.warning IS NOT NULL THEN CONCAT(r.entity, ': ', r2.warning) END, '; ') AS warnings,
               MAX(CASE WHEN r.entity = 'Dim_Property' THEN TRY_CAST(r2.next_from_date AS DATE) END) AS next_from_date
        FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
        CROSS APPLY OPENJSON(r.portfolios)
             WITH (portfolio_id VARCHAR(10), rows_written BIGINT, warning VARCHAR(1000), next_from_date VARCHAR(30)) r2
        GROUP BY r2.portfolio_id
    )
    INSERT INTO log.etl_log (run_id, portfolio_id, load_mode, from_date, to_date, status, rows_loaded, error, log_ts)
    SELECT @run_id, p.portfolio_id, CASE WHEN @backfill = 1 THEN 'backfill' ELSE p.load_mode END,
           p.from_date, p.to_date, 'Silver succeeded', r.rows_written, r.warnings, SYSUTCDATETIME()
    FROM OPENJSON(@portfolios) WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20), from_date DATE, to_date DATE) p
    LEFT JOIN res r ON r.portfolio_id = p.portfolio_id;

    IF @backfill = 1 RETURN;                                       -- a backfill never moves the window

    -- next start = month after the earliest closed period (BR-11); if missing, keep the previous start
    WITH res AS (
        SELECT r2.portfolio_id,
               SUM(r2.rows_written) AS rows_written,
               STRING_AGG(CASE WHEN r2.warning IS NOT NULL THEN CONCAT(r.entity, ': ', r2.warning) END, '; ') AS warnings,
               MAX(CASE WHEN r.entity = 'Dim_Property' THEN TRY_CAST(r2.next_from_date AS DATE) END) AS next_from_date
        FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
        CROSS APPLY OPENJSON(r.portfolios)
             WITH (portfolio_id VARCHAR(10), rows_written BIGINT, warning VARCHAR(1000), next_from_date VARCHAR(30)) r2
        GROUP BY r2.portfolio_id
    )
    INSERT INTO config.load_window (portfolio_id, next_start, run_id, saved_ts)
    SELECT p.portfolio_id, COALESCE(r.next_from_date, w.next_start), @run_id, SYSUTCDATETIME()
    FROM OPENJSON(@portfolios) WITH (portfolio_id VARCHAR(10)) p
    LEFT JOIN res r ON r.portfolio_id = p.portfolio_id
    LEFT JOIN (SELECT portfolio_id, next_start,
                      ROW_NUMBER() OVER (PARTITION BY portfolio_id ORDER BY saved_ts DESC) AS rn
               FROM config.load_window) w ON w.portfolio_id = p.portfolio_id AND w.rn = 1
    WHERE COALESCE(r.next_from_date, w.next_start) IS NOT NULL;

    UPDATE config.portfolio SET history_flag = 0
    WHERE portfolio_id IN (SELECT portfolio_id FROM OPENJSON(@portfolios) WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20))
                           WHERE load_mode = 'full');
END;

GO