import { describe, expect, it } from "vitest";
import { r2AccountsQuery, r2LinesQuery, r2NoiQuery, r2SectionsQuery, type KwFilters, type TableLike } from "./dax";
import { NO_AMOUNTS, differenceBars, priorPeriod, readNoi, waterfallSteps, type StatementLine } from "./statement";

const base: KwFilters = { portfolio: null, property: null, month: "2026-10-01", period: "YTD" };
const line = (description: string, section: StatementLine["section"], a: Partial<StatementLine>): StatementLine => ({ ...NO_AMOUNTS, section, code: description, description, sort: 1, indent: 4, ...a });

describe("same period last year", () => {
    const queries = (f: KwFilters) => [r2LinesQuery(f), r2SectionsQuery(f), r2NoiQuery(f), r2AccountsQuery(f, "kw_is", "4000")];

    it("takes last year and the change from the model's LY measures", () => {
        const lines = r2LinesQuery(base), totals = r2SectionsQuery({ ...base, period: "MTD" }), noi = r2NoiQuery({ ...base, period: "T12" });
        for (const m of ["[Actual LY YTD]", "[Actual change vs LY YTD]", "[Actual change % vs LY YTD]"]) expect(lines).toContain(m);
        for (const m of ["[Total revenue LY MTD]", "[Total revenue change vs LY MTD]", "[Total operating expenses LY MTD]", "[Total operating expenses change % vs LY MTD]", "[Actual LY MTD]"]) expect(totals).toContain(m);
        for (const m of ["[NOI LY T12]", "[NOI change vs LY T12]", "[NOI change % vs LY T12]", "[Properties reporting]", "[Properties reporting LY]", "[First month with actuals]"]) expect(noi).toContain(m);
    });

    it("calculates nothing in the query (BI-03): no arithmetic, no shifted month", () => {
        for (const period of ["MTD", "YTD", "T12"] as const)
            for (const q of queries({ ...base, period })) {
                expect(q).not.toMatch(/DIVIDE|ABS \(|EDATE|DISTINCTCOUNT|SUM \(|\] [-+*/] /);
                expect([...new Set(q.match(/DATE \([^)]*\)/g))]).toEqual(["DATE ( 2026, 10, 1 )"]);
            }
    });

    it("asks for no last year for ITD: the model has no such measures", () => {
        for (const q of queries({ ...base, period: "ITD" })) {
            expect(q).toMatch(/\[(Actual|NOI) ITD\]/);
            expect(q).not.toMatch(/ LY ITD\]|vs LY/);
        }
        expect(priorPeriod("2026-10-01", "ITD")).toBeNull();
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
    it("carries last year and the change from the model, without calculating them", () => {
        const s = waterfallSteps([line("Payroll", "Total operating expenses", { actual: 30, prior: 28, change: 2 })], { ...NO_AMOUNTS, actual: 100, prior: 90, change: 10 }, { ...NO_AMOUNTS, actual: 70 });
        expect(s.map((x) => [x.prior, x.change])).toEqual([[90, 10], [28, 2], [null, null]]);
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
