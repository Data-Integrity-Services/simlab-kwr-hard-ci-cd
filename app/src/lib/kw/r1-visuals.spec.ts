// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderVisualToSvg } from "@microsoft/fabric-visuals/headless";
import { SPARK_SPEC, TREND_SPEC, readTrend, sparkTable, trendTable } from "./r1-visuals";

// Synthetic numbers only (no model data): 13 months, the last two preliminary.
const months = Array.from({ length: 13 }, (_, i) => {
    const d = new Date(Date.UTC(2025, 9 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
});
const table = {
    columns: ["DimMonth[MonthDate]", "[NOI]", "[NOI budget]", "[Total revenue]", "[Total operating expenses]", "[Period status]"].map((name) => ({ name })),
    rows: months.map((m, i) => [`${m}T00:00:00`, 100 + i * 5, 110 + i * 3, 300 + i, 200 - i, i >= 11 ? "Preliminary" : "Closed"]),
};

describe("R-1 visuals", () => {
    it("reads the trend result", () => {
        const rows = readTrend(table);
        expect(rows).toHaveLength(13);
        expect(rows[0]).toMatchObject({ month: "2025-10-01", noi: 100, noiBudget: 110 });
        expect(rows.filter((r) => r.preliminary)).toHaveLength(2);
    });

    it("renders the NOI vs budget trend without errors", async () => {
        const result = await renderVisualToSvg(TREND_SPEC, { data: trendTable(readTrend(table)), width: 900, height: 320 });
        expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(result.renderedDataMarkCount).toBeGreaterThan(0);
    });

    it("renders a KPI sparkline without errors", async () => {
        const data = sparkTable(readTrend(table), (r) => r.noi, "NOI");
        const result = await renderVisualToSvg(SPARK_SPEC, { data, width: 240, height: 60 });
        expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(result.renderedDataMarkCount).toBeGreaterThan(0);
    });
});
