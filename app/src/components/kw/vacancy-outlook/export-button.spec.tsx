import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { strFromU8, unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { VacancyOutlook } from "@/pages/vacancy-outlook";

/** Synthetic numbers only: 2 properties, 100 units. Every block below adds up to TOTALS. */
const RISK = ["VacancyRisk", "OnNotice", "AtRisk", "Notice", "ExpiringOnly", "Units", "Rent"];
const LEASE = ["Expiring", "Renewed", "NotRenewed", "NotKnown"];
const table = (names: string[], rows: unknown[][]) => ({ columns: names.map((name) => ({ name: `[${name}]` })), rows });
const answers = {
    totals: table([...RISK, ...LEASE, "RenewalSecured", "RenewalNote", "MonthToMonth"], [[0.03, 0.01, 3, 1, 2, 100, 2700.75, 4, 1, 2, 1, 0.25, null, 5]]),
    properties: table(["PropertyCode", "PropertyName", ...RISK], [["p1", "Oak", 0.05, 0.025, 2, 1, 1, 40, 1700.5], ["p2", "Elm", 0.0167, 0, 1, 0, 1, 60, 1000.25]]),
    unitTypes: table(["UnitTypeDescription", ...RISK], [["Studio", 0.03, 0.01, 3, 1, 2, 100, 2700.75]]),
    months: table(["LeaseEndDate", ...LEASE], [["2026-11-30T00:00:00", 3, 1, 2, 0], ["2027-01-31T00:00:00", 1, 0, 0, 1]]),
    units: table(["PropertyCode", "UnitKey", "UnitCode", "UnitTypeDescription", "AtRisk", "Notice", "Rent", "Expiring"], [["p1", 1, "101", "Studio", 1, 0, 900.5, 2], ["p1", 2, "102", "Studio", 1, 1, 800, 0], ["p2", 3, "101", "Studio", 1, 0, 1000.25, 1], ["p2", 4, "104", "Studio", 0, 0, 0, 1]]),
    leases: table(["UnitKey", "LeaseKey", "LeaseStartDate", "LeaseEndDate", "Expiring", "Renewed", "NotKnown"], [[1, 11, "2025-12-01T00:00:00", "2026-11-30T00:00:00", 1, 0, 0], [1, 12, "2026-02-01T00:00:00", "2027-01-31T00:00:00", 1, 0, 1], [3, 31, "2025-12-01T00:00:00", "2026-11-30T00:00:00", 1, 0, 0], [4, 41, "2025-12-01T00:00:00", "2026-11-30T00:00:00", 1, 1, 0]]),
};
const answer = (q: string) =>
    q.includes("FactUnitOccupancy") ? answers.units : q.includes("FactLeaseActivity") ? answers.leases : q.includes("RenewalSecured") ? answers.totals
        : q.includes("DimProperty[PropertyCode],") ? answers.properties : q.includes("DimUnit[UnitTypeDescription]") ? answers.unitTypes : answers.months;

const queryOnce = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery: (q: string | null) => ({ table: q ? answer(q) : undefined, isLoading: false, error: undefined }), queryOnce }));
vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: "A", property: null, month: "2026-10-01", period: "YTD" }, reportingMonth: "2026-10-01", page: "VO", portfolios: [{ value: "A", label: "Harbor" }], properties: [] }),
}));

const saved: { name: string; blob: Blob }[] = [];
beforeEach(() => {
    saved.length = 0;
    queryOnce.mockImplementation((q: string) => Promise.resolve(answer(q)));
    let last: Blob;
    URL.createObjectURL = vi.fn((b: Blob) => ((last = b), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        saved.push({ name: this.download, blob: last });
    });
});
afterEach(() => vi.restoreAllMocks());

