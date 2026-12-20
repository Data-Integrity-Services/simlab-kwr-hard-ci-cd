CREATE   PROCEDURE config.usp_gold_log_failed
    @run_id VARCHAR(100), @reason VARCHAR(4000)
AS
BEGIN
    INSERT INTO log.gold_run (run_id, target_table, object_type, status, stg_rows, gold_rows, error, log_ts, load_mode)
    VALUES (@run_id, '*', 'run', 'Failed', NULL, NULL, LEFT(@reason, 1000), SYSUTCDATETIME(), NULL);
    DECLARE @msg NVARCHAR(1100) = CONCAT('Gold failed: ', LEFT(@reason, 1000));
    THROW 50003, @msg, 1;
END;

GO