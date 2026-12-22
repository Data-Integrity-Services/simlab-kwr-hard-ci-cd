// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderVisualToSvg } from "@microsoft/fabric-visuals/headless";
import { varianceBarSpec, varianceBarTable } from "./charts";
import { rankProperties, readProperties } from "./comparison";
import { portfoliosQuery, propertiesQuery } from "./dax";
import { labelRepeatedNames, readPortfolioOptions, readPropertyOptions } from "./names";
import { readRisk } from "./vacancy";

// Synthetic names and numbers only (no model data).
const cols = (names: string[]) => names.map((name) => ({ name }));

describe("filter lists", () => {
    it("hides blank, empty and UNKNOWN portfolios", () => {
        const t = {
            columns: cols(["DimPortfolio[PortfolioCode]", "DimPortfolio[PortfolioName]"]),
            rows: [[null, null], ["", ""], ["UNKNOWN", "Unknown"], ["X", "North"], ["Y", null]],
        };
        expect(readPortfolioOptions(t)).toEqual([{ value: "X", label: "North" }, { value: "Y", label: "Y" }]);
        expect(readPortfolioOptions(undefined)).toEqual([]);
    });

    it("hides the blank and UNKNOWN properties", () => {
        const t = {
            columns: cols(["DimProperty[PortfolioCode]", "DimProperty[PropertyCode]", "DimProperty[PropertyName]"]),
            rows: [[null, null, null], ["UNKNOWN", "UNKNOWN", "Unknown"], ["X", "p1", "Oak"]],
        };
        expect(readPropertyOptions(t)).toEqual([{ portfolio: "X", value: "p1", label: "Oak" }]);
    });

    it("also leaves the blank row out of the queries", () => {
        expect(portfoliosQuery()).toContain("NOT ISBLANK ( DimPortfolio[PortfolioCode] )");
        expect(propertiesQuery()).toContain("NOT ISBLANK ( DimProperty[PropertyCode] )");
    });
});

describe("repeated property names", () => {
    const comparison = {
        columns: cols(["DimProperty[PropertyCode]", "DimProperty[PropertyName]", "[NOI]", "[NOI budget]", "[NOI variance]", "[NOI variance %]", "[NOI margin]"]),
        rows: [["p1", "Oak", 90, 100, -10, -0.1, 0.5], ["p2", "Elm", 105, 100, 5, 0.05, 0.6], ["p3", "Oak", 120, 100, 20, 0.2, 0.7]],
    };

    it("adds the code to repeated names only, without changing the input", () => {
        const rows = [{ code: "p1", name: "Oak" }, { code: "p2", name: "Elm" }, { code: "p3", name: "Oak" }];
        expect(labelRepeatedNames(rows).map((r) => r.name)).toEqual(["Oak (p1)", "Elm", "Oak (p3)"]);
        expect(rows[0].name).toBe("Oak");
    });

    it("Property comparison: table rows and chart keep the two properties apart", async () => {
        const rows = rankProperties(readProperties(comparison), "worst");
        expect(rows.map((r) => r.name)).toEqual(["Oak (p1)", "Elm", "Oak (p3)"]);
        const spec = varianceBarSpec(rows.map((r) => r.name));
        const data = varianceBarTable(rows.map((r) => ({ code: r.code, name: r.name, variance: r.noiVariance })));
        const { svg, diagnostics } = await renderVisualToSvg(spec, { data, width: 600, height: 300 });
        expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
        for (const label of ["Oak (p1)", "Elm", "Oak (p3)"]) expect(svg).toContain(label);
    });

    it("vacancy ranking uses the same labels", () => {
        const t = {
            columns: cols(["DimProperty[PropertyCode]", "DimProperty[PropertyName]", "[VacancyRisk]", "[Units]"]),
            rows: [["p1", "Oak", 0.1, 10], ["p2", "Elm", 0.3, 10], ["p3", "Oak", 0.2, 10]],
        };
        expect(readRisk(t, "PropertyCode", "PropertyName").map((r) => r.name)).toEqual(["Elm", "Oak (p3)", "Oak (p1)"]);
    });
});
