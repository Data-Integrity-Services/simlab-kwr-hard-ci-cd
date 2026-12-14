CREATE   PROCEDURE config.usp_silver_finish
    @run_id VARCHAR(100),
    @portfolios_json VARCHAR(8000),
    @backfill BIT = 0
AS
BEGIN
    INSERT INTO config.load_window (portfolio_id, next_start, run_id, saved_ts)
    SELECT j.portfolio_id,
           COALESCE(DATEADD(MONTH, 1, c.min_closed),
                    DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)),
           @run_id, SYSUTCDATETIME()
    FROM OPENJSON(@portfolios_json) WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20)) j
    LEFT JOIN (SELECT _portfolio, MIN(PropertyLastClosedPeriod) AS min_closed
               FROM LH_Silver.dbo.dim_property GROUP BY _portfolio) c
           ON c._portfolio = j.portfolio_id
    WHERE @backfill = 0 AND j.load_mode <> 'backfill';

    UPDATE config.portfolio SET history_flag = 0
    WHERE @backfill = 0 AND portfolio_id IN (
        SELECT portfolio_id FROM OPENJSON(@portfolios_json) WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20))
        WHERE load_mode = 'full');

    INSERT INTO log.etl_log (run_id, portfolio_id, load_mode, from_date, to_date, status, rows_loaded, error, log_ts)
    SELECT @run_id, j.portfolio_id,
           CASE WHEN @backfill = 1 THEN 'backfill' ELSE j.load_mode END,
           j.from_date, j.to_date, 'Silver succeeded', NULL, NULL, SYSUTCDATETIME()
    FROM OPENJSON(@portfolios_json) WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20), from_date DATE, to_date DATE) j;
END;

GO