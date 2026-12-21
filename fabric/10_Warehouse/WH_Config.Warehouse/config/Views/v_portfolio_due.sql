CREATE   VIEW config.v_portfolio_due AS
WITH last_win AS (
    SELECT portfolio_id, next_start,
           ROW_NUMBER() OVER (PARTITION BY portfolio_id ORDER BY saved_ts DESC) AS rn
    FROM config.load_window
)
SELECT p.portfolio_id, p.portfolio_name, p.database_id, p.secret_name,
       CASE WHEN p.history_flag = 1 OR w.next_start IS NULL THEN 'full' ELSE 'incremental' END AS load_mode,
       CASE WHEN p.history_flag = 1 OR w.next_start IS NULL THEN p.history_start
            -- periods closed through this month: reread the current month, never ask for from > to
            WHEN w.next_start > DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1) THEN DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)
            ELSE w.next_start END AS from_date,
       EOMONTH(CAST(GETDATE() AS DATE)) AS to_date
FROM config.portfolio p
LEFT JOIN last_win w ON w.portfolio_id = p.portfolio_id AND w.rn = 1
WHERE p.enabled = 1;

GO