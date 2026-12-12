CREATE PROCEDURE config.usp_finish
    @run_id       VARCHAR(100),
    @portfolio_id VARCHAR(10),
    @status       VARCHAR(20),
    @rows_loaded  BIGINT = NULL,
    @error        VARCHAR(4000) = NULL
AS
BEGIN
    INSERT INTO log.etl_log
    SELECT @run_id, portfolio_id, load_mode, from_date, to_date,
           @status, @rows_loaded, @error, SYSUTCDATETIME()
    FROM config.v_portfolio_due WHERE portfolio_id = @portfolio_id;

    IF @status = 'Succeeded'
    BEGIN
        INSERT INTO config.load_window
        SELECT portfolio_id, DATEFROMPARTS(YEAR(to_date), MONTH(to_date), 1),
               @run_id, SYSUTCDATETIME()
        FROM config.v_portfolio_due WHERE portfolio_id = @portfolio_id;

        UPDATE config.portfolio SET history_flag = 0 WHERE portfolio_id = @portfolio_id;
    END
END;

GO