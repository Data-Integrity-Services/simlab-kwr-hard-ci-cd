-- DEV WH_Config: error handling by procedures (spec ERROR-HANDLING-20261220.md section 3). Each procedure logs, then
-- raises, so the calling pipeline activity goes red. Backups of the live bodies: backup/*.before-EH-20261220.sql.
-- Run: python sql.py WH_Config_error_handling.sql (DEV only, on the PM's yes).

-- Architect 20 Dec 10:56: a due portfolio with no result (the loop's own append failed) is logged 'Failed' too.
-- @failed comes from this call's inputs, not the log, so a rerun under the same run_id isn't failed by old rows.
CREATE   PROCEDURE config.usp_finish_all
    @run_id VARCHAR(100), @results VARCHAR(8000)
AS
BEGIN
    INSERT INTO log.etl_log
    SELECT @run_id, d.portfolio_id, d.load_mode, d.from_date, d.to_date,
           COALESCE(r.status, 'Failed'), NULL,
           CASE WHEN r.portfolio_id IS NULL THEN 'No result from the Bronze loop' ELSE r.error END, SYSUTCDATETIME()
    FROM config.v_portfolio_due d
    LEFT JOIN OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20), error VARCHAR(1000)) r
           ON r.portfolio_id = d.portfolio_id;

    DECLARE @failed VARCHAR(200) = (SELECT STRING_AGG(d.portfolio_id, ', ')
        FROM config.v_portfolio_due d
        LEFT JOIN OPENJSON(@results) WITH (portfolio_id VARCHAR(10), status VARCHAR(20)) r ON r.portfolio_id = d.portfolio_id
        WHERE COALESCE(r.status, 'Failed') <> 'Succeeded');
    IF @failed IS NOT NULL
    BEGIN
        DECLARE @msg NVARCHAR(400) = CONCAT('Bronze failed for ', @failed, '. See log.etl_log.');
        THROW 50001, @msg, 1;
    END
END;

GO