import { describe, expect, it } from "vitest";
import { lastYear, r2LinesQuery, r2NoiQuery, type KwFilters, type TableLike } from "./dax";
import { NO_AMOUNTS, differenceBars, priorPeriod, readNoi, waterfallSteps, type StatementLine } from "./statement";

const base: KwFilters = { portfolio: null, property: null, month: "2026-10-01", period: "YTD" };
const line = (description: string, section: StatementLine["section"], a: Partial<StatementLine>): StatementLine => ({ ...NO_AMOUNTS, section, code: description, description, sort: 1, indent: 4, ...a });

describe("same period last year", () => {
    it("uses the same model measure with the month filter 12 months back", () => {
        expect(lastYear("[NOI YTD]", "2026-10-01")).toBe("CALCULATE ( [NOI YTD], TREATAS ( { DATE ( 2025, 10, 1 ) }, DimMonth[MonthDate] ) )");
        expect(r2LinesQuery(base)).toContain('"Prior", CALCULATE ( [Actual YTD], TREATAS ( { DATE ( 2025, 10, 1 ) }');
        expect(r2NoiQuery({ ...base, period: "T12" })).toContain('"Prior", CALCULATE ( [NOI T12],');
        expect(() => r2LinesQuery({ ...base, month: null })).toThrow();
    });

    it("gives the window for each period, over a year end too", () => {
        expect(priorPeriod("2026-10-01", "MTD")).toEqual({ start: "2025-10-01", end: "2025-10-01" });
        expect(priorPeriod("2026-10-01", "YTD")).toEqual({ start: "2025-01-01", end: "2025-10-01" });
        expect(priorPeriod("2026-10-01", "T12")).toEqual({ start: "2024-11-01", end: "2025-10-01" });
        expect(priorPeriod("2026-12-01", "T12")).toEqual({ start: "2025-01-01", end: "2025-12-01" });
    });

    it("reads a result without last-year columns as blank, not as an error", () => {
        const t: TableLike = { columns: ["[Actual]", "[Budget]", "[Variance]", "[VariancePct]", "[Unmapped]"].map((name) => ({ name })), rows: [[60, 57, 3, 0.05, 0]] };
        expect(readNoi(t)).toMatchObject({ actual: 60, prior: null, change: null, firstMonth: null });
    });
});

describe("waterfallSteps", () => {
    const opex = [line("Payroll", "Total operating expenses", { actual: 30 }), line("Refund", "Total operating expenses", { actual: -5 }), line("Empty", "Total operating expenses", { actual: null })];
    it("steps down from revenue to NOI, and up for a credit", () => {
        const s = waterfallSteps(opex, { ...NO_AMOUNTS, actual: 100 }, { ...NO_AMOUNTS, actual: 75 });
        expect(s.map((x) => [x.label, x.range])).toEqual([["Total revenue", [0, 100]], ["Payroll", [70, 100]], ["Refund", [70, 75]], ["NOI", [0, 75]]]);
    });
    it("keeps a negative NOI below zero and is empty without data", () => {
        expect(waterfallSteps([], { ...NO_AMOUNTS, actual: 10 }, { ...NO_AMOUNTS, actual: -5 }).at(-1)!.range).toEqual([-5, 0]);
        expect(waterfallSteps([], NO_AMOUNTS, NO_AMOUNTS)).toEqual([]);
    });
});

describe("differenceBars", () => {
    const lines = {
        "Total revenue": [line("Rent", "Total revenue", { actual: 110, budget: 100, variance: 10, prior: 120, change: -10 })],
        "Total operating expenses": [line("Payroll", "Total operating expenses", { actual: 40, budget: 50, variance: -10, prior: 30, change: 10 })],
        "Total below the line": [line("Debt", "Total below the line", { variance: 99, change: 99 })],
    };
    it("colours by effect on NOI, not by sign, and leaves out below the line", () => {
        expect(differenceBars(lines, "budget").map((b) => [b.label, b.value, b.favourable])).toEqual([["Rent", 10, 1], ["Payroll", -10, 1]]);
        expect(differenceBars(lines, "prior").map((b) => [b.label, b.value, b.base, b.favourable])).toEqual([["Rent", -10, 120, -1], ["Payroll", 10, 30, -1]]);
    });
});
