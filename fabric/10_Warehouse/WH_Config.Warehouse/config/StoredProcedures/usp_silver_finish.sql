-- Same as the live body except: one transaction (log row, window and flag together or not at all), and rows_loaded
-- joined on portfolio_id only (the notebook's per-portfolio result has no run_id, so the old join was always NULL).
CREATE   PROCEDURE config.usp_silver_finish
    @run_id VARCHAR(100), @portfolios VARCHAR(MAX), @results VARCHAR(MAX), @backfill BIT = 0
AS
BEGIN
    BEGIN TRY
        BEGIN TRANSACTION;

        WITH res AS (
            SELECT r2.portfolio_id, SUM(r2.rows_written) AS rows_written,
                   STRING_AGG(CASE WHEN r2.warning IS NOT NULL THEN CONCAT(r.entity, ': ', r2.warning) END, '; ') AS warnings
            FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
            CROSS APPLY OPENJSON(r.portfolios)
                 WITH (portfolio_id VARCHAR(10), rows_written BIGINT, warning VARCHAR(1000)) r2
            GROUP BY r2.portfolio_id
        )
        INSERT INTO log.etl_log (run_id, portfolio_id, load_mode, from_date, to_date, status, rows_loaded, error, log_ts)
        SELECT p.run_id, p.portfolio_id, CASE WHEN @backfill = 1 THEN 'backfill' ELSE p.load_mode END,
               p.from_date, p.to_date, 'Silver succeeded', r.rows_written, r.warnings, SYSUTCDATETIME()
        FROM OPENJSON(@portfolios)
             WITH (portfolio_id VARCHAR(10), run_id VARCHAR(100), load_mode VARCHAR(20), from_date DATE, to_date DATE) p
        LEFT JOIN res r ON r.portfolio_id = p.portfolio_id;

        IF @backfill = 0
        BEGIN
            WITH nxt AS (
                SELECT r2.portfolio_id, MAX(TRY_CAST(r2.next_from_date AS DATE)) AS next_from_date
                FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
                CROSS APPLY OPENJSON(r.portfolios) WITH (portfolio_id VARCHAR(10), next_from_date VARCHAR(30)) r2
                WHERE r.entity = 'Dim_Property'
                GROUP BY r2.portfolio_id
            ),
            pf AS (
                SELECT portfolio_id, MAX(CASE WHEN load_mode = 'backfill' THEN 1 ELSE 0 END) AS has_backfill
                FROM OPENJSON(@portfolios) WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20))
                GROUP BY portfolio_id
            )
            INSERT INTO config.load_window (portfolio_id, next_start, run_id, saved_ts)
            SELECT pf.portfolio_id, COALESCE(n.next_from_date, w.next_start, cp.history_start), @run_id, SYSUTCDATETIME()
            FROM pf
            JOIN config.portfolio cp ON cp.portfolio_id = pf.portfolio_id
            LEFT JOIN nxt n ON n.portfolio_id = pf.portfolio_id
            LEFT JOIN (SELECT portfolio_id, next_start,
                              ROW_NUMBER() OVER (PARTITION BY portfolio_id ORDER BY saved_ts DESC) AS rn
                       FROM config.load_window) w ON w.portfolio_id = pf.portfolio_id AND w.rn = 1
            WHERE pf.has_backfill = 0
              AND COALESCE(n.next_from_date, w.next_start, cp.history_start) IS NOT NULL;

            UPDATE config.portfolio SET history_flag = 0
            WHERE portfolio_id IN (SELECT portfolio_id FROM OPENJSON(@portfolios)
                                   WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20)) WHERE load_mode = 'full');
        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;

GO