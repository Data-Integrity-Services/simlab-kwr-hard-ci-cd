CREATE   PROCEDURE log.usp_maintenance_log
    @run_id VARCHAR(100),
    @lakehouse_name VARCHAR(100),
    @table_name VARCHAR(200),
    @status VARCHAR(20),
    @error_message VARCHAR(4000) = NULL,
    @rows_deleted BIGINT = NULL,
    @files_before INT = NULL,
    @files_after INT = NULL,
    @duration_sec INT = NULL
AS
BEGIN
    INSERT INTO log.maintenance_log
        (run_id, lakehouse_name, table_name, status, error_message, logged_at,
         rows_deleted, files_before, files_after, duration_sec)
    VALUES
        (@run_id, @lakehouse_name, @table_name, @status, @error_message, SYSUTCDATETIME(),
         @rows_deleted, @files_before, @files_after, @duration_sec);
END;

GO