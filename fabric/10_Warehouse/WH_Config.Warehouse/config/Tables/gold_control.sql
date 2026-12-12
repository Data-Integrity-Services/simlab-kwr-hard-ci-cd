CREATE TABLE [config].[gold_control] (
    [target_table]  VARCHAR (128)  NOT NULL,
    [object_type]   VARCHAR (10)   NOT NULL,
    [build_level]   INT            NOT NULL,
    [business_key]  VARCHAR (256)  NOT NULL,
    [source_tables] VARCHAR (512)  NOT NULL,
    [grain]         VARCHAR (256)  NOT NULL,
    [builder_sql]   VARCHAR (8000) NOT NULL,
    [load_enabled]  BIT            NOT NULL
);


GO