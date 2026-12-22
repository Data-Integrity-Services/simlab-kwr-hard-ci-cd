// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readNoiMonths } from "@/components/kw/trend/data";
import { monthlyNoi, preliminaryRange, propertyBubbles, trailingNoi } from "./chart-data";
import { rankProperties, readProperties } from "./comparison";
import { fittedAxis, moneyTick, percentTick, tickLabels } from "./chart-style";
import { readTrend } from "./r1-visuals";
import { NO_AMOUNTS, differenceBars, readLines, waterfallLinks, waterfallSteps } from "./statement";

/** Every chart draws the values of its query result, unchanged. Synthetic numbers only (no model data). */
const months = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2025, 9 + i, 1)).toISOString().slice(0, 10));
const result = (names: string[], rows: unknown[][]) => ({ columns: names.map((name) => ({ name })), rows });
/** One column of a query result. */
const column = (t: ReturnType<typeof result>, name: string) => t.rows.map((r) => r[t.columns.findIndex((c) => c.name === name)]);

describe("Dashboard charts", () => {
    const t = result(
        ["DimMonth[MonthDate]", "[NOI]", "[NOI budget]", "[Total revenue]", "[Total operating expenses]", "[Period status]"],
        months.map((m, i) => [`${m}T00:00:00`, 100.25 + i * 5, i === 3 ? null : 110.5 + i * 3, 300 + i, 200 - i, i >= 11 ? "Preliminary" : "Closed"]),
    );
    it("NOI vs budget equals the r1 trend query", () => {
        const rows = monthlyNoi(readTrend(t));
        expect(rows.map((r) => r.month)).toEqual(months);
        expect(rows.map((r) => r.values.actual)).toEqual(column(t, "[NOI]"));
        expect(rows.map((r) => r.values.budget)).toEqual(column(t, "[NOI budget]")); // a blank budget stays blank
    });
    it("sparklines equal the r1 trend query", () => {
        const rows = readTrend(t);
        expect(rows.map((r) => r.revenue)).toEqual(column(t, "[Total revenue]"));
        expect(rows.map((r) => r.opex)).toEqual(column(t, "[Total operating expenses]"));
        expect(rows.map((r) => r.noi)).toEqual(column(t, "[NOI]"));
    });
    it("shades the preliminary months from the last closed month", () => {
        expect(preliminaryRange(readTrend(t))).toEqual({ from: months[10], to: months[12] });
        expect(preliminaryRange(readTrend(t).slice(0, 11))).toBeNull();
        expect(preliminaryRange(readTrend(t).slice(11))).toEqual({ from: months[11], to: months[12] });
    });
});

describe("Trend charts", () => {
    const t = result(
        ["DimMonth[MonthDate]", "[NOI]", "[NOI budget]", "[NOI T12]", "[NOI budget T12]", "[Properties]", "[Period status]"],
        months.map((m, i) => [`${m}T00:00:00`, 100.25 + i, 99 + i, i < 2 ? null : 1200.5 + i, 1190 + i, 40, i === 12 ? "Preliminary" : "Closed"]),
    );
    it("both charts equal the r4 query", () => {
        const rows = readNoiMonths(t);
        expect(trailingNoi(rows).map((r) => r.values.actual)).toEqual(column(t, "[NOI T12]"));
        expect(trailingNoi(rows).map((r) => r.values.budget)).toEqual(column(t, "[NOI budget T12]"));
        expect(monthlyNoi(rows).map((r) => r.values.actual)).toEqual(column(t, "[NOI]"));
        expect(monthlyNoi(rows).map((r) => r.values.budget)).toEqual(column(t, "[NOI budget]"));
        expect(preliminaryRange(monthlyNoi(rows))).toEqual({ from: months[11], to: months[12] });
    });
});

