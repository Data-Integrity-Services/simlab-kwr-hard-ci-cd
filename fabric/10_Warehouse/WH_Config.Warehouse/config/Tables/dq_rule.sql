CREATE TABLE [config].[dq_rule] (
    [rule_id]        VARCHAR (10)   NOT NULL,
    [check_name]     VARCHAR (100)  NOT NULL,
    [layer]          VARCHAR (10)   NOT NULL,
    [entity]         VARCHAR (200)  NOT NULL,
    [severity]       VARCHAR (10)   NOT NULL,
    [max_failed_pct] DECIMAL (5, 2) NOT NULL,
    [rule_sql]       VARCHAR (MAX)  NOT NULL,
    [is_active]      BIT            NOT NULL,
    [description]    VARCHAR (500)  NULL
);


GO