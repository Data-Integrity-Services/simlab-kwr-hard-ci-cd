CREATE PROCEDURE config.usp_finish_all
    @run_id  VARCHAR(100),
    @results VARCHAR(8000)
AS
BEGIN
    -- one log row per portfolio
    INSERT INTO log.etl_log
    SELECT @run_id, d.portfolio_id, d.load_mode, d.from_date, d.to_date,
           r.status, NULL, NULL, SYSUTCDATETIME()
    FROM OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20)) r
    JOIN config.v_portfolio_due d ON d.portfolio_id = r.portfolio_id;

    -- next window only for portfolios that succeeded
    INSERT INTO config.load_window
    SELECT d.portfolio_id, DATEFROMPARTS(YEAR(d.to_date), MONTH(d.to_date), 1),
           @run_id, SYSUTCDATETIME()
    FROM OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20)) r
    JOIN config.v_portfolio_due d ON d.portfolio_id = r.portfolio_id
    WHERE r.status = 'Succeeded';

    -- history load done for those portfolios
    UPDATE config.portfolio SET history_flag = 0
    WHERE portfolio_id IN (
        SELECT portfolio_id
        FROM OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20))
        WHERE status = 'Succeeded');
END;

GO