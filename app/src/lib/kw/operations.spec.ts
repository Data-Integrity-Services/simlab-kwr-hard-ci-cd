// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderVisualToSvg } from "@microsoft/fabric-visuals/headless";
import { BUCKET_BAR_SPEC, byNameTable, SPARK_SPEC, bucketBarTable, multiLineSpec, multiLineTable, propertyCountChanges, sparkTable } from "./charts";
import { isPlaceholderCode, readByName, readMonths, readRow, sortBy } from "./operations";

// Synthetic numbers only (no model data).
const cols = (names: string[]) => names.map((name) => ({ name }));
const months = (n: number, prelimFrom = n) =>
    Array.from({ length: n }, (_, i) => {
        const d = new Date(Date.UTC(2025, 9 + i, 1));
        return { month: d.toISOString().slice(0, 10), preliminary: i >= prelimFrom };
    });
const svgTexts = (svg: string) => (svg.match(/<text[^>]*>[^<]*<\/text>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, ""));

describe("KPI sparkline", () => {
    it("draws the line only: no axis labels, titles or any other text", async () => {
        const pts = months(13, 11).map((m, i) => ({ ...m, value: 100 + i }));
        const r = await renderVisualToSvg(SPARK_SPEC, { data: sparkTable(pts, "NOI"), width: 240, height: 70 });
        expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(svgTexts(r.svg)).toEqual([]);
        expect(r.renderedDataMarkCount).toBeGreaterThan(0);
    });
    it("marks preliminary months and joins them to the last closed month", () => {
        const pts = months(13, 11).map((m, i) => ({ ...m, value: 100 + i }));
        const t = sparkTable(pts, "NOI");
        expect(t.rows).toHaveLength(14);
        expect(t.rows.filter((r) => r[3] === "Preliminary")).toHaveLength(2);
    });
});

describe("property count changes", () => {
    it("finds the month inactive properties stop reporting", () => {
        const pts = months(13).map((m, i) => ({ month: m.month, properties: i < 8 ? 36 : 34 }));
        expect(propertyCountChanges(pts)).toEqual([{ month: pts[8].month, from: 36, to: 34 }]);
        expect(propertyCountChanges(pts.map((p) => ({ ...p, properties: 34 })))).toEqual([]);
        expect(propertyCountChanges([{ month: "2026-01-01", properties: null }])).toEqual([]);
    });
});

describe("R-5 to R-7 readers", () => {
    it("drops placeholder properties that '+ 0' counts bring in", () => {
        const t = {
            columns: cols(["DimProperty[PropertyCode]", "DimProperty[PropertyName]", "[New]"]),
            rows: [["P1", "Alder", 3], ["UNKNOWN", "Unknown", 0], [null, null, 0]],
        };
        expect(readByName(t, "PropertyCode", "PropertyName", ["New"] as const).map((r) => r.code)).toEqual(["P1"]);
        expect(isPlaceholderCode("")).toBe(true);
    });
    it("reads a totals row and monthly rows", () => {
        expect(readRow({ columns: cols(["[Physical]", "[Leased]"]), rows: [[0.95, 0.93]] }, ["Physical", "Leased"] as const)).toEqual({ Physical: 0.95, Leased: 0.93 });
        const m = readMonths({ columns: cols(["DimMonth[MonthDate]", "[Physical]", "[Period status]"]), rows: [["2026-10-01T00:00:00", 0.95, "Closed"], ["2026-11-01T00:00:00", 0.94, "Preliminary"]] }, ["Physical"] as const);
        expect(m.map((r) => [r.month, r.preliminary])).toEqual([["2026-10-01", false], ["2026-11-01", true]]);
    });
    it("sorts with blanks last", () => {
        const rows = [{ name: "B", v: 2 }, { name: "A", v: null }, { name: "C", v: 1 }];
        expect(sortBy(rows, (r) => r.v, "asc").map((r) => r.name)).toEqual(["C", "B", "A"]);
        expect(sortBy(rows, (r) => r.v, "desc").map((r) => r.name)).toEqual(["B", "C", "A"]);
    });
});

describe("R-5 to R-7 charts render", () => {
    it("multi-line percentages", async () => {
        const labels = ["Physical occupancy %", "Leased %"];
        const pts = months(13, 12).map((m, i) => ({ ...m, values: { [labels[0]]: 0.95 + i / 1000, [labels[1]]: 0.93 + i / 1000 } }));
        const r = await renderVisualToSvg(
            multiLineSpec(labels.map((label, i) => ({ label, colour: i ? "#2a6fdb" : "#22406e" })), "Share"),
            { data: multiLineTable(pts, labels), width: 800, height: 300 },
        );
        expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(r.renderedDataMarkCount).toBeGreaterThan(0);
    });
    it("arrears by age bucket, current vs former", async () => {
        const data = bucketBarTable([
            { tenants: "Current tenants", buckets: [400, 70, 12, 3] },
            { tenants: "Former tenants", buckets: [48, 70, 62, 25] },
        ]);
        expect(data.rows).toHaveLength(8);
        const r = await renderVisualToSvg(BUCKET_BAR_SPEC, { data, width: 600, height: 320 });
        expect(r.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(r.renderedDataMarkCount).toBe(8);
    });
});

describe("charts by name (UI feedback step 4)", () => {
    const series = [{ label: "A", colour: "#22406e" }, { label: "B", colour: "#9fb3d1" }];
    it("keeps two properties with the same name apart", () => {
        const t = { columns: [{ name: "PropertyCode" }, { name: "PropertyName" }, { name: "V" }], rows: [["p1", "Westlake", 1], ["p2", "Westlake", 2], ["p3", "Elm", 3]] };
        expect(readByName(t, "PropertyCode", "PropertyName", ["V"] as const).map((r) => r.name)).toEqual(["Westlake (p1)", "Westlake (p2)", "Elm"]);
    });
    it("writes one row per name and series, blank when a series is missing", () => {
        expect(byNameTable([{ name: "Elm", values: { A: 5 } }], series, "#,0").rows).toEqual([["Elm", "A", 5, 0], ["Elm", "B", null, 1]]);
    });
});