const bytes = (b: Blob) => new Promise<Uint8Array>((done) => {
    const r = new FileReader();
    r.onload = () => done(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
});
type Cells = (string | number | null)[][];
/** Sheet name -> cells, read back from the saved file. */
async function read(blob: Blob): Promise<Record<string, Cells>> {
    const files = unzipSync(await bytes(blob));
    const xml = (name: string) => new DOMParser().parseFromString(strFromU8(files[name]), "text/xml");
    const texts = [...xml("xl/sharedStrings.xml").getElementsByTagName("si")].map((e) => e.textContent);
    return Object.fromEntries(
        [...xml("xl/workbook.xml").getElementsByTagName("sheet")].map((s, i) => [
            s.getAttribute("name"),
            [...xml(`xl/worksheets/sheet${i + 1}.xml`).getElementsByTagName("row")].map((r) => {
                const out: (string | number | null)[] = [];
                for (const c of r.getElementsByTagName("c")) {
                    const col = [...c.getAttribute("r")!.replace(/\d/g, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
                    const v = c.getElementsByTagName("v")[0]?.textContent;
                    out[col] = v === undefined || v === null ? null : c.getAttribute("t") === "s" ? texts[Number(v)] : Number(v);
                }
                return Array.from(out, (v) => v ?? null);
            }),
        ]),
    );
}
const page = () => render(<TooltipProvider><VacancyOutlook /></TooltipProvider>);
const card = (title: string) => screen.getAllByText(title).map((e) => e.closest("[data-kpi]")).find(Boolean)!.textContent!;
const press = () => fireEvent.click(screen.getByRole("button", { name: "Export to Excel" }));

describe("Vacancy outlook: Export to Excel (IMP-69)", () => {
    it("has a sheet per chart plus the leases, each naming the filters", async () => {
        page();
        press();
        await waitFor(() => expect(saved).toHaveLength(1));
        expect(saved[0].name).toBe("Vacancy-outlook_Harbor_2026-10.xlsx");
        const book = await read(saved[0].blob);
        expect(Object.keys(book)).toEqual(["By property", "Expiring leases by month", "By unit type", "Leases"]);
        for (const rows of Object.values(book)) expect(rows[0][0]).toMatch(/^Vacancy outlook \| .* \| Portfolio: Harbor \| Property: All properties \| Month: Oct 2026$/);
    });
    it("the totals in the file equal the page, and the rows add up to them", async () => {
        page();
        press();
        await waitFor(() => expect(saved).toHaveLength(1));
        const book = await read(saved[0].blob);
        const column = (sheet: string, label: string) => {
            const [, head, ...rows] = book[sheet];
            const i = head.indexOf(label);
            expect(i, `${sheet}: ${label}`).toBeGreaterThanOrEqual(0);
            const sum = rows.slice(0, -1).reduce((s, r) => s + Number(r[i] ?? 0), 0);
            expect(rows.at(-1)![0]).toBe("Total");
            return { sum, total: rows.at(-1)![i] };
        };
        for (const sheet of ["By property", "By unit type"]) {
            expect(column(sheet, "Units at risk")).toEqual({ sum: 3, total: 3 });
            expect(column(sheet, "Residential units")).toEqual({ sum: 100, total: 100 });
            expect(column(sheet, "Rent at risk per month")).toEqual({ sum: 2700.75, total: 2700.75 });
            expect(column(sheet, "Vacancy risk %").total).toBe(0.03);
        }
        expect(column("Leases", "Rent at risk per month")).toEqual({ sum: 2700.75, total: 2700.75 });
        const statuses = ["Renewed", "Not renewed", "Not known yet"].map((s) => column("Expiring leases by month", s));
        expect(statuses.every((s) => s.sum === s.total)).toBe(true);
        // the same figures in the cards on the page
        expect(card("Units at risk")).toContain("3");
        expect(card("Vacancy risk %")).toContain("3 of 100 residential units");
        expect(card("Rent at risk per month")).toContain("$2.7K");
        expect(card("Renewal secured %")).toContain(`${statuses.reduce((s, x) => s + Number(x.total), 0)} leases ending`);
        const units = new Set(book.Leases.slice(2, -1).filter((r) => r[7] === "Yes").map((r) => `${r[0]}|${r[1]}`));
        expect(units.size).toBe(3); // unit 101 exists in both properties
    });
    it("asks for the leases of every property in the filters, and saves nothing when that fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        queryOnce.mockRejectedValue(new Error("no"));
        page();
        press();
        expect((await screen.findByRole("alert")).textContent).toContain("Export failed");
        expect(saved).toHaveLength(0);
        for (const [q] of queryOnce.mock.calls) {
            expect(q).toContain('TREATAS ( { "A" }, DimPortfolio[PortfolioCode] )');
            expect(q).not.toContain("}, DimProperty[PropertyCode]");
        }
    });
    it("keeps the Export menu on every chart", () => {
        page();
        expect(screen.getAllByRole("button", { name: /^Export: / })).toHaveLength(3);
    });
});
