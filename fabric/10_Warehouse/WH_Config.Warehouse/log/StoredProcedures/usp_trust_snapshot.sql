-- WH_Config: R-8 Data trust snapshot. Rewrites log.portfolio_dq_issue and log.portfolio_trust in one transaction.
-- Run after Silver and Gold loads (or hourly). The trust status itself is worked out in the model (T2).
--
-- DQ status for R-8 = worst trust_effect of the portfolio's rows (its own and the all-portfolio rules) in the
-- latest run of each layer: Failed > Warning > Passed. Same grading as log.v_dq_status, except that
-- information-only rules are shown with trust_effect 'Info' and do not change the status:
--   GD-06 gold_trade_out_outside_band: BR-18 counts out-of-band leases but leaves them out of the rates.
-- log.v_dq_status / v_portfolio_trust (used by the TEST quality gate and the alert) are not changed.

CREATE   PROCEDURE log.usp_trust_snapshot
AS
BEGIN
    DECLARE @now DATETIME2(6) = SYSUTCDATETIME();

    BEGIN TRANSACTION;

    DELETE FROM log.portfolio_dq_issue;

    WITH latest AS (
        SELECT layer, run_id,
               ROW_NUMBER() OVER (PARTITION BY layer ORDER BY MAX(log_ts) DESC) AS rn
        FROM log.dq_result
        GROUP BY layer, run_id
    )
    INSERT INTO log.portfolio_dq_issue
        (portfolio_id, layer, rule_id, check_name, entity, severity, status, trust_effect,
         failed_rows, checked_rows, message, checked_at, snapshot_utc)
    SELECT p.portfolio_id, r.layer, r.rule_id, r.check_name, r.entity, r.severity, r.status,
           CASE
               WHEN r.rule_id IN ('GD-06') THEN 'Info'
               WHEN r.severity = 'error' AND r.status IN ('Failed', 'Error') THEN 'Failed'
               ELSE 'Warning'
           END,
           r.failed_rows, r.checked_rows, r.message, r.log_ts, @now
    FROM log.dq_result AS r
    JOIN latest AS l ON l.layer = r.layer AND l.run_id = r.run_id AND l.rn = 1
    JOIN config.portfolio AS p
      ON p.enabled = 1
     AND (r.portfolio = p.portfolio_id OR r.portfolio IS NULL OR r.portfolio = 'ALL')
    WHERE r.status <> 'Passed';

    DELETE FROM log.portfolio_trust;

    WITH latest AS (
        SELECT layer, MAX(log_ts) AS checked_at,
               ROW_NUMBER() OVER (PARTITION BY layer ORDER BY MAX(log_ts) DESC) AS rn
        FROM log.dq_result
        GROUP BY layer, run_id
    ),
    dq AS (
        SELECT p.portfolio_id, l.layer, l.checked_at,
               MAX(CASE i.trust_effect WHEN 'Failed' THEN 3 WHEN 'Warning' THEN 2 ELSE 1 END) AS worst
        FROM config.portfolio AS p
        CROSS JOIN latest AS l
        LEFT JOIN log.portfolio_dq_issue AS i ON i.portfolio_id = p.portfolio_id AND i.layer = l.layer
        WHERE p.enabled = 1 AND l.rn = 1
        GROUP BY p.portfolio_id, l.layer, l.checked_at
    )
    INSERT INTO log.portfolio_trust
        (portfolio_id, portfolio_name, last_successful_load, last_load_status, last_load_at,
         gold_refreshed_at, silver_dq_status, gold_dq_status, dq_checked_at, snapshot_utc)
    SELECT t.portfolio_id, t.portfolio_name, t.last_successful_load, t.last_load_status, ll.last_load_at,
           t.gold_refreshed_at,
           CASE ds.worst WHEN 3 THEN 'Failed' WHEN 2 THEN 'Warning' WHEN 1 THEN 'Passed' END,
           CASE dg.worst WHEN 3 THEN 'Failed' WHEN 2 THEN 'Warning' WHEN 1 THEN 'Passed' END,
           dg.checked_at, @now
    FROM log.v_portfolio_trust AS t
    LEFT JOIN (SELECT portfolio_id, MAX(log_ts) AS last_load_at FROM log.etl_log GROUP BY portfolio_id) AS ll
           ON ll.portfolio_id = t.portfolio_id
    LEFT JOIN dq AS ds ON ds.portfolio_id = t.portfolio_id AND ds.layer = 'SILVER'
    LEFT JOIN dq AS dg ON dg.portfolio_id = t.portfolio_id AND dg.layer = 'GOLD';

    COMMIT TRANSACTION;
END;

GO