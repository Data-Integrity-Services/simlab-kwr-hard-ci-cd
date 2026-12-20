CREATE TABLE [log].[portfolio_dq_issue] (
    [portfolio_id] VARCHAR (10)   NOT NULL,
    [layer]        VARCHAR (10)   NOT NULL,
    [rule_id]      VARCHAR (10)   NOT NULL,
    [check_name]   VARCHAR (100)  NOT NULL,
    [entity]       VARCHAR (200)  NOT NULL,
    [severity]     VARCHAR (10)   NOT NULL,
    [status]       VARCHAR (10)   NOT NULL,
    [trust_effect] VARCHAR (10)   NOT NULL,
    [failed_rows]  BIGINT         NULL,
    [checked_rows] BIGINT         NULL,
    [message]      VARCHAR (4000) NULL,
    [checked_at]   DATETIME2 (6)  NOT NULL,
    [snapshot_utc] DATETIME2 (6)  NOT NULL
);


GO