CREATE TABLE [config].[property_exclusion] (
    [portfolio_id]  VARCHAR (10)  NOT NULL,
    [property_id]   BIGINT        NULL,
    [property_code] VARCHAR (50)  NULL,
    [from_month]    DATE          NULL,
    [reason]        VARCHAR (400) NULL
);


GO