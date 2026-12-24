import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SimpleTable } from "@/components/kw/simple-table";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.mock("@/lib/kw/filters", () => ({ useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-10-01", period: "YTD" }, page: "R5", portfolios: [], properties: [] }) }));

describe("card headings", () => {
    it("shows the title only; the text opens from the (i)", async () => {
        render(
            <TooltipProvider>
                <SimpleTable title="By property" help="Lowest physical occupancy first." columns={[{ key: "n", label: "Name", value: (r: string) => r }]} rows={["Elm"]} rowKey={(r) => r} />
            </TooltipProvider>,
        );
        expect(screen.queryByText("Lowest physical occupancy first.")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "About: By property" }));
        expect((await screen.findAllByText("Lowest physical occupancy first.")).length).toBeGreaterThan(0);
    });
});
