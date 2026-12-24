import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SimpleTable } from "@/components/kw/simple-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import * as xlsx from "@/lib/kw/export-xlsx";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery: query }));
vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: "A", property: null, month: "2026-10-01", period: "YTD" }, page: "R5", portfolios: [{ value: "A", label: "Portfolio A" }], properties: [] }),
}));

const saved: { name: string; blob: Blob }[] = [];
beforeEach(() => {
    saved.length = 0;
    let last: Blob;
    URL.createObjectURL = vi.fn((b: Blob) => ((last = b), "blob:x"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        saved.push({ name: this.download, blob: last });
    });
});
afterEach(() => vi.restoreAllMocks());

const text = (b: Blob) => new Promise<string>((done) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.readAsText(b);
});
const pick = async (item: string) => {
    render(
        <TooltipProvider>
            <SimpleTable title="By property" columns={[{ key: "n", label: "Property", value: (r: { n: string; v: number }) => r.n }, { key: "v", label: "NOI", kind: "amount", value: (r) => r.v }]} rows={[{ n: "Elm", v: 10.12345 }]} footer={{ n: "Total", v: 20 }} rowKey={(r) => r.n} />
        </TooltipProvider>,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: "Export: By property" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: item }));
};

describe("Export menu", () => {
    it("saves the rows shown, footer included, without a query", async () => {
        await pick("CSV");
        await waitFor(() => expect(saved).toHaveLength(1));
        expect(saved[0].name).toBe("Occupancy_Portfolio-A_YTD_2026-10.csv");
        expect((await text(saved[0].blob)).split("\r\n").slice(1, 4)).toEqual(["Property,NOI", "Elm,10.12345", "Total,20"]);
        expect(query).not.toHaveBeenCalled();
    });
    it("saves an Excel file", async () => {
        await pick("Excel (.xlsx)");
        await waitFor(() => expect(saved).toHaveLength(1));
        expect(saved[0].name).toBe("Occupancy_Portfolio-A_YTD_2026-10.xlsx");
        expect(saved[0].blob.size).toBeGreaterThan(1000);
    });
    it("says so when an export fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(xlsx, "toXlsx").mockRejectedValue(new Error("no"));
        await pick("Excel (.xlsx)");
        expect((await screen.findByRole("alert")).textContent).toContain("Export failed");
        expect(saved).toHaveLength(0);
    });
});
