-- DEV WH_Config, proposal 21 Dec (not deployed; rule by the Architect). log.usp_nightly_finish checks the portfolios this run
-- logged: usp_finish_all (@due, live 21 Dec 09:45) logs every portfolio of the run, 'Failed' when it has no result, before it
-- can throw. A run that logged nothing (Bronze died before SP_Finish_all) is checked against every enabled portfolio: red.
-- Covers backfills and a one-portfolio run without dates. Live body before: backup/usp_nightly_finish.before-backfill-20261221.sql.
CREATE   PROCEDURE log.usp_nightly_finish
    @run_id VARCHAR(100)
AS
BEGIN
    DECLARE @scoped BIT = IIF(EXISTS (SELECT 1 FROM log.etl_log WHERE run_id = @run_id), 1, 0);
    -- Good only when every portfolio of this run reached Silver and Gold was published for it.
    DECLARE @msg NVARCHAR(1000) = (
        SELECT STRING_AGG(CONCAT(p.portfolio_id, ' ', COALESCE(f.status, 'not loaded')), '; ')
        FROM config.portfolio p
        LEFT JOIN (SELECT portfolio_id, MAX(status) AS status FROM log.etl_log
                   WHERE run_id = @run_id AND status IN ('Failed', 'Silver failed') GROUP BY portfolio_id) f
               ON f.portfolio_id = p.portfolio_id
        WHERE p.enabled = 1
          AND (@scoped = 0 OR p.portfolio_id IN (SELECT portfolio_id FROM log.etl_log WHERE run_id = @run_id))
          AND NOT EXISTS (SELECT 1 FROM log.etl_log s
                          WHERE s.run_id = @run_id AND s.portfolio_id = p.portfolio_id AND s.status = 'Silver succeeded'));
    IF NOT EXISTS (SELECT 1 FROM log.gold_refresh WHERE run_id = @run_id)
        SET @msg = CONCAT(@msg + '; ', 'Gold not published for this run');
    IF @msg IS NOT NULL THROW 50004, @msg, 1;
END;

GO