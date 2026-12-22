// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderVisualToSvg } from "@microsoft/fabric-visuals/headless";
import { voByMonthQuery, voByPropertyQuery, voLeasesQuery, voTotalsQuery, voUnitsQuery, type KwFilters } from "./dax";
import { expiringSpec, expiringTable, monthsAfter, noticeBand, noticeText, readExpiring, readLeases, readRisk, readTotals, riskBarSpec, riskBarTable } from "./vacancy";

// Synthetic numbers only (no model data).
const cols = (names: string[]) => names.map((name) => ({ name }));
const base: KwFilters = { portfolio: null, property: null, month: "2026-10-01", period: "YTD" };

describe("Vacancy outlook queries (IMP-33)", () => {
    it("reads model measures only and sets the month as anchor", () => {
        for (const q of [voTotalsQuery(base), voByPropertyQuery(base), voByMonthQuery(base), voUnitsQuery(base, "P1")]) {
            expect(q).toContain("TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] )");
            expect(q).not.toContain("DEFINE");
        }
        for (const m of ["[Vacancy risk %]", "[On notice %]", "[Units at risk]", "[Rent at risk]", "[Renewal secured %]", "[Renewal secured note]", "[Month-to-month leases]"])
            expect(voTotalsQuery(base)).toContain(m);
    });
    it("lists the leases of the clicked property, with the month applied to the measures only", () => {
        const q = voLeasesQuery({ ...base, portfolio: "A" }, "P1");
        expect(q).toContain('TREATAS ( { "P1" }, DimProperty[PropertyCode] )');
        expect(q).toContain("CALCULATE ( [Expiring leases renewed], TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] ) )");
        expect(() => voLeasesQuery({ ...base, month: null }, "P1")).toThrow();
    });
});

describe("Vacancy outlook limits and readers", () => {
    it("is red above 7%, amber above 5.5%, on the exact limits", () => {
        expect([0.0701, 0.07, 0.0551, 0.055, 0, null].map(noticeBand)).toEqual(["red", "amber", "amber", "none", "none", "none"]);
    });
    it("explains on notice, month-to-month and how complete renewals are in the tooltip", () => {
        const text = noticeText({ onNotice: 0.048, monthToMonth: 327, renewalNote: "known to Dec 2026" });
        expect(text).toContain("On notice: 4.8% of units");
        expect(text).toContain("Month-to-month leases: 327");
        expect(text).toContain("Renewals are known to Dec 2026");
        expect(noticeText({ onNotice: 0.05, monthToMonth: 1, renewalNote: null })).toContain("what was recorded later");
    });
    it("looks 3 calendar months ahead, across the year end", () => {
        expect(monthsAfter("2026-10-01")).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"]);
    });
    it("reads 'not known yet' when the renewal % column is blank or missing", () => {
        const t = { columns: cols(["[VacancyRisk]", "[Units]", "[RenewalNote]"]), rows: [[0.2, 100, "not known yet"]] };
        expect(readTotals(t)).toMatchObject({ vacancyRisk: 0.2, renewalSecured: null, renewalNote: "not known yet" });
    });
    const risk = {
        columns: cols(["DimProperty[PropertyCode]", "DimProperty[PropertyName]", "[VacancyRisk]", "[OnNotice]", "[AtRisk]", "[Notice]", "[ExpiringOnly]", "[Units]", "[Rent]"]),
        rows: [
            ["P1", "Alder", 0.1, 0.02, 10, 2, 8, 100, 1000],
            ["P2", "Birch", 0.2, 0.08, 20, 8, 12, 100, 2000],
            ["P3", "Alder", 0.15, 0.06, 15, 6, 9, 100, 1500],
            ["UNKNOWN", "Unknown", null, null, 0, 0, 0, null, 0],
        ],
    };
    it("ranks highest first, drops rows without units and keeps repeated names apart", () => {
        expect(readRisk(risk, "PropertyCode", "PropertyName").map((r) => r.name)).toEqual(["Birch", "Alder (P3)", "Alder (P1)"]);
    });
    const months = {
        columns: cols(["DimLease[LeaseEndDate]", "[Expiring]", "[Renewed]", "[NotRenewed]", "[NotKnown]"]),
        rows: [
            ["2026-11-30T00:00:00", 5, 3, 2, 0],
            ["2027-01-31T00:00:00", 4, 0, 0, 4],
        ],
    };
    it("always gives 3 months", () => {
        const r = readExpiring(months, "2026-10-01");
        expect(r.map((x) => x.counts)).toEqual([
            { Renewed: 3, "Not renewed": 2, "Not known yet": 0 },
            { Renewed: 0, "Not renewed": 0, "Not known yet": 0 },
            { Renewed: 0, "Not renewed": 0, "Not known yet": 4 },
        ]);
    });
    it("joins units and leases, counts rent once per unit and keeps units on notice without an ending lease", () => {
        const units = {
            columns: cols(["DimUnit[UnitKey]", "DimUnit[UnitCode]", "DimUnit[UnitTypeDescription]", "[AtRisk]", "[Notice]", "[Rent]", "[Expiring]"]),
            rows: [
                [1, "101", "Studio", 1, 0, 900, 2],
                [2, "102", "Studio", 0, 0, 0, 1],
                [3, "103", "Studio", 1, 1, 800, 0],
            ],
        };
        const leases = {
            columns: cols(["DimUnit[UnitKey]", "DimLease[LeaseKey]", "DimLease[LeaseStartDate]", "DimLease[LeaseEndDate]", "[Expiring]", "[Renewed]", "[NotKnown]"]),
            rows: [
                [1, 11, "2025-12-01T00:00:00", "2026-11-30T00:00:00", 1, 0, 0],
                [1, 12, "2026-02-01T00:00:00", "2027-01-31T00:00:00", 1, 0, 1],
                [2, 21, "2025-12-01T00:00:00", "2026-11-30T00:00:00", 1, 1, 0],
            ],
        };
        const r = readLeases(units, leases);
        expect(r.map((x) => [x.unit, x.renewal, x.rent])).toEqual([
            ["103", null, 800],
            ["101", "Not renewed", 900],
            ["101", "Not known yet", null],
            ["102", "Renewed", null],
        ]);
    });
    it("renders both chart types without errors", async () => {
        const rows = readRisk(risk, "PropertyCode", "PropertyName");
        const ex = readExpiring(months, "2026-10-01");
        for (const [spec, data] of [
            [riskBarSpec(rows.map((r) => r.name), "Property", true), riskBarTable(rows)],
            [expiringSpec(ex.map((r) => r.month)), expiringTable(ex)],
        ] as const) {
            const result = await renderVisualToSvg(spec, { data, width: 600, height: 300 });
            expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
            expect(result.renderedDataMarkCount).toBeGreaterThan(0);
        }
    });

    it("does not stack the risk bars, so the library's hover layer stays off and a click reaches the bar", () => {
        const spec = riskBarSpec(["A"], "Property", true) as { encoding: { x: { stack?: unknown } } };
        expect(spec.encoding.x.stack).toBeNull();
        expect(riskBarTable([]).columns.map((c) => c.name)).toContain("code");
    });
});
