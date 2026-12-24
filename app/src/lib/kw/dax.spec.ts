import { describe, expect, it } from "vitest";
import {
    columnIndex, daxDate, daxString, filterArgs, monthKey, periodMeasure,
    r1Query, r2AccountsQuery, r2LinesQuery, r2NoiQuery, r2SectionsQuery, r3Query, r4Query,
    reportingMonthQuery, type KwFilters, r5ByPropertyQuery, r5ByUnitTypeQuery, r5TotalsQuery,
    r5TrendQuery, r6ByPropertyQuery, r6TotalsQuery, r6TrendQuery, r7ByPropertyQuery, r7ByTenantQuery, r7TotalsQuery, r8IssuesQuery,
} from "./dax";

const base: KwFilters = { portfolio: null, property: null, month: "2026-10-01", period: "YTD" };

describe("DAX literals", () => {
    it("quotes codes, escapes quotes and rejects empty or multi-line values", () => {
        expect(daxString("A")).toBe('"A"');
        expect(daxString('A" ) , EVALUATE x //')).toBe('"A"" ) , EVALUATE x //"');
        expect(() => daxString("")).toThrow();
        expect(() => daxString("a\nb")).toThrow();
    });
    it("turns a month key into DATE()", () => {
        expect(daxDate("2026-10-01")).toBe("DATE ( 2026, 10, 1 )");
        expect(() => daxDate("2026-13-01")).toThrow();
        expect(() => daxDate("2026-10-15")).toThrow();
    });
    it("names the period measure", () => {
        expect(periodMeasure("NOI budget", "T12")).toBe("[NOI budget T12]");
    });
});

describe("shared filters", () => {
    it("adds only the filters that are set", () => {
        expect(filterArgs({ ...base, month: null }, { month: true })).toEqual([]);
        const args = filterArgs({ ...base, portfolio: "A", property: "P01" }, { month: true });
        expect(args).toEqual([
            'TREATAS ( { "A" }, DimPortfolio[PortfolioCode] )',
            'TREATAS ( { "P01" }, DimProperty[PropertyCode] )',
            "TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] )",
        ]);
    });
    it("never filters the month for the reporting-month query", () => {
        const q = reportingMonthQuery({ ...base, portfolio: "B" });
        expect(q).toContain("[Reporting month]");
        expect(q).toContain('DimPortfolio[PortfolioCode]');
        expect(q).not.toContain("DimMonth");
    });
});

describe("R-1 query", () => {
    it("sends no month filter until a month is picked, and anchors on [Reporting month]", () => {
        const q = r1Query({ ...base, month: null });
        expect(q).toContain("VAR _a = CALCULATE ( [Reporting month] )");
        expect(q).not.toContain("TREATAS ( { DATE");
        expect(q).toContain("EDATE ( _a, -13 )");
        expect(q).toContain("TREATAS ( { _a }, DimMonth[MonthDate] )"); // period status at the anchor, not Dec 2027
    });
    it("uses the period measures and the picked month and portfolio", () => {
        const q = r1Query({ ...base, portfolio: "C", period: "T12" });
        for (const m of ["[Total revenue T12]", "[Total revenue budget T12]", "[NOI variance % T12]", "[NOI margin budget T12]",
            "[Total operating expenses favourable flag T12]", "[Unmapped amount T12]", "[Period status]"]) {
            expect(q).toContain(m);
        }
        expect(q).toContain("VAR _a = DATE ( 2026, 10, 1 )");
        expect(q).toContain('CALCULATE ( [NOI T12], TREATAS ( { "C" }, DimPortfolio[PortfolioCode] ), TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] ) )');
        expect(q).toContain('"kpi_noi", _k_noi');
        expect(q).toContain('"NOI", [NOI]');
    });
});

describe("ITD (inception to date, model v8)", () => {
    const itd: KwFilters = { ...base, period: "ITD" };
    it("every page with a period uses the ITD measures, and only the month as anchor", () => {
        const expected: [string, string][] = [
            [r1Query(itd), "[NOI margin budget ITD]"], [r2LinesQuery(itd), "[Actual ITD]"], [r2SectionsQuery(itd), "[Total revenue variance % ITD]"], [r2NoiQuery(itd), "[Unmapped amount ITD]"],
            [r3Query(itd), "[NOI variance ITD]"], [r5TotalsQuery(itd), "[Leased % ITD]"], [r5ByUnitTypeQuery(itd), "[Physical occupancy % ITD]"], [r6ByPropertyQuery(itd), "[Trade-out % (blended) ITD]"],
        ];
        for (const [q, m] of expected) {
            expect(q).toContain(m);
            expect(q).not.toMatch(/ (MTD|YTD|T12)\]/);
        }
    });
    it("the dashboard leaves out last year for ITD and asks for it, NOI margin too, otherwise", () => {
        expect(r1Query(itd)).not.toMatch(/ LY|kpi_\w*Ly/);
        expect(r1Query(base)).toContain("[NOI margin LY YTD]");
        expect(r1Query(base)).toContain("[NOI margin change vs LY YTD]");
    });
    it("the filters read where ITD starts from the model", () => {
        expect(reportingMonthQuery(itd)).toContain('"First month", [First month with actuals]');
    });
    it("Data trust counts rule results with one model measure (BI-03)", () => {
        expect(r8IssuesQuery(base)).toContain('"Results", [DQ rule results]');
        expect(r8IssuesQuery(base)).not.toMatch(/\] \+ \[/);
    });
});

