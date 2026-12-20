CREATE TABLE [config].[property_manager] (
    [kw_property_code] VARCHAR (50) NOT NULL,
    [portfolio_id]     VARCHAR (10) NOT NULL,
    [property_id]      BIGINT       NOT NULL,
    [valid_from_month] DATE         NOT NULL,
    [valid_to_month]   DATE         NULL
);


GO