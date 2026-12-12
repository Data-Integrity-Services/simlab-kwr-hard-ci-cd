-- WH_Config: keeps one log.gold_refresh row, the last fully successful Gold load. Called by PL_Gold_Load.

CREATE   PROCEDURE config.usp_gold_finish
    @run_id     VARCHAR(64),
    @portfolios VARCHAR(200) = NULL,
    @from_month VARCHAR(10) = NULL,
    @to_month   VARCHAR(10) = NULL
AS
BEGIN
    DELETE FROM log.gold_refresh;

    INSERT INTO log.gold_refresh (last_refresh_utc, run_id, portfolios, from_month, to_month)
    VALUES (SYSUTCDATETIME(), @run_id, NULLIF(@portfolios, ''), NULLIF(@from_month, ''), NULLIF(@to_month, ''));
END;

GO