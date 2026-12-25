import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AskDialog } from "@/components/kw/ask-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AskContext } from "@/lib/kw/ask";
import { clearThread, getChats } from "@/lib/kw/ask-store";

vi.mock("@/lib/rayfin-client", () => ({
    getRayfinClient: () => ({ connectors: { kwagent: { ask: vi.fn() } } }),
}));

const context: AskContext = {
    page: "Portfolio dashboard",
    pageId: "R1",
    kind: "chart",
    card: "NOI by property",
    portfolio: "All portfolios",
    month: "2026-10-01",
};

function renderDialog(preview: ReactNode, outside?: ReactNode) {
    return render(
        <TooltipProvider>
            {outside}
            <AskDialog open onOpenChange={() => {}} title="NOI by property" context={context} preview={preview} />
        </TooltipProvider>,
    );
}

describe("AskDialog preview", () => {
    afterEach(() => {
        getChats().forEach((c) => clearThread(c.key));
    });

    it("does not call an onClick inside the preview, so a click there cannot change the page behind", () => {
        const onBarClick = vi.fn();
        renderDialog(
            <button type="button" onClick={onBarClick}>
                Oak bar
            </button>,
        );

        fireEvent.click(screen.getByRole("button", { name: "Oak bar" }));

        expect(onBarClick).not.toHaveBeenCalled();
    });

    it("control: the same button outside the pop-up still calls its onClick", () => {
        const onBarClick = vi.fn();
        renderDialog(
            <span>Chart only</span>,
            <button type="button" onClick={onBarClick}>
                Oak bar
            </button>,
        );

        fireEvent.click(screen.getByText("Oak bar"));

        expect(onBarClick).toHaveBeenCalledTimes(1);
    });
});
