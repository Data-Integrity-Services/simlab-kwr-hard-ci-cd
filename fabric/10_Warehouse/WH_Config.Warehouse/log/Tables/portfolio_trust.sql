CREATE TABLE [log].[portfolio_trust] (
    [portfolio_id]         VARCHAR (10)  NOT NULL,
    [portfolio_name]       VARCHAR (100) NULL,
    [last_successful_load] DATETIME2 (6) NULL,
    [last_load_status]     VARCHAR (20)  NULL,
    [last_load_at]         DATETIME2 (6) NULL,
    [gold_refreshed_at]    DATETIME2 (6) NULL,
    [silver_dq_status]     VARCHAR (10)  NULL,
    [gold_dq_status]       VARCHAR (10)  NULL,
    [dq_checked_at]        DATETIME2 (6) NULL,
    [snapshot_utc]         DATETIME2 (6) NOT NULL
);


GO