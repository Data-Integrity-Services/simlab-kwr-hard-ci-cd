import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BRAND, applyBrand } from "./brand";

const css = readFileSync("src/global.css", "utf8");

describe("brand", () => {
    it("sets every colour that global.css uses", () => {
        const root = document.createElement("div");
        applyBrand(root);
        const used = [...new Set([...css.matchAll(/var\(--brand-([a-z-]+)\)/g)].map((m) => m[1]))];
        expect(used.length).toBeGreaterThan(8);
        for (const name of used) expect(root.style.getPropertyValue(`--brand-${name}`), name).toMatch(/^#[0-9a-f]{6}$/);
    });

    it("is the only place with the brand colours", () => {
        for (const hex of Object.values(BRAND.colours)) expect(css, hex).not.toContain(hex);
    });
});
