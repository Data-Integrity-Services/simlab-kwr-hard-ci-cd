import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExportMenu } from "@/components/kw/export-menu";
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
        expect(saved[0].name).toBe("Occupancy_By-property_Portfolio-A_YTD_2026-10.csv");
        expect((await text(saved[0].blob)).split("\r\n").slice(1, 4)).toEqual(["Property,NOI", "Elm,10.12345", "Total,20"]);
        expect(query).not.toHaveBeenCalled();
    });
    it("saves an Excel file", async () => {
        await pick("Excel (.xlsx)");
        await waitFor(() => expect(saved).toHaveLength(1));
        expect(saved[0].name).toBe("Occupancy_By-property_Portfolio-A_YTD_2026-10.xlsx");
        expect(saved[0].blob.size).toBeGreaterThan(1000);
    });
    it("says so when an export fails", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {});
        vi.spyOn(xlsx, "toXlsx").mockRejectedValue(new Error("no"));
        await pick("Excel (.xlsx)");
        expect((await screen.findByRole("alert")).textContent).toContain("Export failed");
        expect(saved).toHaveLength(0);
    });
    it("is visible, disabled, with a descriptive title for loading, error, and empty states", () => {
        const table = () => ({ columns: [{ label: "Property", kind: "text" as const }], rows: [["Elm"]] });
        const { rerender } = render(<ExportMenu title="By property" data={table} loading />);
        const button = () => screen.getByRole("button", { name: "Export: By property" });
        expect(button()).toBeVisible();
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "Export is unavailable while data is loading");

        rerender(<ExportMenu title="By property" data={table} error="query: failed" />);
        expect(button()).toBeVisible();
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "Export is unavailable because loading failed");

        rerender(<ExportMenu title="By property" data={table} empty />);
        expect(button()).toBeVisible();
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "No rows to export");
    });
    it("never saves a 0-row header-only file even if triggered programmatically", async () => {
        render(<ExportMenu title="By property" data={() => ({ columns: [{ label: "Property", kind: "text" }], rows: [] })} />);
        fireEvent.keyDown(screen.getByRole("button", { name: "Export: By property" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "CSV" }));
        fireEvent.keyDown(screen.getByRole("button", { name: "Export: By property" }), { key: "Enter" });
        fireEvent.click(await screen.findByRole("menuitem", { name: "Excel (.xlsx)" }));
        expect(saved).toHaveLength(0);
    });
});

describe("SimpleTable loading and export state", () => {
    const columns = [{ key: "n", label: "Property", value: (r: { n: string }) => r.n }];
    it("renders a skeleton without a table while loading", () => {
        const { container } = render(
            <TooltipProvider>
                <SimpleTable title="By property" columns={columns} rows={[]} rowKey={(r) => r.n} loading />
            </TooltipProvider>,
        );
        expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
    });
    it("disables Export on error or empty rows", () => {
        const { rerender } = render(
            <TooltipProvider>
                <SimpleTable title="By property" columns={columns} rows={[{ n: "Elm" }]} rowKey={(r) => r.n} error="query: failed" />
            </TooltipProvider>,
        );
        const button = () => screen.getByRole("button", { name: "Export: By property" });
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "Export is unavailable because loading failed");

        rerender(
            <TooltipProvider>
                <SimpleTable title="By property" columns={columns} rows={[]} rowKey={(r) => r.n} />
            </TooltipProvider>,
        );
        expect(button()).toBeDisabled();
        expect(button()).toHaveAttribute("title", "No rows to export");
    });
});
