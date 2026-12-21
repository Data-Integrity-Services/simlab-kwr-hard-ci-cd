CREATE TABLE [log].[maintenance_log] (
    [run_id]         VARCHAR (100)  NOT NULL,
    [lakehouse_name] VARCHAR (100)  NOT NULL,
    [table_name]     VARCHAR (200)  NOT NULL,
    [status]         VARCHAR (20)   NOT NULL,
    [error_message]  VARCHAR (4000) NULL,
    [logged_at]      DATETIME2 (6)  NOT NULL,
    [rows_deleted]   BIGINT         NULL,
    [files_before]   INT            NULL,
    [files_after]    INT            NULL,
    [duration_sec]   INT            NULL
);


GO