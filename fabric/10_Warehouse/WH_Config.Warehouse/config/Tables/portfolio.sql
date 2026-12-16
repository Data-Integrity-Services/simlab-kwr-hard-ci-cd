CREATE TABLE [config].[portfolio] (
    [portfolio_id]   VARCHAR (10)  NULL,
    [portfolio_name] VARCHAR (100) NULL,
    [database_id]    INT           NULL,
    [secret_name]    VARCHAR (200) NULL,
    [history_start]  DATE          NULL,
    [history_flag]   BIT           NULL,
    [enabled]        BIT           NULL
);


GO