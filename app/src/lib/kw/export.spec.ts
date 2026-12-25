// @vitest-environment node
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { lineKey, statementExport } from "@/components/kw/income-statement/statement-export";
import { displayValue, exportDisabledReason, exportTable, fileName, filterLine, toCsv, type ExportColumn, type ExportContext } from "./export";
import { sheetName, sheetNames, toXlsx } from "./export-xlsx";
import { NO_AMOUNTS } from "./statement";

// Synthetic numbers only (no model data).
interface Row { name: string; month: string; noi: number | null; margin: number | null }
const COLUMNS: ExportColumn<Row>[] = [
    { label: "Property", value: (r) => r.name },
    { label: "Month", kind: "month", value: (r) => r.month },
    { label: "NOI", kind: "amount", value: (r) => r.noi },
    { label: "NOI margin", kind: "percent", value: (r) => r.margin },
];
const ROWS: Row[] = [
    { name: 'Oak, "North"', month: "2026-10-01", noi: 1234.56789, margin: 0.61234 },
    { name: "=HYPERLINK(1)", month: "2026-09-01", noi: -5, margin: null },
];
const TABLE = exportTable(COLUMNS, ROWS);
const context: ExportContext = { page: "R5", portfolio: "All portfolios", property: "Oak", month: "2026-10-01", period: "ITD" };

describe("file name and filter line", () => {
    it("is page_portfolio_period_month", () => {
        expect(fileName(context, TABLE, "csv")).toBe("Occupancy_All-portfolios_ITD_2026-10.csv");
        expect(fileName(context, TABLE, "csv", "Occupancy % by property")).toBe("Occupancy_Occupancy-by-property_All-portfolios_ITD_2026-10.csv");
        expect(fileName({ ...context, page: "R3", portfolio: "Portfolio A/B" }, TABLE, "xlsx")).toBe("Property-comparison_Portfolio-A-B_ITD_2026-10.xlsx");
    });
    it("has no period on a page without one, and says so when each month stands on its own", () => {
        expect(fileName({ ...context, page: "R7" }, TABLE, "csv")).toBe("Arrears_All-portfolios_2026-10.csv");
        expect(fileName(context, { ...TABLE, monthly: true }, "csv")).toBe("Occupancy_All-portfolios_Monthly_2026-10.csv");
        expect(filterLine("Trend", context, { ...TABLE, monthly: true })).toContain("Period: each month on its own");
    });
    it("lists only the filters the page uses", () => {
        expect(filterLine("By property", context, TABLE)).toBe("Occupancy | By property | Portfolio: All portfolios | Property: Oak | Month: Oct 2026 | Period: ITD");
        expect(filterLine("Rules", { ...context, page: "R8" }, TABLE)).toBe("Data trust | Rules | Portfolio: All portfolios | Month: Oct 2026");
    });
});

describe("CSV", () => {
    const lines = toCsv("By property", { ...context, property: "Oak, North" }, TABLE).split("\r\n");
    it("has the filters, the column names, then unrounded numbers", () => {
        expect(lines[0].startsWith('\uFEFF"Occupancy | By property |')).toBe(true);
        expect(lines[1]).toBe("Property,Month,NOI,NOI margin");
        expect(lines[2]).toBe('"Oak, ""North""",2026-10-01,1234.56789,0.61234');
    });
    it("does not let text run as a formula, keeps negative numbers and leaves blanks empty", () => {
        expect(lines[3]).toBe("'=HYPERLINK(1),2026-09-01,-5,");
        expect(lines).toHaveLength(5);
    });
    it("prefixes leading whitespace and line breaks before formula signs, and leaves safe text and negative numbers alone", () => {
        const formulaRows: Row[] = [
            { name: " =CMD(...)", month: "2026-10-01", noi: -5, margin: null },
            { name: "  +1", month: "2026-10-01", noi: null, margin: null },
            { name: "\n=HYPERLINK(1)", month: "2026-10-01", noi: null, margin: null },
            { name: "\r\n-1", month: "2026-10-01", noi: null, margin: null },
            { name: "\t@SUM(1)", month: "2026-10-01", noi: null, margin: null },
            { name: " Normal", month: "2026-10-01", noi: -5, margin: null },
        ];
        const body = toCsv("By property", context, exportTable(COLUMNS, formulaRows)).split("\r\nProperty,Month,NOI,NOI margin\r\n")[1];
        expect(body).toBe(
            [
                "' =CMD(...),2026-10-01,-5,",
                "'  +1,2026-10-01,,",
                '"\'\n=HYPERLINK(1)",2026-10-01,,',
                '"\'\r\n-1",2026-10-01,,',
                "'\t@SUM(1),2026-10-01,,",
                " Normal,2026-10-01,-5,",
                "",
            ].join("\r\n"),
        );
    });
});

