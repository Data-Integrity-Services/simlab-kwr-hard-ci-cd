CREATE   PROCEDURE log.usp_maintenance_log
    @run_id  VARCHAR(100),
    @results VARCHAR(MAX)      -- JSON array, one object per table (PL_Maintenance variable "results")
AS
BEGIN
    INSERT INTO log.maintenance_log
        (run_id, lakehouse_name, table_name, status, error_message, logged_at,
         rows_deleted, files_before, files_after, duration_sec)
    SELECT @run_id, lakehouse_name, table_name, status, error_message, SYSUTCDATETIME(),
           rows_deleted, files_before, files_after, duration_sec
    FROM OPENJSON(@results) WITH (
        lakehouse_name VARCHAR(100)  '$.lakehouse_name',
        table_name     VARCHAR(200)  '$.table_name',
        status         VARCHAR(20)   '$.status',
        error_message  VARCHAR(4000) '$.error[0]',   -- a one-element array: that is how the pipeline escapes the text
        rows_deleted   BIGINT        '$.rows_deleted',
        files_before   INT           '$.files_before',
        files_after    INT           '$.files_after',
        duration_sec   INT           '$.duration_sec');
END;

GO