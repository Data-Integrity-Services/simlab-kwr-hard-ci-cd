-- WH_Config: one log.gold_run row per Gold table and run, called by PL_Gold_Load.

CREATE   PROCEDURE config.usp_gold_log
    @run_id       VARCHAR(64),
    @target_table VARCHAR(128),
    @object_type  VARCHAR(10),
    @status       VARCHAR(20),
    @stg_rows     BIGINT = NULL,
    @gold_rows    BIGINT = NULL,
    @error        VARCHAR(MAX) = NULL
AS
BEGIN
    INSERT INTO log.gold_run (run_id, target_table, object_type, status, stg_rows, gold_rows, error, log_ts)
    VALUES (@run_id, @target_table, @object_type, @status, @stg_rows, @gold_rows, LEFT(@error, 4000), SYSUTCDATETIME());
END;

GO