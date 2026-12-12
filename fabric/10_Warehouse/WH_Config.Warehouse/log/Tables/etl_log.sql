CREATE TABLE [log].[etl_log] (
    [run_id]       VARCHAR (100)  NULL,
    [portfolio_id] VARCHAR (10)   NULL,
    [load_mode]    VARCHAR (20)   NULL,
    [from_date]    DATE           NULL,
    [to_date]      DATE           NULL,
    [status]       VARCHAR (20)   NULL,
    [rows_loaded]  BIGINT         NULL,
    [error]        VARCHAR (4000) NULL,
    [log_ts]       DATETIME2 (6)  NULL
);


GO