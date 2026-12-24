import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FilterBar } from "@/components/kw/filter-bar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PageId } from "@/lib/kw/constants";

const state = vi.hoisted(() => ({ page: "R1", period: "YTD" }));
vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({
        filters: { portfolio: null, property: null, month: "2026-10-01", period: state.period },
        reportingMonth: "2026-10-01", firstMonth: "2023-12-01", portfolios: [], properties: [], months: [], page: state.page,
    }),
}));

const show = (page: PageId, period = "YTD") => {
    Object.assign(state, { page, period });
    return render(<TooltipProvider><SidebarProvider><FilterBar /></SidebarProvider></TooltipProvider>);
};
const shown = () => [...["Portfolio", "Property", "Month"].filter((l) => screen.queryByRole("combobox", { name: l })), ...(screen.queryByRole("tablist") ? ["Period"] : [])];

describe("filter bar", () => {
    it.each<[PageId, string[]]>([
        ["R1", ["Portfolio", "Property", "Month", "Period"]], ["R2", ["Portfolio", "Property", "Month", "Period"]], ["R3", ["Portfolio", "Month", "Period"]],
        ["R4", ["Portfolio", "Property", "Month"]], ["R5", ["Portfolio", "Property", "Month", "Period"]], ["R6", ["Portfolio", "Property", "Month", "Period"]],
        ["R7", ["Portfolio", "Property", "Month"]], ["R8", ["Portfolio", "Month"]], ["VO", ["Portfolio", "Property"]],
    ])("page %s shows only the filters it uses", (page, expected) => {
        show(page);
        expect(shown()).toEqual(expected);
    });
    it("offers ITD last and says where it starts", () => {
        show("R1", "ITD");
        expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["MTD", "YTD", "T12", "ITD"]);
        expect(screen.getByText("ITD from Dec 2023")).toBeTruthy();
    });
    it("names the reporting month where the Month filter is hidden", () => {
        show("VO");
        expect(screen.getByText("Reporting month: Oct 2026")).toBeTruthy();
    });
    it("does not mention ITD on a page without a period", () => {
        show("R7", "ITD");
        expect(screen.queryByText(/ITD/)).toBeNull();
    });
});
