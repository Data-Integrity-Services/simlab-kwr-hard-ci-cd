import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PageHeader } from "@/components/kw/page-header";
import { TooltipProvider } from "@/components/ui/tooltip";

const state = vi.hoisted(() => ({ month: "2026-10-01" }));
vi.mock("@/lib/kw/filters", () => ({ useFilters: () => ({ filters: { month: state.month }, reportingMonth: "2026-10-01" }) }));

const show = () =>
    render(
        <TooltipProvider>
            <PageHeader title="Arrears" help="Balances at month end." />
        </TooltipProvider>,
    );

describe("PageHeader", () => {
    it("keeps the how-to-read text out of the page until the (i) is used", async () => {
        show();
        expect(screen.queryByText("Balances at month end.")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "How to read: Arrears" }));
        expect((await screen.findByRole("tooltip")).textContent).toContain("Balances at month end.");
    });

    it("opens the (i) on keyboard focus", async () => {
        show();
        fireEvent.focus(screen.getByRole("button", { name: "How to read: Arrears" }));
        expect(await screen.findByRole("tooltip")).toBeTruthy();
    });

    it("marks only months after the reporting month as Preliminary", () => {
        const first = show();
        expect(screen.queryByText("Preliminary")).toBeNull();
        first.unmount();
        state.month = "2026-11-01";
        show();
        expect(screen.getByText("Preliminary")).toBeTruthy();
    });
});