describe("result helpers", () => {
    const t = { columns: [{ name: "DimMonth[MonthDate]" }, { name: "[NOI]" }, { name: "noi" }], rows: [] };
    it("finds columns in any spelling", () => {
        expect(columnIndex(t, "MonthDate")).toBe(0);
        expect(columnIndex(t, "NOI")).toBe(1);
        expect(columnIndex(t, "noi")).toBe(2);
        expect(() => columnIndex(t, "Missing")).toThrow();
    });
    it("normalises dates to month keys", () => {
        expect(monthKey("2026-10-01T00:00:00")).toBe("2026-10-01");
        expect(monthKey(null)).toBeNull();
    });
});

describe("R-2 to R-4 queries", () => {
    it("R-2 lines use the kw_is tree and the period measures", () => {
        const q = r2LinesQuery({ ...base, period: "MTD" });
        expect(q).toContain('TREATAS ( { "kw_is" }, DimAccount[TreeCode] )');
        for (const m of ["[Actual MTD]", "[Budget MTD]", "[Variance MTD]", "[Variance % MTD]", "MIN ( DimAccount[TreeDetailId] )"]) expect(q).toContain(m);
    });
    it("R-2 section totals have no tree filter, so they equal R-1's totals", () => {
        expect(r2SectionsQuery(base)).not.toContain("TreeCode");
        expect(r2NoiQuery(base)).toContain("[NOI variance % YTD]");
        expect(r2NoiQuery(base)).toContain("[Unmapped amount YTD]");
    });
    it("R-2 account drill filters the line", () => {
        const q = r2AccountsQuery(base, "kw_is", "4000");
        expect(q).toContain('TREATAS ( { "4000" }, DimAccount[TreeLineCode] )');
        expect(r2AccountsQuery(base, "UNMAPPED", null)).not.toContain("TreeLineCode");
    });
    it("R-3 ignores the property filter but keeps portfolio and month", () => {
        const q = r3Query({ ...base, portfolio: "A", property: "P01" });
        expect(q).not.toContain("PropertyCode] )");
        expect(q).toContain('{ "A" }');
        expect(q).toContain("[NOI variance YTD]");
    });
    it("R-4 uses a 24-month window and T12 measures", () => {
        const q = r4Query(base);
        expect(q).toContain("EDATE ( DATE ( 2026, 10, 1 ), -24 )");
        expect(q).toContain("[NOI budget T12]");
    });
});

describe("property counts on the dashboard and Trend (BI-03)", () => {
    it("come from the model measure, with nothing counted or calculated in the query", () => {
        for (const f of [base, { ...base, month: "2026-08-01", portfolio: "A", property: "P01" }])
            for (const q of [r1Query(f), r4Query(f)]) {
                expect(q).toContain('"Properties", [Properties reporting]');
                expect(q).not.toMatch(/COUNT|DIVIDE|ABS \(|SUM \(|FactFinancial|\] [-+*/] /);
            }
    });
});

describe("R-5 to R-7 queries", () => {
    it("uses the model's period measures with the month as anchor, no query windows", () => {
        for (const q of [r5TotalsQuery(base), r6TotalsQuery(base), r5ByPropertyQuery(base), r6ByPropertyQuery(base)]) {
            expect(q).toContain("TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] )");
            expect(q).not.toContain("EDATE");
            expect(q).not.toContain("DEFINE");
        }
        expect(r5TotalsQuery({ ...base, period: "T12" })).toContain("[Leased % T12]");
        expect(r6TotalsQuery({ ...base, period: "MTD" })).toContain("[Trade-out % (blended) MTD]");
    });
    it("R-5 uses the occupancy measures by property, unit type and month", () => {
        expect(r5TotalsQuery(base)).toContain("[Physical occupancy % YTD]");
        expect(r5ByPropertyQuery(base)).toContain("DimProperty[PropertyName]");
        expect(r5ByUnitTypeQuery(base)).toContain("DimUnit[UnitTypeDescription]");
        expect(r5TrendQuery(base)).toContain("EDATE ( DATE ( 2026, 10, 1 ), -13 )");
    });
    it("R-6 shows trade-out new, renewal and blended separately, and band exceptions", () => {
        const q = r6TotalsQuery(base);
        for (const m of ["[New leases YTD]", "[Renewals YTD]", "[Trade-out % (new) YTD]", "[Trade-out % (renewal) YTD]", "[Trade-out % (blended) YTD]", "[Trade-out leases (out of band) YTD]"]) expect(q).toContain(m);
        expect(r6ByPropertyQuery(base)).toContain('"BandExceptions"');
        expect(r6TrendQuery(base)).toContain("[Trade-out % (blended)]");
    });
    it("R-7 is always at month end and splits current and former tenants", () => {
        const t = r7TotalsQuery({ ...base, period: "T12" });
        expect(t).not.toContain("DEFINE");
        expect(t).toContain("TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] )");
        expect(t).not.toContain("EDATE");
        for (const m of ["[Prepays balance]", "[Arrears per unit]", "[Total arrears (former tenants)]", "[Arrears over 90 days]"]) expect(t).toContain(m);
        expect(r7ByTenantQuery(base)).toContain("FactArrears[IsCurrentTenant]");
        expect(r7ByPropertyQuery(base)).toContain("[Total arrears (current tenants)]");
    });
});
