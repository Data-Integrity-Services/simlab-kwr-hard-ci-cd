CREATE TABLE [log].[dq_result] (
    [run_id]       VARCHAR (64)   NOT NULL,
    [rule_id]      VARCHAR (10)   NOT NULL,
    [check_name]   VARCHAR (100)  NOT NULL,
    [layer]        VARCHAR (10)   NOT NULL,
    [entity]       VARCHAR (200)  NOT NULL,
    [severity]     VARCHAR (10)   NOT NULL,
    [portfolio]    VARCHAR (10)   NULL,
    [status]       VARCHAR (10)   NOT NULL,
    [failed_rows]  BIGINT         NULL,
    [checked_rows] BIGINT         NULL,
    [message]      VARCHAR (4000) NULL,
    [log_ts]       DATETIME2 (6)  NOT NULL
);


GO