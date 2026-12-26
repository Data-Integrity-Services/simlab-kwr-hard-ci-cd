-- WH_Config: data-quality status per portfolio for the latest run of each layer (feeds R-8, the TEST quality gate and the alert).
-- portfolio ALL = rules that cover every portfolio. status: Failed (an error rule failed) > Warning > Passed.
-- Active known issues in config.dq_known_issue (exact portfolio beats ALL) suppress or mark as info non-error warnings within cap.
-- Error rules are never suppressed.

CREATE   VIEW [log].[v_dq_status] AS
WITH latest AS (
    SELECT layer, run_id,
           ROW_NUMBER() OVER (PARTITION BY layer ORDER BY MAX(log_ts) DESC) AS rn
    FROM log.dq_result
    GROUP BY layer, run_id
),
matched AS (
    SELECT r.layer, r.run_id, COALESCE(r.portfolio, 'ALL') AS portfolio,
           r.severity, r.status, r.failed_rows,
           ki.action AS ki_action, ki.max_expected_failed_rows AS ki_cap,
           ROW_NUMBER() OVER (
               PARTITION BY r.layer, r.run_id, r.rule_id, COALESCE(r.portfolio, 'ALL'), r.log_ts
               ORDER BY CASE WHEN ki.portfolio_id = COALESCE(r.portfolio, 'ALL') THEN 0 ELSE 1 END
           ) AS ki_rn
    FROM log.dq_result AS r
    JOIN latest AS l ON l.layer = r.layer AND l.run_id = r.run_id AND l.rn = 1
    LEFT JOIN config.dq_known_issue AS ki
      ON ki.is_active = 1
     AND ki.rule_id = r.rule_id
     AND ki.portfolio_id IN (COALESCE(r.portfolio, 'ALL'), 'ALL')
),
graded AS (
    SELECT layer, run_id, portfolio, severity, status,
           CASE
               WHEN severity <> 'error'
                AND ki_action IN ('Suppress', 'Info')
                AND (ki_cap IS NULL OR COALESCE(failed_rows, 0) <= ki_cap)
               THEN 1 ELSE 0
           END AS is_known_non_error
    FROM matched
    WHERE ki_rn = 1
),
per_portfolio AS (
    SELECT layer, run_id, portfolio,
           SUM(CASE WHEN severity = 'error' AND status IN ('Failed', 'Error') THEN 1 ELSE 0 END) AS errors,
           SUM(CASE WHEN is_known_non_error = 0 AND (status = 'Warning' OR (severity = 'warning' AND status = 'Error')) THEN 1 ELSE 0 END) AS warnings,
           SUM(CASE WHEN status = 'Passed' OR (is_known_non_error = 1 AND status = 'Warning') THEN 1 ELSE 0 END) AS passed,
           MAX(CASE WHEN status IS NOT NULL THEN 1 ELSE 0 END) AS _has_rows
    FROM graded
    GROUP BY layer, run_id, portfolio
)
SELECT p.layer, p.run_id, p.portfolio, p.errors, p.warnings, p.passed,
       CASE WHEN p.errors > 0 THEN 'Failed' WHEN p.warnings > 0 THEN 'Warning' ELSE 'Passed' END AS status,
       MAX(r.log_ts) AS checked_at
FROM per_portfolio AS p
JOIN log.dq_result AS r
  ON r.layer = p.layer AND r.run_id = p.run_id AND COALESCE(r.portfolio, 'ALL') = p.portfolio
GROUP BY p.layer, p.run_id, p.portfolio, p.errors, p.warnings, p.passed;

GO