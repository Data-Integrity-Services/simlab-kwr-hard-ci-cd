-- WH_Config: data-quality status per portfolio for the latest run of each layer (feeds R-8, the TEST quality gate and the alert).
-- portfolio ALL = rules that cover every portfolio. status: Failed (an error rule failed) > Warning > Passed.

CREATE   VIEW log.v_dq_status AS
WITH latest AS (
    SELECT layer, run_id,
           ROW_NUMBER() OVER (PARTITION BY layer ORDER BY MAX(log_ts) DESC) AS rn
    FROM log.dq_result
    GROUP BY layer, run_id
),
per_portfolio AS (
    SELECT r.layer, r.run_id, COALESCE(r.portfolio, 'ALL') AS portfolio,
           SUM(CASE WHEN r.severity = 'error' AND r.status IN ('Failed', 'Error') THEN 1 ELSE 0 END) AS errors,
           SUM(CASE WHEN r.status = 'Warning' OR (r.severity = 'warning' AND r.status = 'Error') THEN 1 ELSE 0 END) AS warnings,
           SUM(CASE WHEN r.status = 'Passed' THEN 1 ELSE 0 END) AS passed,
           MAX(r.log_ts) AS checked_at
    FROM log.dq_result AS r
    JOIN latest AS l ON l.layer = r.layer AND l.run_id = r.run_id AND l.rn = 1
    GROUP BY r.layer, r.run_id, COALESCE(r.portfolio, 'ALL')
)
SELECT layer, run_id, portfolio, errors, warnings, passed,
       CASE WHEN errors > 0 THEN 'Failed' WHEN warnings > 0 THEN 'Warning' ELSE 'Passed' END AS status,
       checked_at
FROM per_portfolio;

GO