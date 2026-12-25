CREATE   PROC [config].[usp_silver_finish]
    @run_id VARCHAR(100), @portfolios VARCHAR(MAX), @results VARCHAR(MAX), @backfill BIT = 0
AS
BEGIN
    BEGIN TRY
        BEGIN TRANSACTION;

        WITH res AS (   -- rows and warnings per portfolio AND Bronze run
            SELECT r2.portfolio_id, r2.run_id, SUM(r2.rows_written) AS rows_written,
                   STRING_AGG(CASE WHEN r2.warning IS NOT NULL THEN CONCAT(r.entity, ': ', r2.warning) END, '; ') AS warnings
            FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
            CROSS APPLY OPENJSON(r.portfolios)
                 WITH (portfolio_id VARCHAR(10), run_id VARCHAR(100), rows_written BIGINT, warning VARCHAR(1000)) r2
            GROUP BY r2.portfolio_id, r2.run_id
        )
        INSERT INTO log.etl_log (run_id, portfolio_id, load_mode, from_date, to_date, status, rows_loaded, error, log_ts)
        SELECT p.run_id, p.portfolio_id, CASE WHEN @backfill = 1 THEN 'backfill' ELSE p.load_mode END,
               p.from_date, p.to_date, 'Silver succeeded', r.rows_written, r.warnings, SYSUTCDATETIME()
        FROM OPENJSON(@portfolios)
             WITH (portfolio_id VARCHAR(10), run_id VARCHAR(100), load_mode VARCHAR(20), from_date DATE, to_date DATE) p
        LEFT JOIN res r ON r.portfolio_id = p.portfolio_id AND r.run_id = p.run_id;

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

        -- DR-11 / BR-21: a rejected kw_is tree opens a TREE incident (read by the alert and R-8, like DQ incidents);
        -- a trusted tree (loaded with rows) closes it. An empty answer changes nothing.
        DECLARE @today DATE = CAST(SYSUTCDATETIME() AS DATE);

        WITH tree AS (
            SELECT r2.portfolio_id,
                   MAX(CASE WHEN r2.status = 'Rejected' THEN 1 ELSE 0 END) AS rejected,
                   MAX(CASE WHEN r2.status = 'Succeeded' AND r2.rows_written > 0 THEN 1 ELSE 0 END) AS trusted,
                   MAX(CASE WHEN r2.status = 'Rejected' THEN r2.warning END) AS warning
            FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
            CROSS APPLY OPENJSON(r.portfolios)
                 WITH (portfolio_id VARCHAR(10), status VARCHAR(20), rows_written BIGINT, warning VARCHAR(1000)) r2
            WHERE r.entity = 'Dim_AccountTree'
            GROUP BY r2.portfolio_id)
        INSERT INTO config.incident (incident_id, portfolio_id, opened_date, title, status, closed_date)
        SELECT CONCAT('TREE-', t.portfolio_id, '-', FORMAT(@today, 'yyyyMMdd')), t.portfolio_id, @today,
               LEFT(CONCAT('Account tree rejected (BR-21): ', t.warning), 200), 'Open', NULL
        FROM tree t
        WHERE t.rejected = 1
          AND NOT EXISTS (SELECT 1 FROM config.incident i
                          WHERE i.portfolio_id = t.portfolio_id AND i.incident_id LIKE 'TREE-%' AND i.status = 'Open');

        WITH tree AS (
            SELECT r2.portfolio_id,
                   MAX(CASE WHEN r2.status = 'Rejected' THEN 1 ELSE 0 END) AS rejected,
                   MAX(CASE WHEN r2.status = 'Succeeded' AND r2.rows_written > 0 THEN 1 ELSE 0 END) AS trusted
            FROM OPENJSON(@results) WITH (entity VARCHAR(100), portfolios NVARCHAR(MAX) AS JSON) r
            CROSS APPLY OPENJSON(r.portfolios)
                 WITH (portfolio_id VARCHAR(10), status VARCHAR(20), rows_written BIGINT) r2
            WHERE r.entity = 'Dim_AccountTree'
            GROUP BY r2.portfolio_id)
        UPDATE config.incident SET status = 'Closed', closed_date = @today
        WHERE incident_id LIKE 'TREE-%' AND status = 'Open'
          AND portfolio_id IN (SELECT portfolio_id FROM tree WHERE trusted = 1 AND rejected = 0);

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END;

GO