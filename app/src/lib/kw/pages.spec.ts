// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderVisualToSvg } from "@microsoft/fabric-visuals/headless";
import type { InteractionEvent } from "@microsoft/fabric-visuals-core";
import { actualVsBudgetSpec, actualVsBudgetTable, varianceBarSpec, varianceBarTable } from "./charts";
import { clickedCode, rankProperties, readProperties } from "./comparison";
import { favourable, readLines, readNoi, readSections } from "./statement";

// Synthetic numbers only (no model data).
const cols = (names: string[]) => names.map((name) => ({ name }));

describe("R-2 statement shaping", () => {
    const lines = {
        columns: cols(["DimAccount[Section]", "DimAccount[TreeLineCode]", "DimAccount[TreeLineDescription]", "[Actual]", "[Budget]", "[Variance]", "[VariancePct]", "[Sort]", "[Indent]"]),
        rows: [
            ["Total operating expenses", "OPX2", "Repairs", 30, 25, 5, 0.2, 20, 4],
            ["Total revenue", "REV2", "Vacancy", -10, -8, -2, -0.25, 2, 6],
            ["Total revenue", "REV1", "Gross rent", 100, 90, 10, 0.111, 1, 4],
            ["Total below the line", "BTL1", "Capex", 5, null, null, null, 30, 4],
            ["", "X", "Not in a section", 1, 1, 0, 0, 99, 4],
        ],
    };
    it("groups lines by section in tree order and drops unknown sections", () => {
        const r = readLines(lines);
        expect(r["Total revenue"].map((l) => l.code)).toEqual(["REV1", "REV2"]);
        expect(r["Total revenue"][1].indent).toBe(6);
        expect(r["Total operating expenses"]).toHaveLength(1);
        expect(r["Total below the line"][0].budget).toBeNull();
    });
    it("reads section totals and NOI", () => {
        const s = readSections({ columns: cols(["DimAccount[Section]", "[Actual]", "[Budget]", "[Variance]", "[VariancePct]"]), rows: [["Total revenue", 90, 82, 8, 0.0976]] });
        expect(s["Total revenue"].actual).toBe(90);
        expect(s["Total below the line"].actual).toBeNull();
        const n = readNoi({ columns: cols(["[Actual]", "[Budget]", "[Variance]", "[VariancePct]", "[Unmapped]"]), rows: [[60, 57, 3, 0.05, 12.5]] });
        expect(n).toMatchObject({ actual: 60, unmapped: 12.5 });
    });
    it("applies the favourable rule per section", () => {
        expect(favourable(10, "higher")).toBe(1);
        expect(favourable(10, "lower")).toBe(-1);
        expect(favourable(-3, "lower")).toBe(1);
        expect(favourable(0.001, "higher")).toBe(0);
        expect(favourable(null, "higher")).toBe(0);
    });
});

describe("R-3 ranking and drill", () => {
    const t = {
        columns: cols(["DimProperty[PropertyCode]", "DimProperty[PropertyName]", "[NOI]", "[NOI budget]", "[NOI variance]", "[NOI variance %]", "[NOI margin]"]),
        rows: [
            ["P1", "Alder", 10, 12, -2, -0.17, 0.5],
            ["P2", "Birch", 20, 10, 10, 1, 0.6],
            ["P3", "Cedar", 5, 20, -15, -0.75, 0.2],
            ["P4", "Dogwood", null, null, null, null, null],
        ],
    };
    it("ranks by variance amount, worst or best first, blanks last", () => {
        const rows = readProperties(t);
        expect(rankProperties(rows, "worst").map((r) => r.code)).toEqual(["P3", "P1", "P2", "P4"]);
        expect(rankProperties(rows, "best").map((r) => r.code)).toEqual(["P2", "P1", "P3", "P4"]);
    });
    it("reads the property code from a bar click", () => {
        const events: InteractionEvent[] = [
            { action: "select", selections: [{ predicates: [{ type: "set", fieldId: "code", values: [{ kind: "value", value: "P3" }] }] }] },
        ];
        expect(clickedCode(events)).toBe("P3");
        expect(clickedCode([{ action: "clear" }])).toBeNull();
    });
    it("renders the variance bars without errors", async () => {
        const rows = rankProperties(readProperties(t), "worst");
        const result = await renderVisualToSvg(varianceBarSpec(rows.map((r) => r.name)), {
            data: varianceBarTable(rows.map((r) => ({ code: r.code, name: r.name, variance: r.noiVariance }))),
            width: 600,
            height: 260,
        });
        expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(result.renderedDataMarkCount).toBeGreaterThan(0);
    });
});

describe("actual vs budget chart (R-1, R-4)", () => {
    const points = Array.from({ length: 24 }, (_, i) => {
        const d = new Date(Date.UTC(2024, 10 + i, 1));
        return { month: d.toISOString().slice(0, 10), actual: 100 + i, budget: 98 + i, preliminary: i >= 22 };
    });
    it("joins the dashed part to the last closed month", () => {
        const t = actualVsBudgetTable(points, "NOI T12", "NOI budget T12");
        // 24 points x 2 series + 1 joining point per series
        expect(t.rows).toHaveLength(50);
        const joins = t.rows.filter((r) => r[3] === "Preliminary" && r[4] === "Closed");
        expect(joins).toHaveLength(2);
        expect(joins[0][0]).toBe(points[21].month);
    });
    it("renders without errors", async () => {
        const result = await renderVisualToSvg(actualVsBudgetSpec("NOI T12", "NOI budget T12", "NOI"), {
            data: actualVsBudgetTable(points, "NOI T12", "NOI budget T12"),
            width: 900,
            height: 320,
        });
        expect(result.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        expect(result.renderedDataMarkCount).toBeGreaterThan(0);
    });
});
