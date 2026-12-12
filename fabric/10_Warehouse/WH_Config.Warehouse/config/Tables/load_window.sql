CREATE TABLE [config].[load_window] (
    [portfolio_id] VARCHAR (10)  NULL,
    [next_start]   DATE          NULL,
    [run_id]       VARCHAR (100) NULL,
    [saved_ts]     DATETIME2 (6) NULL
);


GO