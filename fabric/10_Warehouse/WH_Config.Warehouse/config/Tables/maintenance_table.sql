CREATE TABLE [config].[maintenance_table] (
    [lakehouse_name] VARCHAR (100) NOT NULL,
    [table_name]     VARCHAR (200) NOT NULL,
    [do_optimize]    BIT           NOT NULL,
    [do_vacuum]      BIT           NOT NULL,
    [retain_hours]   INT           NOT NULL,
    [enabled]        BIT           NOT NULL,
    [retention_days] INT           NULL,
    [date_column]    VARCHAR (100) NULL,
    [zorder_by]      VARCHAR (200) NULL
);


GO