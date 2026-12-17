CREATE TABLE [log].[gold_refresh] (
    [last_refresh_utc] DATETIME2 (6)  NOT NULL,
    [run_id]           VARCHAR (64)   NOT NULL,
    [portfolios]       VARCHAR (200)  NULL,
    [from_month]       VARCHAR (10)   NULL,
    [to_month]         VARCHAR (10)   NULL,
    [windows]          VARCHAR (4000) NULL
);


GO