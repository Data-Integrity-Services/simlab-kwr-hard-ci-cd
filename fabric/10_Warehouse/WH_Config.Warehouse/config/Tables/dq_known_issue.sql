CREATE TABLE [config].[dq_known_issue] (
    [known_issue_id]           VARCHAR (64)  NOT NULL,
    [rule_id]                  VARCHAR (10)  NOT NULL,
    [portfolio_id]             VARCHAR (10)  NOT NULL,
    [max_expected_failed_rows] BIGINT        NULL,
    [action]                   VARCHAR (16)  NOT NULL,
    [reason]                   VARCHAR (500) NOT NULL,
    [is_active]                BIT           NOT NULL,
    [created_utc]              DATETIME2 (6) NOT NULL
);


GO