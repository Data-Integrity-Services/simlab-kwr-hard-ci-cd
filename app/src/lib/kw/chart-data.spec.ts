// @vitest-environment node
import { describe, expect, it } from "vitest";
import { monthlyNoi, preliminaryRange, trailingNoi } from "./chart-data";
import { fittedAxis, moneyTick, percentTick, tickLabels } from "./chart-style";
import { readTrend } from "./r1-visuals";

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
    it("trailing 12 months keeps the T12 values", () => {
        const row = { month: months[0], preliminary: false, noiT12: 1200.5, noiBudgetT12: null };
        expect(trailingNoi([row])).toEqual([{ month: months[0], preliminary: false, values: { actual: 1200.5, budget: null } }]);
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
