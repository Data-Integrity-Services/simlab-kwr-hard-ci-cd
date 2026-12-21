CREATE TABLE [config].[user_portfolio_access] (
    [user_principal_name] VARCHAR (255) NOT NULL,
    [role_name]           VARCHAR (50)  NOT NULL,
    [portfolio_id]        VARCHAR (10)  NOT NULL,
    [is_active]           BIT           NOT NULL,
    [granted_utc]         DATETIME2 (6) NOT NULL,
    [notes]               VARCHAR (500) NULL
);


GO