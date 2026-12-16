-- WH_Config: used by NB_DQ_Seed. Updates the row of a rule, or inserts it.

CREATE   PROCEDURE config.usp_dq_rule_upsert
    @rule_id        VARCHAR(10),
    @check_name     VARCHAR(100),
    @layer          VARCHAR(10),
    @entity         VARCHAR(200),
    @severity       VARCHAR(10),
    @max_failed_pct DECIMAL(5,2),
    @rule_sql       VARCHAR(MAX),
    @is_active      BIT,
    @description    VARCHAR(500)
AS
BEGIN
    UPDATE config.dq_rule
    SET check_name = @check_name,
        layer = @layer,
        entity = @entity,
        severity = @severity,
        max_failed_pct = @max_failed_pct,
        rule_sql = @rule_sql,
        is_active = @is_active,
        description = @description
    WHERE rule_id = @rule_id;

    IF @@ROWCOUNT = 0
        INSERT INTO config.dq_rule
            (rule_id, check_name, layer, entity, severity, max_failed_pct, rule_sql, is_active, description)
        VALUES
            (@rule_id, @check_name, @layer, @entity, @severity, @max_failed_pct, @rule_sql, @is_active, @description);
END;

GO