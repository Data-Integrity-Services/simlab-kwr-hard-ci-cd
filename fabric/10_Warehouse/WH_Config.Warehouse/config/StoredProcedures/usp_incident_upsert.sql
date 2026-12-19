-- WH_Config: used by NB_Incident_Seed (R-8, T1). Updates the row of an incident, or inserts it.

CREATE   PROCEDURE config.usp_incident_upsert
    @incident_id  VARCHAR(20),
    @portfolio_id VARCHAR(10),
    @opened_date  DATE,
    @title        VARCHAR(200),
    @status       VARCHAR(10),
    @closed_date  DATE = NULL
AS
BEGIN
    IF @status NOT IN ('Open', 'Closed')
        THROW 50001, 'status must be Open or Closed', 1;

    UPDATE config.incident
    SET portfolio_id = @portfolio_id,
        opened_date = @opened_date,
        title = @title,
        status = @status,
        closed_date = @closed_date
    WHERE incident_id = @incident_id;

    IF @@ROWCOUNT = 0
        INSERT INTO config.incident (incident_id, portfolio_id, opened_date, title, status, closed_date)
        VALUES (@incident_id, @portfolio_id, @opened_date, @title, @status, @closed_date);
END;

GO