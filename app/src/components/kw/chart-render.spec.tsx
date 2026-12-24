import { fireEvent, render } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { MonthChart } from "@/components/kw/month-chart";
import { RankBars } from "@/components/kw/rank-bars";
import { StackedBars } from "@/components/kw/stacked-bars";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LEASE_CHART, NOI_SERIES } from "@/lib/kw/chart-data";
import { countTick, moneyTick } from "@/lib/kw/chart-style";
import { formatAmount, formatCount } from "@/lib/kw/format";

vi.mock("@/lib/kw/filters", () => ({ useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-10-01", period: "YTD" }, page: "R5", portfolios: [], properties: [] }) }));

/** Draws the shared charts for real (jsdom has no layout, so every element gets a size). Synthetic numbers only. */
beforeAll(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 800, bottom: 400, width: 800, height: 400, toJSON: () => "" });
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} })); // reduced motion
});
afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});
const draw = (chart: React.ReactElement) => render(<TooltipProvider>{chart}</TooltipProvider>).container;

describe("shared charts draw every value", () => {
    it("ranking: one bar and one name per row, also for repeated names", () => {
        const rows = [{ name: "Oak (p1)", v: -10 }, { name: "Elm", v: 5 }, { name: "Oak (p3)", v: 20 }];
        const c = draw(<RankBars title="T" help="H" rows={rows} value={(r) => r.v} colour={() => "#123456"} columns={[{ label: "Name", value: (r) => r.name }]} tick={moneyTick} tip={(r) => ({ title: r.name, rows: [] })} />);
        for (const r of rows) expect(c.textContent).toContain(r.name.replace(" ", "")); // Recharts writes one tspan per word
        expect(c.querySelectorAll(".recharts-bar-rectangle path")).toHaveLength(3);
    });
    it("ranking: a click picks the clicked row, whatever was hovered before", () => {
        const rows = [{ name: "Elm", v: 5 }, { name: "Oak", v: 20 }, { name: "Ash", v: 8 }];
        const onPick = vi.fn();
        const c = draw(<RankBars title="T" help="H" rows={rows} value={(r) => r.v} colour={() => "#123456"} columns={[{ label: "Name", value: (r) => r.name }]} tick={moneyTick} tip={(r) => ({ title: r.name, rows: [] })} onPick={onPick} />);
        const strips = [...c.querySelectorAll("rect[data-row]")];
        const bars = [...c.querySelectorAll(".recharts-bar-rectangle path")];
        expect(strips.map((s) => s.getAttribute("data-row"))).toEqual(["Elm", "Oak", "Ash"]);
        rows.forEach((_, i) => {
            const top = Number(strips[i].getAttribute("y"));
            const bar = Number(bars[i].getAttribute("y"));
            expect(bar).toBeGreaterThan(top); // the strip lies over its own bar
            expect(bar).toBeLessThan(top + Number(strips[i].getAttribute("height")));
        });
        fireEvent.click(strips[2]); // no hover at all
        fireEvent.mouseMove(strips[0], { clientX: 300, clientY: 20 });
        fireEvent.click(strips[1]); // hovered another row last
        expect(onPick.mock.calls.map(([r]) => r.name)).toEqual(["Ash", "Oak"]);
    });
    it("ranking: no click strips when a row opens nothing", () => {
        const c = draw(<RankBars title="T" help="H" rows={[{ name: "Elm", v: 5 }]} value={(r) => r.v} colour={() => "#123456"} columns={[{ label: "Name", value: (r) => r.name }]} tick={moneyTick} tip={(r) => ({ title: r.name, rows: [] })} />);
        expect(c.querySelector("rect[data-row]")).toBeNull();
    });
    it("stacked bars: one part per series and row, the value written in it", () => {
        const rows = [{ name: "Elm", values: { New: 3, Renewals: 4 } }, { name: "Oak", values: { New: 5, Renewals: null } }];
        for (const layout of ["rows", "columns"] as const) {
            const c = draw(<StackedBars layout={layout} title="T" help="H" rows={rows} series={LEASE_CHART} format={formatCount} kind="count" tick={countTick} labels loading={false} />);
            expect(c.querySelectorAll(".recharts-bar-rectangle path")).toHaveLength(3);
            expect([...c.querySelectorAll(".recharts-label-list text")].map((e) => e.textContent).filter(Boolean).sort()).toEqual(["3", "4", "5"]);
        }
    });
    it("months: area for actual, dashed line for budget, preliminary months shaded", () => {
        const rows = ["2026-09-01", "2026-10-01", "2026-11-01"].map((month, i) => ({ month, preliminary: i === 2, values: { actual: 100 + i, budget: 90 + i } }));
        const chart = (data: typeof rows) => <MonthChart title="T" help="H" rows={data} series={NOI_SERIES} loading={false} minHeight={200} format={formatAmount} kind="amount" tick={moneyTick} />;
        const c = draw(chart(rows));
        expect(c.querySelectorAll(".recharts-area-area")).toHaveLength(1);
        expect(c.querySelector(".recharts-line-curve")?.getAttribute("stroke-dasharray")).toBeTruthy();
        expect(c.querySelectorAll(".recharts-reference-area")).toHaveLength(1);
        expect(c.textContent).toContain("Preliminary months");
        expect(draw(chart(rows.slice(0, 2))).querySelectorAll(".recharts-reference-area")).toHaveLength(0);
    });
});
