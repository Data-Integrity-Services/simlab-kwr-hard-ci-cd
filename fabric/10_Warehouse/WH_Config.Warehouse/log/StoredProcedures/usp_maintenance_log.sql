CREATE PROCEDURE log.usp_maintenance_log
    @run_id VARCHAR(100),
    @lakehouse_name VARCHAR(100),
    @table_name VARCHAR(200),
    @status VARCHAR(20),
    @error_message VARCHAR(4000) = NULL
AS
BEGIN
    INSERT INTO log.maintenance_log
    VALUES (@run_id, @lakehouse_name, @table_name, @status, @error_message, SYSUTCDATETIME());
END;

GO