CREATE TABLE [log].[gold_run] (
    [run_id]       VARCHAR (64)   NOT NULL,
    [target_table] VARCHAR (128)  NOT NULL,
    [object_type]  VARCHAR (10)   NOT NULL,
    [status]       VARCHAR (20)   NOT NULL,
    [stg_rows]     BIGINT         NULL,
    [gold_rows]    BIGINT         NULL,
    [error]        VARCHAR (4000) NULL,
    [log_ts]       DATETIME2 (6)  NOT NULL,
    [load_mode]    VARCHAR (20)   NULL
);


GO