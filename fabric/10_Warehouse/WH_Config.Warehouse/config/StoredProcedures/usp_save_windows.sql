CREATE   PROCEDURE config.usp_save_windows
    @run_id VARCHAR(100),
    @finish VARCHAR(8000)
AS
BEGIN
    -- next start = Silver's next_from_date (month after the earliest closed period)
    -- if it's missing, fall back to the 1st of this month
    INSERT INTO config.load_window
    SELECT f.portfolio_id,
           COALESCE(TRY_CAST(f.next_from_date AS DATE),
                    DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)),
           @run_id, SYSUTCDATETIME()
    FROM OPENJSON(@finish, '$.portfolios')
         WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20), next_from_date VARCHAR(30)) f
    WHERE f.load_mode <> 'backfill';          -- a backfill never moves the window

    UPDATE config.portfolio SET history_flag = 0
    WHERE portfolio_id IN (
        SELECT portfolio_id FROM OPENJSON(@finish, '$.portfolios')
             WITH (portfolio_id VARCHAR(10), load_mode VARCHAR(20))
        WHERE load_mode = 'full');
END;

GO