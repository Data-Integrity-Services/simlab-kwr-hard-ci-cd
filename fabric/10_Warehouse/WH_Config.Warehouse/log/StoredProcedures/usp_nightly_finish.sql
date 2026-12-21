-- Architect 20 Dec 10:25: checks what is missing, not what failed, so a Bronze child that dies before
-- SP_Finish_all (nothing logged) still turns the nightly red. Every enabled portfolio is due every night.
CREATE   PROCEDURE log.usp_nightly_finish
    @run_id VARCHAR(100)
AS
BEGIN
    -- Good only when every enabled portfolio reached Silver in this run and Gold was published for it.
    DECLARE @msg NVARCHAR(1000) = (
        SELECT STRING_AGG(CONCAT(p.portfolio_id, ' ', COALESCE(f.status, 'not loaded')), '; ')
        FROM config.portfolio p
        LEFT JOIN (SELECT portfolio_id, MAX(status) AS status FROM log.etl_log
                   WHERE run_id = @run_id AND status IN ('Failed', 'Silver failed') GROUP BY portfolio_id) f
               ON f.portfolio_id = p.portfolio_id
        WHERE p.enabled = 1
          AND NOT EXISTS (SELECT 1 FROM log.etl_log s
                          WHERE s.run_id = @run_id AND s.portfolio_id = p.portfolio_id AND s.status = 'Silver succeeded'));
    IF NOT EXISTS (SELECT 1 FROM log.gold_refresh WHERE run_id = @run_id)
        SET @msg = CONCAT(@msg + '; ', 'Gold not published for this run');
    IF @msg IS NOT NULL THROW 50004, @msg, 1;
END;

GO