describe("exportDisabledReason", () => {
    it("returns a descriptive reason for loading, error, and empty states, and null when ready", () => {
        expect(exportDisabledReason({ loading: true, error: true, empty: true })).toBe("Export is unavailable while data is loading");
        expect(exportDisabledReason({ error: "query: failed", empty: true })).toBe("Export is unavailable because loading failed");
        expect(exportDisabledReason({ error: true })).toBe("Export is unavailable because loading failed");
        expect(exportDisabledReason({ empty: true })).toBe("No rows to export");
        expect(exportDisabledReason({})).toBeNull();
    });
});

describe("Excel", () => {
    it("holds the same unrounded numbers, real dates and text that is not a formula", async () => {
        const files = unzipSync(new Uint8Array(await (await toXlsx("By property", context, TABLE)).arrayBuffer()));
        const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
        for (const v of ["1234.56789", "0.61234", "-5", "46296"]) expect(sheet).toContain(`<v>${v}</v>`); // 46296 = 1 Oct 2026
        expect(sheet).not.toContain("<f>");
        const all = Object.values(files).map((f) => strFromU8(f)).join("");
        expect(all).toContain("Occupancy | By property | Portfolio: All portfolios");
        expect(all).toContain("=HYPERLINK(1)");
        expect(strFromU8(files["xl/workbook.xml"])).toContain('name="By property"');
    });
    it("gives a valid sheet name", () => {
        expect(sheetName("Vacancy risk: a/b [x]")).toBe("Vacancy risk a b x");
        expect(sheetName("'   '")).toBe("Export");
        const long = "Physical occupancy % by property and month";
        const names = sheetNames([long, long.toUpperCase(), "Leases"]);
        expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(3);
        expect(Math.max(...names.map((n) => n.length))).toBeLessThanOrEqual(31);
        expect(sheetName("Physical occupancy % by property and month").length).toBeLessThanOrEqual(31);
    });
});

describe("table cells", () => {
    it("show the value in its kind's format", () => {
        expect([displayValue(1234.5, "amount"), displayValue(0.0621, "percent"), displayValue(1234, "count"), displayValue(null, "count"), displayValue("Elm")]).toEqual(["$1,234.50", "6.2%", "1,234", "—", "Elm"]);
    });
});

describe("income statement", () => {
    const amounts = { ...NO_AMOUNTS, actual: 10, budget: 9, prior: 8 };
    const data = {
        lines: { "Total revenue": [{ ...amounts, section: "Total revenue" as const, code: "R1", description: "Rent", sort: 1, indent: 4 }], "Total operating expenses": [], "Total below the line": [] },
        totals: { "Total revenue": amounts, "Total operating expenses": NO_AMOUNTS, "Total below the line": NO_AMOUNTS },
        noi: { ...amounts, unmapped: 1.5, properties: null, priorProperties: null, firstMonth: null },
    };
    it("has every line, the accounts of open lines only, and last year only when it is shown", () => {
        const closed = statementExport({ ...data, hasPrior: false }, new Map());
        expect(closed.rows.map((r) => r[1])).toEqual(["Rent", "Total revenue", "Total operating expenses", "NOI", "Total below the line", "Unmapped accounts"]);
        expect(closed.columns.map((c) => c.label)).not.toContain("Last year");
        const open = statementExport({ ...data, hasPrior: true }, new Map([[lineKey("R1"), [{ ...amounts, code: "4000", description: "Gross rent" }]]]));
        expect(open.rows[1].slice(0, 4)).toEqual(["Revenue", "Rent", "4000 · Gross rent", 10]);
        expect(open.columns.at(-3)!.label).toBe("Last year");
    });
});
