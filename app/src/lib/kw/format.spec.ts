import { describe, expect, it } from "vitest";
import { formatAmount, formatMoneyShort, formatMonth, formatPercent, formatPoints } from "./format";

describe("format", () => {
    it("shows a margin change in points", () => {
        expect(formatPoints(0.6133311743982792 - 0.607)).toBe("+0.6 pts");
        expect(formatPoints(-0.0126)).toBe("-1.3 pts");
        expect(formatPoints(0.00001)).toBe("0.0 pts");
    });
    it("formats amounts, percentages and months like the model", () => {
        expect(formatAmount(162520065.62)).toBe("$162,520,065.62");
        expect(formatAmount(-9178853.25)).toBe("-$9,178,853.25");
        expect(formatAmount(null)).toBe("—");
        expect(formatPercent(0.0134)).toBe("1.3%");
        expect(formatMonth("2026-10-01")).toBe("Oct 2026");
    });
    it("formats short money for KPI cards", () => {
        expect(formatMoneyShort(71234567)).toBe("$71.2M");
        expect(formatMoneyShort(162520065.62)).toBe("$162.5M");
        expect(formatMoneyShort(58823.87)).toBe("$58.8K");
        expect(formatMoneyShort(1350000, { signed: true })).toBe("+$1.4M");
        expect(formatMoneyShort(-2360441.76, { signed: true })).toBe("-$2.4M");
        expect(formatMoneyShort(-200421.5, { signed: true })).toBe("-$200.4K");
        expect(formatMoneyShort(0, { signed: true })).toBe("$0");
        expect(formatMoneyShort(null)).toBe("—");
    });
    it("never shows -0.0%", () => {
        expect(formatPercent(-0.0003)).toBe("0.0%");
        expect(formatPercent(-0.003)).toBe("-0.3%");
    });
});
