CREATE   PROCEDURE config.usp_finish_all
    @run_id  VARCHAR(100),
    @results VARCHAR(8000)
AS
BEGIN
    INSERT INTO log.etl_log
    SELECT @run_id, d.portfolio_id, d.load_mode, d.from_date, d.to_date,
           r.status, NULL, r.error, SYSUTCDATETIME()
    FROM OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20), error VARCHAR(1000)) r
    JOIN config.v_portfolio_due d ON d.portfolio_id = r.portfolio_id;
END;

GO