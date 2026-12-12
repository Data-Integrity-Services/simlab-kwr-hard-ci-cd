[StagingDefinition = [Kind = "FastCopy"]]
section Section1;
shared Version = "25.09" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared PortfolioId = "A" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared DatabaseId = "8" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared Entities = "none" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared FromDate = "2024-01-01" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared ToDate = "2024-01-31" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared RunId = "manual" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
shared Creds = "{}" meta [IsParameterQuery = true, IsParameterQueryRequired = false, Type = type text, DefaultValue = ""];
[DataDestinations = {[Definition = [Kind = "Reference", QueryName = "bronze_raw_DataDestination", IsNewTarget = true], Settings = [Kind = "Manual", AllowCreation = true, ColumnSettings = [Mappings = {[SourceColumnName = "entity", DestinationColumnName = "entity"], [SourceColumnName = "portfolio", DestinationColumnName = "portfolio"], [SourceColumnName = "database_id", DestinationColumnName = "database_id"], [SourceColumnName = "run_id", DestinationColumnName = "run_id"], [SourceColumnName = "from_date", DestinationColumnName = "from_date"], [SourceColumnName = "to_date", DestinationColumnName = "to_date"], [SourceColumnName = "month_requested", DestinationColumnName = "month_requested"], [SourceColumnName = "row_json", DestinationColumnName = "row_json"], [SourceColumnName = "error", DestinationColumnName = "error"], [SourceColumnName = "load_ts", DestinationColumnName = "load_ts"]}], DynamicSchema = false, UpdateMethod = [Kind = "Append"], TypeSettings = [Kind = "Table"]]]}]
shared bronze_raw = let
    BaseUrl = "https://kw-ydc.lab.internal:8443/",
    C = try Json.Document(Creds) otherwise [],
    Hdrs = [
        email  = Record.FieldOrDefault(C, "email", ""),
        apiid  = Record.FieldOrDefault(C, "apiid", ""),
        apikey = Record.FieldOrDefault(C, "apikey", "")
    ],
    Fmt = (d as date) as text => Date.ToText(d, [Format = "yyyy-MM-dd", Culture = "en-US"]),
    LoadTs = DateTimeZone.RemoveZone(DateTimeZone.FixedUtcNow()),
    EntityList = List.Select(List.Transform(Text.Split(Entities, ","), Text.Trim), each _ <> "" and _ <> "none"),
    StartD = Date.FromText(FromDate, [Format = "yyyy-MM-dd"]),
    EndD   = Date.FromText(ToDate,   [Format = "yyyy-MM-dd"]),
    MonthStarts = List.Generate(() => Date.StartOfMonth(StartD), each _ <= EndD, each Date.AddMonths(_, 1)),

    // Facts: one call per month. Dims: one call for the whole window.
    Calls = List.Combine(List.Transform(EntityList, (e) =>
        if Text.StartsWith(e, "Fact_")
        then List.Transform(MonthStarts, (m) => [Entity = e, From = m, To = Date.EndOfMonth(m), IsFact = true])
        else {[Entity = e, From = StartD, To = EndD, IsFact = false]})),

    Cols = {"entity","portfolio","database_id","run_id","from_date","to_date",
            "month_requested","row_json","error","load_ts"},

    CallOne = (c as record) as table =>
        let
            Resp = try Binary.Buffer(Web.Contents(BaseUrl, [
                RelativePath = "voyager/stock/residential/" & Version & "/" & c[Entity],
                Query = [fromDate = Fmt(c[From]), toDate = Fmt(c[To]),
                         excludeInactiveProperties = "false"],
                Headers = Hdrs,
                ManualStatusHandling = {400,401,403,404,408,429,500,502,503,504},
                Timeout = #duration(0, 0, 10, 0)])),
            Body   = if Resp[HasError] then null else Resp[Value],
            Status = if Body = null then null else Value.Metadata(Body)[Response.Status]?,
            Rows = if Body = null or (Status <> null and Status >= 400) then null
                   else try Table.PromoteHeaders(
                            Csv.Document(Body, [Delimiter = ",", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
                            [PromoteAllScalars = true]) otherwise null,
                        Err = if Resp[HasError] then Resp[Error][Message]
                  else if Status <> null and Status >= 400
                       then "HTTP " & Text.From(Status) & ": " & Text.FromBinary(Body)
                  else if Rows = null then "Could not read CSV"
                  else if not c[IsFact] and Table.IsEmpty(Rows) then "Empty response for a dimension"
                  else null,
            JsonRows = if Rows = null or Err <> null then {null}
                       else List.Transform(Table.ToRecords(Rows),
                            each Text.FromBinary(Json.FromValue(_), TextEncoding.Utf8)),
            MonthReq = if c[IsFact] then Fmt(c[From]) else null,
            Out = Table.FromRows(List.Transform(JsonRows, (j) =>
                    {c[Entity], PortfolioId, DatabaseId, RunId, Fmt(c[From]), Fmt(c[To]),
                     MonthReq, j, Err, LoadTs}), Cols)
        in
            Out,

    Result = if List.IsEmpty(Calls) then #table(Cols, {}) else Table.Combine(List.Transform(Calls, CallOne)),
    Typed = Table.TransformColumnTypes(Result, {
        {"entity", type text}, {"portfolio", type text}, {"database_id", type text},
        {"run_id", type text}, {"from_date", type text}, {"to_date", type text},
        {"month_requested", type text}, {"row_json", type text}, {"error", type text},
        {"load_ts", type datetime}}),
    // keep the result in memory, so the API isn't called twice
    Buffered = Table.Buffer(Typed),

    // any call that came back with an error?
    ErrRows = Table.SelectRows(Buffered, each [error] <> null),
    ErrText = Text.Combine(List.FirstN(List.Transform(Table.ToRecords(ErrRows),
                each [entity] & " " & (if [month_requested] = null then "" else [month_requested])
                     & ": " & Text.Start([error], 200)), 3), " | "),

    // no errors → save everything; any error → stop, so nothing is marked done
    Checked = if Table.IsEmpty(ErrRows) then Buffered
              else error Error.Record("API error", ErrText)
in
    Checked;
shared bronze_raw_DataDestination = let
  Pattern = Lakehouse.Contents([HierarchicalNavigation = true, EnableVorder = true, OutputMetadataRefresh = true, CreateNavigationProperties = false, EnableFolding = false]),
  Navigation_1 = Pattern{[workspaceId = "e1d71b26-153a-4bee-b3dc-268e88b35967"]}[Data],
  Navigation_2 = Navigation_1{[lakehouseId = "bb6879e1-4b94-4f9d-8c16-dd6c4b1ebb9e"]}[Data],
  Navigation_3 = Navigation_2{[Id = "dbo", ItemKind = "Schema"]}[Data],
  TableNavigation = Navigation_3{[Id = "bronze_raw", ItemKind = "Table"]}?[Data]?
in
  TableNavigation;
