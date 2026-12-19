CREATE TABLE [config].[incident] (
    [incident_id]  VARCHAR (20)  NOT NULL,
    [portfolio_id] VARCHAR (10)  NOT NULL,
    [opened_date]  DATE          NOT NULL,
    [title]        VARCHAR (200) NOT NULL,
    [status]       VARCHAR (10)  NOT NULL,
    [closed_date]  DATE          NULL
);


GO