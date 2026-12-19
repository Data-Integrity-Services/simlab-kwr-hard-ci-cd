CREATE TABLE [config].[maintenance_table] (
    [lakehouse_name] VARCHAR (100) NOT NULL,
    [table_name]     VARCHAR (200) NOT NULL,
    [do_optimize]    BIT           NOT NULL,
    [do_vacuum]      BIT           NOT NULL,
    [retain_hours]   INT           NOT NULL,
    [enabled]        BIT           NOT NULL
);


GO