describe("Income statement charts", () => {
    const lines = result(
        ["DimAccount[Section]", "DimAccount[TreeLineCode]", "DimAccount[TreeLineDescription]", "[Actual]", "[Budget]", "[Variance]", "[VariancePct]", "[Sort]", "[Indent]"],
        [
            ["Total revenue", "R1", "Rent", 100.5, 90, 10.5, 0.1167, 1, 4],
            ["Total operating expenses", "O1", "Payroll", 30.25, 25, 5.25, 0.21, 2, 4],
            ["Total operating expenses", "O2", "Repairs", 10, 12, -2, -0.1667, 3, 4],
            ["Total below the line", "B1", "Debt service", 9, 8, 1, 0.125, 4, 4],
        ],
    );
    const amounts = (actual: number) => ({ ...NO_AMOUNTS, actual });
    it("waterfall amounts equal the statement query, and each connector joins two bars", () => {
        const steps = waterfallSteps(readLines(lines)["Total operating expenses"], amounts(100.5), amounts(60.25));
        expect(steps.map((s) => s.amount)).toEqual([100.5, 30.25, 10, 60.25]);
        const links = waterfallLinks(steps);
        expect(links.map((l) => l.level)).toEqual([100.5, 70.25, 60.25]);
        links.forEach((l, i) => {
            expect(steps[i].range).toContain(l.level);
            expect(steps[i + 1].range).toContain(l.level);
        });
    });
    it("variance bars equal the model variance; below the line is left out (BR-10)", () => {
        const bars = differenceBars(readLines(lines), "budget");
        expect(bars.map((b) => b.label)).toEqual(["Rent", "Payroll", "Repairs"]);
        expect(bars.map((b) => b.value)).toEqual(column(lines, "[Variance]").slice(0, 3));
        expect(bars.map((b) => b.favourable)).toEqual([1, -1, 1]);
    });
});

describe("Property comparison charts", () => {
    const t = result(
        ["DimProperty[PropertyCode]", "DimProperty[PropertyName]", "[NOI]", "[NOI budget]", "[NOI variance]", "[NOI variance %]", "[NOI margin]"],
        [
            ["P1", "Alder", 10.5, 12, -1.5, -0.125, 0.5],
            ["P2", "Birch", 20, 10, 10, 1, 0.6],
            ["P3", "Cedar", -5, 20, -25, -1.25, -0.2],
            ["P4", "Dogwood", 7, null, null, null, 0.4],
        ],
    );
    it("bubbles equal the r3 query; without a budget there is no bubble", () => {
        const { bubbles, left } = propertyBubbles(readProperties(t));
        expect(left).toBe(1);
        for (const [i, code] of ["P1", "P2", "P3"].entries()) {
            const b = bubbles.find((x) => x.code === code)!;
            expect([b.noi, b.noiVariancePct, b.noiMargin]).toEqual([t.rows[i][2], t.rows[i][5], t.rows[i][6]]);
        }
        expect(bubbles.map((b) => b.size)).toEqual([20, 10.5, 0]);
    });
    it("ranking bars equal the r3 query, in rank order", () => {
        expect(rankProperties(readProperties(t), "worst").map((r) => r.noiVariance)).toEqual([-25, -1.5, 10, null]);
    });
});

describe("shared axis", () => {
    it("uses round ticks around the values, with labels that differ", () => {
        const a = fittedAxis([10_210_000, 10_830_000, null]);
        expect(a.ticks).toEqual([10_200_000, 10_400_000, 10_600_000, 10_800_000, 11_000_000]);
        expect(a.ticks.map(tickLabels(a.ticks, moneyTick))).toEqual(["$10.2M", "$10.4M", "$10.6M", "$10.8M", "$11.0M"]);
        const p = fittedAxis([0.924, 0.956]);
        expect(p.ticks.map(tickLabels(p.ticks, percentTick))).toEqual(["92%", "93%", "94%", "95%", "96%"]);
    });
    it("can start at zero, and copes with one value or none", () => {
        expect(fittedAxis([40, 95], { zero: true }).domain).toEqual([0, 100]);
        expect(fittedAxis([5]).domain[0]).toBeLessThan(5);
        expect(fittedAxis([null]).domain).toEqual([0, 1]);
    });
});
