import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LeasesByMonthChart } from "@/components/kw/leasing/lease-count-charts";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { MonthRow } from "@/lib/kw/operations";

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-11-01", period: "YTD" }, page: "R6", portfolios: [], properties: [] }),
}));

const saved: { name: string; blob: Blob }[] = [];

beforeAll(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, toJSON: () => "" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

beforeEach(() => {
    saved.length = 0;
    let last: Blob;
    URL.createObjectURL = vi.fn((b: Blob) => ((last = b), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        saved.push({ name: this.download, blob: last });
    });
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, toJSON: () => "" });
});

const readBlob = (b: Blob) =>
    new Promise<string>((done) => {
        const r = new FileReader();
        r.onload = () => done(String(r.result));
        r.readAsText(b);
    });

const makeTrend = (prelimCount: number, total = 4): MonthRow<"New" | "Renewals">[] =>
    Array.from({ length: total }, (_, i) => ({
        month: new Date(Date.UTC(2026, 7 + i, 1)).toISOString().slice(0, 10),
        preliminary: i >= total - prelimCount,
        values: { New: 10 + i, Renewals: 20 + i },
    }));

const draw = (trend: MonthRow<"New" | "Renewals">[]) =>
    render(
        <TooltipProvider>
            <LeasesByMonthChart trend={trend} loading={false} />
        </TooltipProvider>,
    ).container;

describe("LeasesByMonthChart", () => {
    it("shades 1 preliminary month with positive width and shows the legend", () => {
        const c = draw(makeTrend(1));
        const rects = c.querySelectorAll(".recharts-reference-area-rect");
        expect(rects).toHaveLength(1);
        expect(Number(rects[0].getAttribute("width"))).toBeGreaterThan(0);
        expect(c.textContent).toContain("Preliminary months");
    });

    it("shades a single-bar preliminary dataset with positive width", () => {
        const c = draw(makeTrend(1, 1));
        const rects = c.querySelectorAll(".recharts-reference-area-rect");
        expect(rects).toHaveLength(1);
        expect(Number(rects[0].getAttribute("width"))).toBeGreaterThan(0);
        expect(c.textContent).toContain("Preliminary months");
    });

    it("shades 2 preliminary months with positive width and shows the legend", () => {
        const c = draw(makeTrend(2));
        const rects = c.querySelectorAll(".recharts-reference-area-rect");
        expect(rects).toHaveLength(1);
        expect(Number(rects[0].getAttribute("width"))).toBeGreaterThan(0);
        expect(c.textContent).toContain("Preliminary months");
    });

    it("omits shading and legend when there are 0 preliminary months", () => {
        const c = draw(makeTrend(0));
        expect(c.querySelectorAll(".recharts-reference-area")).toHaveLength(0);
        expect(c.textContent).not.toContain("Preliminary months");
    });

    it("exports Preliminary column with Yes and No in CSV", async () => {
        draw(makeTrend(1, 3));
        fireEvent.keyDown(screen.getByRole("button", { name: "Export: New leases and renewals, last 13 months" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "CSV" }));
        await waitFor(() => expect(saved).toHaveLength(1));
        const lines = (await readBlob(saved[0].blob)).split("\r\n").filter(Boolean);
        expect(lines[1]).toBe("Month,New leases,Renewals,Preliminary");
        expect(lines.slice(2)).toEqual([
            "2026-08-01,10,20,No",
            "2026-09-01,11,21,No",
            "2026-10-01,12,22,Yes",
        ]);
    });
});
