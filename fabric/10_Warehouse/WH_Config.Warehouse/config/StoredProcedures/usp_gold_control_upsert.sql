-- WH_Config: used by the NB_Gold_Seed_* notebooks. Updates the row of a target table, or inserts it (IMP-19).

CREATE   PROCEDURE config.usp_gold_control_upsert
    @target_table  VARCHAR(128),
    @object_type   VARCHAR(10),
    @build_level   INT,
    @business_key  VARCHAR(256),
    @source_tables VARCHAR(512),
    @grain         VARCHAR(256),
    @builder_sql   VARCHAR(MAX),
    @load_enabled  BIT
AS
BEGIN
    UPDATE config.gold_control
    SET object_type = @object_type,
        build_level = @build_level,
        business_key = @business_key,
        source_tables = @source_tables,
        grain = @grain,
        builder_sql = @builder_sql,
        load_enabled = @load_enabled
    WHERE target_table = @target_table;

    IF @@ROWCOUNT = 0
        INSERT INTO config.gold_control
            (target_table, object_type, build_level, business_key, source_tables, grain, builder_sql, load_enabled)
        VALUES
            (@target_table, @object_type, @build_level, @business_key, @source_tables, @grain, @builder_sql, @load_enabled);
END;

GO