-- WH_Config: after a data-quality run, keeps one open incident per portfolio while an error rule of that run fails,
-- and closes it when no error rule fails any more (R-8 open incidents, IMP-40). Called by PL_DQ_Weekly.
-- A run without results (the check itself crashed) changes nothing.

CREATE   PROCEDURE config.usp_incident_from_dq
    @run_id VARCHAR(64)
AS
BEGIN
    IF NOT EXISTS (SELECT 1 FROM log.dq_result WHERE run_id = @run_id)
        RETURN;

    DECLARE @today DATE = CAST(SYSUTCDATETIME() AS DATE);

    SELECT p.portfolio_id,
           CAST(CONCAT('Error rules failed: ', STRING_AGG(r.rule_id, ', ')) AS VARCHAR(200)) AS title
    INTO #failed
    FROM log.dq_result AS r
    JOIN config.portfolio AS p
      ON p.enabled = 1
     AND (r.portfolio = p.portfolio_id OR r.portfolio IS NULL OR r.portfolio = 'ALL')
    WHERE r.run_id = @run_id AND r.severity = 'error' AND r.status IN ('Failed', 'Error')
    GROUP BY p.portfolio_id;

    UPDATE i SET title = f.title
    FROM config.incident AS i
    JOIN #failed AS f ON f.portfolio_id = i.portfolio_id
    WHERE i.incident_id LIKE 'DQ-%' AND i.status = 'Open';

    INSERT INTO config.incident (incident_id, portfolio_id, opened_date, title, status, closed_date)
    SELECT CONCAT('DQ-', f.portfolio_id, '-', FORMAT(@today, 'yyyyMMdd')), f.portfolio_id, @today, f.title, 'Open', NULL
    FROM #failed AS f
    WHERE NOT EXISTS (SELECT 1 FROM config.incident AS i
                      WHERE i.portfolio_id = f.portfolio_id AND i.incident_id LIKE 'DQ-%' AND i.status = 'Open');

    UPDATE config.incident SET status = 'Closed', closed_date = @today
    WHERE incident_id LIKE 'DQ-%' AND status = 'Open'
      AND portfolio_id NOT IN (SELECT portfolio_id FROM #failed);
END;

GO