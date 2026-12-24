CREATE   PROC [config].[usp_silver_log_failed]
    @run_id VARCHAR(100), @portfolios_json VARCHAR(MAX), @reason VARCHAR(4000)
AS
BEGIN
    -- nothing failed: no log row and no error (an empty Filter_Failed must not turn the run red)
    IF @portfolios_json IS NULL OR NOT EXISTS (SELECT 1 FROM OPENJSON(@portfolios_json)) RETURN;

    INSERT INTO log.etl_log (run_id, portfolio_id, load_mode, from_date, to_date, status, rows_loaded, error, log_ts)
    SELECT COALESCE(j.run_id, @run_id), j.portfolio_id, j.load_mode, j.from_date, j.to_date,
           'Silver failed', NULL, LEFT(@reason, 1000), SYSUTCDATETIME()
    FROM OPENJSON(@portfolios_json)
         WITH (portfolio_id VARCHAR(10), run_id VARCHAR(100), load_mode VARCHAR(20), from_date DATE, to_date DATE) j;
    DECLARE @msg NVARCHAR(1100) = CONCAT('Silver failed: ', LEFT(@reason, 1000));
    THROW 50002, @msg, 1;
END;

GO