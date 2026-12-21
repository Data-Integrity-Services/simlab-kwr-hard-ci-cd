import { describe, expect, it } from "vitest";
import { r8IncidentsQuery, r8IssuesQuery, r8PortfoliosQuery } from "./dax";
import { formatAge, formatUtcDateTime, readIncidents, readIssues, readTrust } from "./trust";

// Column shapes as the R-8 queries return them (run once against SM_KW_Portfolio v5); values are synthetic.
const cols = (names: string[]) => names.map((name) => ({ name }));
const f = { portfolio: "A", property: "P1", month: "2026-10-01", period: "YTD" as const };

describe("R-8 queries", () => {
    it("use model measures only, ignore the property filter and keep the portfolio and month", () => {
        const q = r8PortfoliosQuery(f);
        for (const m of ["[Data trust status]", "[Data trust reasons]", "[Load age (hours)]", "[Gold older than Silver]", "[Properties not closed]", "[Unmapped amount MTD]", "[Open incidents]"])
            expect(q).toContain(m);
        expect(q).toContain('TREATAS ( { "A" }, DimPortfolio[PortfolioCode] )');
        expect(q).toContain("TREATAS ( { DATE ( 2026, 10, 1 ) }, DimMonth[MonthDate] )");
        expect(q).not.toContain("DimProperty[PropertyCode]");
        expect(q).toContain('DimPortfolio[PortfolioCode] <> "UNKNOWN"');
        expect(r8IssuesQuery(f)).toContain("DataQualityIssue[trust_effect]");
        expect(r8IncidentsQuery(f)).toContain("[Open] > 0");
    });
});

describe("R-8 readers", () => {
    const trust = {
        columns: cols([
            "DimPortfolio[PortfolioCode]", "DimPortfolio[PortfolioName]", "[Status]", "[StatusSort]", "[Reasons]", "[LastLoad]", "[LoadAgeHours]",
            "[LastLoadStatus]", "[LastLoadAt]", "[GoldRefreshedAt]", "[GoldOlder]", "[SilverDQ]", "[GoldDQ]", "[DQErrors]", "[DQWarnings]", "[DQInfo]",
            "[OpenIncidents]", "[LastClosed]", "[NotClosed]", "[UnmappedMTD]", "[SnapshotAt]",
        ]),
        rows: [
            ["X", "Example", "Amber", 2, "Gold older than Silver", "2026-01-02T03:04:05.000", 1.5, "Silver succeeded", "2026-01-02T03:04:05.000",
                "2026-01-01T00:00:00.000", 1, "Passed", "Passed", 0, 0, 1, 0, "2025-11-01T00:00:00", 2, null, "2026-01-02T04:00:00.000"],
            ["UNKNOWN", "Unknown", null, null, null, null, null, null, null, null, 0, null, null, 0, 0, 0, 0, null, 0, null, null],
        ],
    };
    it("reads one row per real portfolio", () => {
        const r = readTrust(trust);
        expect(r).toHaveLength(1);
        expect(r[0]).toMatchObject({ code: "X", status: "Amber", goldOlder: true, dqInfo: 1, notClosed: 2, unmappedMTD: null, lastClosed: "2025-11-01T00:00:00" });
    });
    it("orders DQ results Failed, Warning, then info", () => {
        const t = {
            columns: cols(["T[portfolio_id]", "T[layer]", "T[rule_id]", "T[check_name]", "T[entity]", "T[trust_effect]", "T[message]", "[Results]", "[FailedRows]", "[CheckedRows]"]),
            rows: [["B", "GOLD", "R2", "c", "e", "Info", null, 1, 5, 50], ["A", "GOLD", "R1", "c", "e", "Warning", "m", 1, 1, 10], ["A", "SILVER", "R0", "c", "e", "Failed", null, 1, 2, 9]],
        };
        expect(readIssues(t).map((r) => r.effect)).toEqual(["Failed", "Warning", "Info"]);
    });
    it("reads incidents and handles none", () => {
        expect(readIncidents(undefined)).toEqual([]);
        const t = { columns: cols(["I[incident_id]", "I[portfolio_id]", "I[opened_date]", "I[title]", "I[status]", "[Open]"]), rows: [["INC-1", "X", "2026-01-01T00:00:00", "t", "Open", 1]] };
        expect(readIncidents(t)[0]).toMatchObject({ id: "INC-1", opened: "2026-01-01T00:00:00" });
    });
});

describe("R-8 formatting", () => {
    it("reads model timestamps as UTC", () => {
        expect(formatUtcDateTime("2026-12-18T08:59:27.677", "en-GB", "UTC")).toBe("18 Dec 2026, 08:59");
        expect(formatUtcDateTime("2026-12-18T08:59:27.677", "en-GB", "Australia/Perth")).toBe("18 Dec 2026, 16:59");
        expect(formatUtcDateTime(null)).toBe("—");
    });
    it("shows the load age in minutes, hours or days", () => {
        expect(formatAge(0.5)).toBe("30 min ago");
        expect(formatAge(1.04)).toBe("1.0 h ago");
        expect(formatAge(60)).toBe("2.5 days ago");
        expect(formatAge(null)).toBe("—");
    });
});
