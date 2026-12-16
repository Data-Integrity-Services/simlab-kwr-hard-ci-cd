-- R-8 Data trust, one row per enabled portfolio (IMP-29, feeds IMP-40): freshness and quality from WH_Config only.
-- Last successful load (log.etl_log), last Gold refresh, data-quality status of the latest Silver and Gold checks
-- (worst of the portfolio's rows and the ALL rows). The last closed period and the unmapped amount come from Gold
-- through the semantic model: Git integration of a warehouse does not support references to lakehouse SQL endpoints.
CREATE   VIEW log.v_portfolio_trust AS
WITH last_load AS (
    SELECT portfolio_id, MAX(log_ts) AS last_successful_load
    FROM log.etl_log
    WHERE status IN ('Succeeded', 'Silver succeeded')
    GROUP BY portfolio_id
),
latest_load AS (
    SELECT portfolio_id, status AS last_load_status,
           ROW_NUMBER() OVER (PARTITION BY portfolio_id ORDER BY log_ts DESC) AS rn
    FROM log.etl_log
),
dq AS (
    SELECT p.portfolio_id, s.layer,
           MAX(CASE s.status WHEN 'Failed' THEN 3 WHEN 'Warning' THEN 2 WHEN 'Passed' THEN 1 END) AS worst,
           MAX(s.checked_at) AS checked_at
    FROM config.portfolio AS p
    JOIN log.v_dq_status AS s ON s.portfolio IN (p.portfolio_id, 'ALL')
    GROUP BY p.portfolio_id, s.layer
)
SELECT p.portfolio_id, p.portfolio_name, p.database_id,
       ll.last_successful_load,
       DATEDIFF(hour, ll.last_successful_load, SYSUTCDATETIME()) AS load_age_hours,
       lt.last_load_status,
       (SELECT MAX(last_refresh_utc) FROM log.gold_refresh) AS gold_refreshed_at,
       CASE ds.worst WHEN 3 THEN 'Failed' WHEN 2 THEN 'Warning' WHEN 1 THEN 'Passed' END AS silver_dq_status,
       CASE dg.worst WHEN 3 THEN 'Failed' WHEN 2 THEN 'Warning' WHEN 1 THEN 'Passed' END AS gold_dq_status,
       dg.checked_at AS dq_checked_at
FROM config.portfolio AS p
LEFT JOIN last_load AS ll ON ll.portfolio_id = p.portfolio_id
LEFT JOIN latest_load AS lt ON lt.portfolio_id = p.portfolio_id AND lt.rn = 1
LEFT JOIN dq AS ds ON ds.portfolio_id = p.portfolio_id AND ds.layer = 'SILVER'
LEFT JOIN dq AS dg ON dg.portfolio_id = p.portfolio_id AND dg.layer = 'GOLD'
WHERE p.enabled = 1;

GO