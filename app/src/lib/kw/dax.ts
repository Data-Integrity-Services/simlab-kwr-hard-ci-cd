/**
 * DAX for the KW Portfolio app (app_plan.md sections 4–6).
 *
 * Every page builds its queries from the same shared filters through `filterArgs`, so
 * all pages filter the same way. Security is NOT done here: the connector runs each
 * query as the signed-in user, and the model's RLS roles decide what that user sees.
 * These filters are only the user's own choices.
 *
 * Only model measures are used (BI-03, model v8).
 */

export type Period = "MTD" | "YTD" | "T12" | "ITD";
export const PERIODS: readonly Period[] = ["MTD", "YTD", "T12", "ITD"];

/** ITD (inception to date) starts at the first month with actuals, so it has no earlier period and the model has no LY measures for it. */
export const hasLastYear = (period: Period): boolean => period !== "ITD";

export interface KwFilters {
    /** DimPortfolio[PortfolioCode], or null for all the user may see. */
    portfolio: string | null;
    /** DimProperty[PropertyCode], or null for all. */
    property: string | null;
    /** First day of the selected month as yyyy-mm-01, or null before the reporting month is known. */
    month: string | null;
    period: Period;
}

// Codes and tree line codes from the model: printable, one line. Quotes are escaped below,
// so a value can never end the DAX string early.
const isCode = (v: string): boolean =>
    v.length >= 1 && v.length <= 100 && [...v].every((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127);
const MONTH = /^(\d{4})-(\d{2})-01$/;

/** A DAX string literal. Values come from model lists; they are still checked and escaped. */
export function daxString(value: string): string {
    if (!isCode(value)) {
        throw new Error(`Unexpected code value: ${JSON.stringify(value)}`);
    }
    return `"${value.replace(/"/g, '""')}"`;
}

/** A DAX DATE() for a yyyy-mm-01 month key. */
export function daxDate(month: string): string {
    const m = MONTH.exec(month);
    if (!m || +m[2] < 1 || +m[2] > 12) {
        throw new Error(`Unexpected month value: ${JSON.stringify(month)}`);
    }
    return `DATE ( ${+m[1]}, ${+m[2]}, 1 )`;
}

/** The model measure for a period, e.g. ("NOI", "YTD") -> [NOI YTD]. */
export function periodMeasure(name: string, period: Period): string {
    return `[${name} ${period}]`;
}

/** Filter arguments for SUMMARIZECOLUMNS / CALCULATETABLE from the shared filters. */
export function filterArgs(f: KwFilters, options: { month: boolean }): string[] {
    const args: string[] = [];
    if (f.portfolio) args.push(`TREATAS ( { ${daxString(f.portfolio)} }, DimPortfolio[PortfolioCode] )`);
    if (f.property) args.push(`TREATAS ( { ${daxString(f.property)} }, DimProperty[PropertyCode] )`);
    if (options.month && f.month) args.push(`TREATAS ( { ${daxDate(f.month)} }, DimMonth[MonthDate] )`);
    return args;
}

const withFilters = (table: string, args: string[]): string =>
    args.length ? `CALCULATETABLE (\n    ${table},\n    ${args.join(",\n    ")}\n)` : table;

// ---------------------------------------------------------------- filter lists

export const portfoliosQuery = (): string => `EVALUATE
FILTER (
    SUMMARIZECOLUMNS ( DimPortfolio[PortfolioCode], DimPortfolio[PortfolioName] ),
    NOT ISBLANK ( DimPortfolio[PortfolioCode] ) && DimPortfolio[PortfolioCode] <> "UNKNOWN"
)
ORDER BY DimPortfolio[PortfolioName]`;

export const propertiesQuery = (): string => `EVALUATE
FILTER (
    SUMMARIZECOLUMNS ( DimProperty[PortfolioCode], DimProperty[PropertyCode], DimProperty[PropertyName] ),
    NOT ISBLANK ( DimProperty[PropertyCode] ) && DimProperty[PortfolioCode] <> "UNKNOWN"
)
ORDER BY DimProperty[PropertyName]`;

export const monthsQuery = (): string => `EVALUATE
FILTER (
    SUMMARIZECOLUMNS ( DimMonth[MonthDate] ),
    DimMonth[MonthDate] >= DATE ( 2000, 1, 1 )
)
ORDER BY DimMonth[MonthDate] DESC`;

/** BR-11: the default month = [Reporting month] for the current portfolio/property, no month filter. Also where ITD starts. */
export function reportingMonthQuery(f: KwFilters): string {
    return `EVALUATE\n${withFilters(`ROW ( "Reporting month", [Reporting month], "First month", [First month with actuals] )`, filterArgs(f, { month: false }))}`;
}

// ---------------------------------------------------------------- R-1 Portfolio dashboard

/** Result column name -> measure, for the R-1 KPI query. Order matters only for readability. */
export const R1_KPI_MEASURES = {
    revenue: "Total revenue",
    revenueBudget: "Total revenue budget",
    revenueVariance: "Total revenue variance",
    revenueVariancePct: "Total revenue variance %",
    revenueFavourable: "Total revenue favourable flag",
    opex: "Total operating expenses",
    opexBudget: "Total operating expenses budget",
    opexVariance: "Total operating expenses variance",
    opexVariancePct: "Total operating expenses variance %",
    opexFavourable: "Total operating expenses favourable flag",
    noi: "NOI",
    noiBudget: "NOI budget",
    noiVariance: "NOI variance",
    noiVariancePct: "NOI variance %",
    noiFavourable: "NOI favourable flag",
    revenueLy: "Total revenue LY",
    revenueLyChange: "Total revenue change vs LY",
    revenueLyChangePct: "Total revenue change % vs LY",
    opexLy: "Total operating expenses LY",
    opexLyChange: "Total operating expenses change vs LY",
    opexLyChangePct: "Total operating expenses change % vs LY",
    noiLy: "NOI LY",
    noiLyChange: "NOI change vs LY",
    noiLyChangePct: "NOI change % vs LY",
    noiMargin: "NOI margin",
    noiMarginBudget: "NOI margin budget",
    noiMarginLy: "NOI margin LY",
    noiMarginLyChange: "NOI margin change vs LY",
    unmapped: "Unmapped amount",
} as const;
export type R1KpiKey = keyof typeof R1_KPI_MEASURES;
/** Last-year columns: not asked for when the period has no last year, and blank when last year is not complete. */
export const isLastYearKey = (key: string): boolean => key.includes("Ly");

/**
 * R-1 in one query: the 13-month trend (chart and sparklines) with the KPI values as constant columns.
 * `f.month` is the month the user picked, or null: then nothing filters DimMonth and the period
 * measures use [_Anchor month] = [Reporting month] for the portfolio/property, so the query does not
 * wait for the app's reporting-month lookup. The trend window and the period status use the same anchor.
 */
export function r1Query(f: KwFilters, months = 13): string {
    const ctx = filterArgs(f, { month: false });
    const anchor = f.month ? daxDate(f.month) : `CALCULATE ( [Reporting month]${ctx.map((a) => `, ${a}`).join("")} )`;
    const kpiCtx = filterArgs(f, { month: true }); // the month filter only when picked
    const kpis = Object.entries(R1_KPI_MEASURES).filter(([key]) => hasLastYear(f.period) || !isLastYearKey(key));
    const vars = kpis.map(
        ([key, m]) => `    VAR _k_${key} = CALCULATE ( ${periodMeasure(m, f.period)}${kpiCtx.map((a) => `, ${a}`).join("")} )`,
    );
    const status = `CALCULATE ( [Period status]${ctx.map((a) => `, ${a}`).join("")}, TREATAS ( { _a }, DimMonth[MonthDate] ) )`;
    const window = `FILTER ( ALL ( DimMonth[MonthDate] ), DimMonth[MonthDate] > EDATE ( _a, -${months} ) && DimMonth[MonthDate] <= _a )`;
    const kpiCols = kpis.map(([key]) => `"kpi_${key}", _k_${key}`);
    return `DEFINE
    VAR _a = ${anchor}
${vars.join("\n")}
    VAR _k_periodStatus = ${status}
EVALUATE
SUMMARIZECOLUMNS (
    ${[
        "DimMonth[MonthDate]",
        ...ctx,
        window,
        `"NOI", [NOI]`,
        `"NOI budget", [NOI budget]`,
        `"Total revenue", [Total revenue]`,
        `"Total operating expenses", [Total operating expenses]`,
        `"Properties", [Properties reporting]`,
        `"Period status", [Period status]`,
        ...kpiCols,
        `"kpi_periodStatus", _k_periodStatus`,
    ].join(",\n    ")}
)
ORDER BY DimMonth[MonthDate]`;
}

// ---------------------------------------------------------------- R-2 Income statement

/** Account tree used by the income statement, and the tree that holds unmapped accounts. */
export const IS_TREE = "kw_is";
export const UNMAPPED_TREE = "UNMAPPED";

/** Section names in DimAccount[Section], in statement order. Below the line is not part of NOI. */
export const SECTIONS = ["Total revenue", "Total operating expenses", "Total below the line"] as const;
export type Section = (typeof SECTIONS)[number];

/**
 * Amounts for one subject, all from model measures. Last year (LY, model v7) is the same period one year
 * earlier; the model leaves LY and the change blank when the data does not cover that whole period. ITD has no last year.
 */
const amounts = (subject: string, p: Period, budget: { budget: string; variance: string; variancePct: string }) =>
    `"Actual", ${periodMeasure(subject, p)},
    "Budget", ${periodMeasure(budget.budget, p)},
    "Variance", ${periodMeasure(budget.variance, p)},
    "VariancePct", ${periodMeasure(budget.variancePct, p)}${
        hasLastYear(p)
            ? `,
    "Prior", ${periodMeasure(`${subject} LY`, p)},
    "Change", ${periodMeasure(`${subject} change vs LY`, p)},
    "ChangePct", ${periodMeasure(`${subject} change % vs LY`, p)}`
            : ""
    }`;

const pMeasures = (f: KwFilters) => amounts("Actual", f.period, { budget: "Budget", variance: "Variance", variancePct: "Variance %" });

/** Total revenue, Total operating expenses and NOI have their own measures in the model. */
const totalMeasures = (name: "Total revenue" | "Total operating expenses" | "NOI", f: KwFilters) =>
    amounts(name, f.period, { budget: `${name} budget`, variance: `${name} variance`, variancePct: `${name} variance %` });

/** One row per kw_is tree line, with its sort key and indent. Lines without data still show. */
export function r2LinesQuery(f: KwFilters): string {
    const args = [`TREATAS ( { ${daxString(IS_TREE)} }, DimAccount[TreeCode] )`, ...filterArgs(f, { month: true })];
    return `EVALUATE
SUMMARIZECOLUMNS (
    DimAccount[Section],
    DimAccount[TreeLineCode],
    DimAccount[TreeLineDescription],
    ${args.join(",\n    ")},
    ${pMeasures(f)},
    "Sort", CALCULATE ( MIN ( DimAccount[TreeDetailId] ) ),
    "Indent", CALCULATE ( MIN ( DimAccount[TreeIndent] ) )
)`;
}

/** Section totals: revenue and opex from their own measures, below the line from [Actual] by section. */
export function r2SectionsQuery(f: KwFilters): string {
    const args = filterArgs(f, { month: true });
    const total = (name: "Total revenue" | "Total operating expenses") =>
        withFilters(`ROW ( "Section", ${daxString(name)}, ${totalMeasures(name, f)} )`, args);
    return `EVALUATE
UNION (
    ${total("Total revenue")},
    ${total("Total operating expenses")},
    SUMMARIZECOLUMNS (
        DimAccount[Section],
        ${[`TREATAS ( { "Total below the line" }, DimAccount[Section] )`, ...args].join(",\n        ")},
        ${pMeasures(f)}
    )
)`;
}

/** NOI row, the unmapped amount, and what the notes about last year need. */
export function r2NoiQuery(f: KwFilters): string {
    const row = `ROW (
        ${totalMeasures("NOI", f)},
        "Unmapped", ${periodMeasure("Unmapped amount", f.period)},
        "Properties", [Properties reporting],
        "PriorProperties", [Properties reporting LY],
        "FirstMonth", [First month with actuals]
    )`;
    return `EVALUATE\n${withFilters(row, filterArgs(f, { month: true }))}`;
}

/** Accounts under one tree line (or all unmapped accounts), loaded when a line is expanded. */
export function r2AccountsQuery(f: KwFilters, tree: string, lineCode: string | null): string {
    const args = [`TREATAS ( { ${daxString(tree)} }, DimAccount[TreeCode] )`];
    if (lineCode !== null) args.push(`TREATAS ( { ${daxString(lineCode)} }, DimAccount[TreeLineCode] )`);
    args.push(...filterArgs(f, { month: true }));
    return `EVALUATE
SUMMARIZECOLUMNS (
    DimAccount[AccountCode],
    DimAccount[AccountDescription],
    ${args.join(",\n    ")},
    ${pMeasures(f)}
)
ORDER BY DimAccount[AccountCode]`;
}

// ---------------------------------------------------------------- R-3 Property comparison

/** NOI by property for the period. Ignores the Property filter: this page compares properties. */
export function r3Query(f: KwFilters): string {
    const p = f.period;
    const args = filterArgs({ ...f, property: null }, { month: true });
    return `EVALUATE
SUMMARIZECOLUMNS (
    DimProperty[PropertyCode],
    DimProperty[PropertyName],${args.length ? `\n    ${args.join(",\n    ")},` : ""}
    "NOI", ${periodMeasure("NOI", p)},
    "NOI budget", ${periodMeasure("NOI budget", p)},
    "NOI variance", ${periodMeasure("NOI variance", p)},
    "NOI variance %", ${periodMeasure("NOI variance %", p)},
    "NOI margin", ${periodMeasure("NOI margin", p)}
)`;
}

// ---------------------------------------------------------------- R-4 Trend

/** 24 months ending at the selected month: monthly NOI and budget, plus T12 NOI and budget per month. */
export function r4Query(f: KwFilters, months = 24): string {
    if (!f.month) throw new Error("r4Query needs a month");
    const m = daxDate(f.month);
    const window = `FILTER ( ALL ( DimMonth[MonthDate] ), DimMonth[MonthDate] > EDATE ( ${m}, -${months} ) && DimMonth[MonthDate] <= ${m} )`;
    const args = [...filterArgs(f, { month: false }), window];
    return `EVALUATE
SUMMARIZECOLUMNS (
    DimMonth[MonthDate],
    ${args.join(",\n    ")},
    "NOI", [NOI],
    "NOI budget", [NOI budget],
    "NOI T12", [NOI T12],
    "NOI budget T12", [NOI budget T12],
    "Properties", [Properties reporting],
    "Period status", [Period status]
)
ORDER BY DimMonth[MonthDate]`;
}

// ---------------------------------------------------------------- shared: period window

const rowQuery = (cols: string[], args: string[]): string =>
    `EVALUATE\n${withFilters(`ROW (\n        ${cols.join(",\n        ")}\n    )`, args)}`;

function byQuery(groupBy: string[], args: string[], cols: string[], orderBy?: string): string {
    return `EVALUATE
SUMMARIZECOLUMNS (
    ${[...groupBy, ...args, ...cols].join(",\n    ")}
)${orderBy ? `\nORDER BY ${orderBy}` : ""}`;
}

function monthlyWindow(f: KwFilters, months: number): string[] {
    if (!f.month) throw new Error("monthly window needs a month");
    const m = daxDate(f.month);
    return [
        ...filterArgs(f, { month: false }),
        `FILTER ( ALL ( DimMonth[MonthDate] ), DimMonth[MonthDate] > EDATE ( ${m}, -${months} ) && DimMonth[MonthDate] <= ${m} )`,
    ];
}

// ---------------------------------------------------------------- R-5 Occupancy (BR-16/17, residential only in the measures)

/** Model v4 period measures (BR-12); the month filter sets the anchor month. Units is at the anchor month. */
const monthArgs = (f: KwFilters): string[] => filterArgs(f, { month: true });

const r5Cols = (f: KwFilters) => [
    `"Physical", ${periodMeasure("Physical occupancy %", f.period)}`,
    `"Leased", ${periodMeasure("Leased %", f.period)}`,
    `"Units", [Units]`,
];

export const r5TotalsQuery = (f: KwFilters): string => rowQuery(r5Cols(f), monthArgs(f));
export const r5ByPropertyQuery = (f: KwFilters): string =>
    byQuery(["DimProperty[PropertyCode]", "DimProperty[PropertyName]"], monthArgs(f), r5Cols(f));
export const r5ByUnitTypeQuery = (f: KwFilters): string =>
    byQuery(["DimUnit[UnitTypeCode]", "DimUnit[UnitTypeDescription]"], monthArgs(f), r5Cols(f));
export const r5TrendQuery = (f: KwFilters, months = 13): string =>
    byQuery(["DimMonth[MonthDate]"], monthlyWindow(f, months), [`"Physical", [Physical occupancy %]`, `"Leased", [Leased %]`, `"Period status", [Period status]`], "DimMonth[MonthDate]");

/** Heatmap: the same monthly measure as the trend, per property. */
export const r5HeatmapQuery = (f: KwFilters, months = 13): string =>
    byQuery(["DimProperty[PropertyCode]", "DimMonth[MonthDate]"], monthlyWindow(f, months), [`"Physical", [Physical occupancy %]`]);

// ---------------------------------------------------------------- R-6 Leasing and trade-out (BR-18)

const r6Cols = (f: KwFilters) =>
    ([
        ["New", "New leases"],
        ["Renewals", "Renewals"],
        ["TradeOutNew", "Trade-out % (new)"],
        ["TradeOutRenewal", "Trade-out % (renewal)"],
        ["TradeOutBlended", "Trade-out % (blended)"],
        ["InBand", "Trade-out leases (in band)"],
        ["BandExceptions", "Trade-out leases (out of band)"],
    ] as const).map(([col, m]) => `"${col}", ${periodMeasure(m, f.period)}`);

export const r6TotalsQuery = (f: KwFilters): string => rowQuery(r6Cols(f), monthArgs(f));
export const r6ByPropertyQuery = (f: KwFilters): string =>
    byQuery(["DimProperty[PropertyCode]", "DimProperty[PropertyName]"], monthArgs(f), r6Cols(f));
export const r6TrendQuery = (f: KwFilters, months = 13): string =>
    byQuery(
        ["DimMonth[MonthDate]"],
        monthlyWindow(f, months),
        [`"New", [New leases]`, `"Renewals", [Renewals]`, `"TradeOutNew", [Trade-out % (new)]`, `"TradeOutRenewal", [Trade-out % (renewal)]`, `"TradeOutBlended", [Trade-out % (blended)]`, `"Period status", [Period status]`],
        "DimMonth[MonthDate]",
    );

// ---------------------------------------------------------------- R-7 Arrears (BR-19, always at month end)

/** Model v4 age-bucket measures (BR-19, month end, they add up to [Total arrears]). */
const BUCKET_COLS = [
    `"B0_30", [Arrears 0-30 days]`,
    `"B31_60", [Arrears 31-60 days]`,
    `"B61_90", [Arrears 61-90 days]`,
    `"BOver90", [Arrears over 90 days]`,
];

/** Month end = the selected month; no period. */
const monthEndArgs = (f: KwFilters): string[] => filterArgs(f, { month: true });

export const r7TotalsQuery = (f: KwFilters): string =>
    rowQuery(
        [
            `"TotalArrears", [Total arrears]`,
            `"Current", [Total arrears (current tenants)]`,
            `"Former", [Total arrears (former tenants)]`,
            `"PastDue30", [Past due > 30 days]`,
            `"Prepays", [Prepays balance]`,
            `"PerUnit", [Arrears per unit]`,
            `"Units", [Units]`,
            ...BUCKET_COLS,
        ],
        monthEndArgs(f),
    );

/** Age buckets for current and former tenants separately. */
export const r7ByTenantQuery = (f: KwFilters): string =>
    byQuery(["FactArrears[IsCurrentTenant]"], monthEndArgs(f), [
        ...BUCKET_COLS,
        `"TotalArrears", [Total arrears]`,
        `"PastDue30", [Past due > 30 days]`,
    ]);

export const r7ByPropertyQuery = (f: KwFilters): string =>
    byQuery(["DimProperty[PropertyCode]", "DimProperty[PropertyName]"], monthEndArgs(f), [
        `"TotalArrears", [Total arrears]`,
        `"Current", [Total arrears (current tenants)]`,
        `"Former", [Total arrears (former tenants)]`,
        `"PastDue30", [Past due > 30 days]`,
        `"Prepays", [Prepays balance]`,
        `"PerUnit", [Arrears per unit]`,
    ]);

// ---------------------------------------------------------------- R-8 Data trust (model v5, T1/T2)

/** R-8 ignores the property filter; the month only sets the anchor for [Unmapped amount MTD]. */
const trustArgs = (f: KwFilters): string[] => filterArgs({ ...f, property: null }, { month: true });

const R8_PORTFOLIO_COLS = [
    `"Status", [Data trust status]`,
    `"StatusSort", [Data trust status sort]`,
    `"Reasons", [Data trust reasons]`,
    `"LastLoad", [Last successful load]`,
    `"LoadAgeHours", [Load age (hours)]`,
    `"LastLoadStatus", [Last load status]`,
    `"LastLoadAt", [Last load at]`,
    `"GoldRefreshedAt", [Gold refreshed at]`,
    `"GoldOlder", [Gold older than Silver]`,
    `"SilverDQ", [Silver DQ status]`,
    `"GoldDQ", [Gold DQ status]`,
    `"DQErrors", [DQ errors]`,
    `"DQWarnings", [DQ warnings]`,
    `"DQInfo", [DQ information]`,
    `"OpenIncidents", [Open incidents]`,
    `"LastClosed", [Last closed period]`,
    `"NotClosed", [Properties not closed]`,
    `"UnmappedMTD", [Unmapped amount MTD]`,
    `"SnapshotAt", [Trust snapshot at]`,
];

/** One row per portfolio the user may see (RLS), with the T2 status and its inputs. */
export const r8PortfoliosQuery = (f: KwFilters): string => `EVALUATE
FILTER (
    SUMMARIZECOLUMNS (
        ${["DimPortfolio[PortfolioCode]", "DimPortfolio[PortfolioName]", ...trustArgs(f), ...R8_PORTFOLIO_COLS].join(",\n        ")}
    ),
    NOT ISBLANK ( DimPortfolio[PortfolioCode] ) && DimPortfolio[PortfolioCode] <> "UNKNOWN"
)
ORDER BY DimPortfolio[PortfolioName]`;

/** DQ rules not Passed in the latest run; trust_effect Info (GD-06) is listed but does not change the status. */
export const r8IssuesQuery = (f: KwFilters): string => `EVALUATE
SUMMARIZECOLUMNS (
    ${[
        "DataQualityIssue[portfolio_id]",
        "DataQualityIssue[layer]",
        "DataQualityIssue[rule_id]",
        "DataQualityIssue[check_name]",
        "DataQualityIssue[entity]",
        "DataQualityIssue[trust_effect]",
        "DataQualityIssue[message]",
        ...trustArgs(f),
        `"Results", [DQ rule results]`,
        `"FailedRows", [DQ failed rows]`,
        `"CheckedRows", [DQ checked rows]`,
    ].join(",\n    ")}
)`;

/** Open incidents only (T1: status not Closed and no closed date). */
export const r8IncidentsQuery = (f: KwFilters): string => `EVALUATE
FILTER (
    SUMMARIZECOLUMNS (
        ${[
            "Incident[incident_id]",
            "Incident[portfolio_id]",
            "Incident[opened_date]",
            "Incident[title]",
            "Incident[status]",
            ...trustArgs(f),
            `"Open", [Open incidents]`,
        ].join(",\n        ")}
    ),
    [Open] > 0
)
ORDER BY Incident[opened_date]`;

// ---------------------------------------------------------------- Vacancy outlook (IMP-33, model v6)

/** Model v6 measures, at the anchor month (BR-11), residential only (BR-16), 3 calendar months ahead. */
const VO_RISK_COLS = [
    `"VacancyRisk", [Vacancy risk %]`,
    `"OnNotice", [On notice %]`,
    `"AtRisk", [Units at risk]`,
    `"Notice", [Notice without replacement]`,
    `"ExpiringOnly", [Units at risk (expiring only)]`,
    `"Units", [Units]`,
    `"Rent", [Rent at risk]`,
];
const VO_LEASE_COLS = [
    `"Expiring", [Leases expiring (3 months)]`,
    `"Renewed", [Expiring leases renewed]`,
    `"NotRenewed", [Expiring leases not renewed]`,
    `"NotKnown", [Expiring leases, renewal not known yet]`,
];

export const voTotalsQuery = (f: KwFilters): string =>
    rowQuery(
        [...VO_RISK_COLS, ...VO_LEASE_COLS, `"RenewalSecured", [Renewal secured %]`, `"RenewalNote", [Renewal secured note]`, `"MonthToMonth", [Month-to-month leases]`],
        monthEndArgs(f),
    );

export const voByPropertyQuery = (f: KwFilters): string =>
    byQuery(["DimProperty[PropertyCode]", "DimProperty[PropertyName]"], monthEndArgs(f), VO_RISK_COLS);

export const voByUnitTypeQuery = (f: KwFilters): string => byQuery(["DimUnit[UnitTypeDescription]"], monthEndArgs(f), VO_RISK_COLS);

/** Expiring leases by lease end month. The measures keep only the 3 months after the anchor month. */
export const voByMonthQuery = (f: KwFilters): string => `EVALUATE
FILTER (
    SUMMARIZECOLUMNS (
        ${["DimLease[LeaseEndDate]", ...monthEndArgs(f), ...VO_LEASE_COLS].join(",\n        ")}
    ),
    [Expiring] > 0
)
ORDER BY DimLease[LeaseEndDate]`;

const VO_UNIT_COLS = ["DimProperty[PropertyCode]", "DimUnit[UnitKey]", "DimUnit[UnitCode]", "DimUnit[UnitTypeDescription]"];
const VO_UNIT_MEASURES = [["AtRisk", "[Units at risk]"], ["Notice", "[Notice without replacement]"], ["Rent", "[Rent at risk]"], ["Expiring", "[Leases expiring (3 months)]"]];

/**
 * Units at risk or with an expiring lease, for one property, or for every property in the filters (null, for the export).
 * The measures add 0, so SUMMARIZECOLUMNS would return every property with every unit; the units come from the facts instead.
 */
export function voUnitsQuery(f: KwFilters, property: string | null): string {
    if (!f.month) throw new Error("voUnitsQuery needs a month");
    const month = `TREATAS ( { ${daxDate(f.month)} }, DimMonth[MonthDate] )`;
    const units = (fact: string) => `SUMMARIZE ( ${[fact, ...VO_UNIT_COLS].join(", ")} )`;
    const args = filterArgs({ ...f, property: property ?? f.property }, { month: false });
    return `EVALUATE
FILTER (
    ADDCOLUMNS (
        CALCULATETABLE (
            ${[`DISTINCT ( UNION ( ${units("FactUnitOccupancy")}, ${units("FactLeaseActivity")} ) )`, ...args].join(",\n            ")}
        ),
        ${VO_UNIT_MEASURES.map(([name, m]) => `"${name}", CALCULATE ( ${m}, ${month} )`).join(",\n        ")}
    ),
    [AtRisk] > 0 || [Expiring] > 0
)
ORDER BY DimUnit[UnitCode]`;
}

/**
 * The expiring leases of one property, or of every property in the filters (null). The lease list is read without the month filter (a lease's rows are
 * dated by event month); the month is then applied to the measures, which decide what counts as expiring.
 */
export function voLeasesQuery(f: KwFilters, property: string | null): string {
    if (!f.month) throw new Error("voLeasesQuery needs a month");
    const month = `TREATAS ( { ${daxDate(f.month)} }, DimMonth[MonthDate] )`;
    const at = (m: string) => `CALCULATE ( ${m}, ${month} )`;
    return `EVALUATE
FILTER (
    ADDCOLUMNS (
        CALCULATETABLE (
            SUMMARIZE ( FactLeaseActivity, DimUnit[UnitKey], DimLease[LeaseKey], DimLease[LeaseType], DimLease[LeaseStartDate], DimLease[LeaseEndDate] ),
            ${[
                ...filterArgs({ ...f, property: property ?? f.property }, { month: false }),
                `DimLease[LeaseEndDate] >= ${daxDate(f.month)}`,
                `DimLease[LeaseEndDate] <= EOMONTH ( ${daxDate(f.month)}, 3 )`,
            ].join(",\n            ")}
        ),
        "Expiring", ${at("[Leases expiring (3 months)]")},
        "Renewed", ${at("[Expiring leases renewed]")},
        "NotKnown", ${at("[Expiring leases, renewal not known yet]")}
    ),
    [Expiring] > 0
)`;
}

// ---------------------------------------------------------------- result helpers

export interface TableLike {
    columns: { name: string }[];
    rows: unknown[][];
}

/** Index of a result column; accepts "x", "[x]" and "Table[x]" spellings. */
export function columnIndex(table: TableLike, name: string): number {
    const i = table.columns.findIndex(
        (c) => c.name === name || c.name === `[${name}]` || c.name.endsWith(`[${name}]`),
    );
    if (i < 0) throw new Error(`Column ${name} not in result (${table.columns.map((c) => c.name).join(", ")})`);
    return i;
}

export function numberOrNull(v: unknown): number | null {
    return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Normalise a date cell ("2026-10-01T00:00:00", Date, …) to the yyyy-mm-01 month key. */
export function monthKey(v: unknown): string | null {
    if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-01`;
    if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return `${v.slice(0, 7)}-01`;
    return null;
}

/** Like numberOrNull(row[col]), but null when the engine leaves an all-blank column out of the result. */
export function optional(t: TableLike, row: unknown[], name: string): unknown {
    try {
        return row[columnIndex(t, name)] ?? null;
    } catch {
        return null;
    }
}
