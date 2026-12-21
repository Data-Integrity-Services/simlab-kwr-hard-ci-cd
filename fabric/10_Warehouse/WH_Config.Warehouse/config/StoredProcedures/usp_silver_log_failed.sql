CREATE   PROCEDURE config.usp_silver_log_failed
    @run_id VARCHAR(100), @portfolios_json VARCHAR(8000), @reason VARCHAR(4000)
AS
BEGIN
    INSERT INTO log.etl_log (run_id, portfolio_id, load_mode, from_date, to_date, status, rows_loaded, error, log_ts)
    SELECT COALESCE(j.run_id, @run_id), j.portfolio_id, j.load_mode, j.from_date, j.to_date,
           'Silver failed', NULL, LEFT(@reason, 1000), SYSUTCDATETIME()
    FROM OPENJSON(@portfolios_json)
         WITH (portfolio_id VARCHAR(10), run_id VARCHAR(100), load_mode VARCHAR(20), from_date DATE, to_date DATE) j;
    DECLARE @msg NVARCHAR(1100) = CONCAT('Silver failed: ', LEFT(@reason, 1000));
    THROW 50002, @msg, 1;
END;

GO