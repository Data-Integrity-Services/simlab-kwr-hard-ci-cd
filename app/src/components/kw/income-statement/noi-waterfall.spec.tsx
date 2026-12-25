import { render } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NoiWaterfall } from "@/components/kw/income-statement/noi-waterfall";
import { TooltipProvider } from "@/components/ui/tooltip";
import { NO_AMOUNTS, type StatementLine } from "@/lib/kw/statement";

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-10-01", period: "YTD" }, page: "R2", portfolios: [], properties: [] }),
}));

beforeAll(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, toJSON: () => "" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

const opexLine = (code: string, description: string, actual: number, sort: number): StatementLine => ({
    ...NO_AMOUNTS,
    section: "Total operating expenses",
    code,
    description,
    sort,
    indent: 4,
    actual,
});

describe("NoiWaterfall", () => {
    it("formats positive, negative credit, and sub-dollar opex labels without double or zero signs", () => {
        const lines = {
            "Total revenue": [],
            "Total operating expenses": [
                opexLine("O1", "Payroll", 30_000, 1),
                opexLine("O2", "Rebates", -5_000, 2),
                opexLine("O3", "Rounding", 0.2, 3),
            ],
            "Total below the line": [],
        };
        const totals = {
            "Total revenue": { ...NO_AMOUNTS, actual: 100_000 },
            "Total operating expenses": { ...NO_AMOUNTS, actual: 25_000.2 },
            "Total below the line": NO_AMOUNTS,
        };
        const noi = { ...NO_AMOUNTS, actual: 74_999.8, unmapped: null, properties: null, priorProperties: null, firstMonth: null };
        const { container } = render(
            <TooltipProvider>
                <NoiWaterfall prior={null} hasPrior={false} lines={lines} totals={totals} noi={noi} isLoading={false} error={undefined} />
            </TooltipProvider>,
        );
        const labels = [...container.querySelectorAll(".recharts-label-list text")].map((e) => e.textContent);
        expect(labels).toContain("-$30.0K");
        expect(labels).toContain("+$5.0K");
        expect(labels).toContain("$0");
        expect(container.textContent).not.toContain("--$");
        expect(container.textContent).not.toContain("-$0");
    });
});
