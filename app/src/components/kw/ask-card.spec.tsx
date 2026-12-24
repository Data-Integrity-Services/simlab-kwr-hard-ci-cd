import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { AskInput, DataAgentAnswer } from "@microsoft/rayfin-connector-fabric-dataagent";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AskCard } from "@/components/kw/ask-card";
import type { AskContext } from "@/lib/kw/ask";

const mockAsk = vi.hoisted(() => vi.fn());
const envState = vi.hoisted(() => ({ dataAgentOn: true }));

vi.mock("@/lib/kw/env", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/kw/env")>();
    return {
        ...actual,
        get dataAgentOn() {
            return envState.dataAgentOn;
        },
    };
});

vi.mock("@/lib/rayfin-client", () => ({
    getRayfinClient: () => ({
        connectors: {
            kwagent: {
                ask: mockAsk,
            },
        },
    }),
}));

const context: AskContext = {
    page: "Portfolio dashboard",
    portfolio: "All portfolios",
    month: "2026-10-01",
    period: "YTD",
    metric: "Total revenue",
    value: "$71.2M",
};

function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
}

describe("AskCard", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        envState.dataAgentOn = true;
    });

    it("opens on Enter, shows the card and AskChat, and closes on Escape", () => {
        render(
            <AskCard title="Total revenue" context={context}>
                <div>$71.2M card preview</div>
            </AskCard>,
        );

        const trigger = screen.getByRole("button", { name: "Open Total revenue and ask about it" });
        fireEvent.keyDown(trigger, { key: "Enter" });

        const dialog = screen.getByRole("dialog");
        expect(within(dialog).getByText("Total revenue")).toBeInTheDocument();
        expect(within(dialog).getByText("$71.2M card preview")).toBeInTheDocument();
        expect(within(dialog).getByRole("textbox", { name: "Ask a question" })).toBeInTheDocument();

        fireEvent.keyDown(dialog, { key: "Escape" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("opens on Space and aborts an in-flight question when closed via the Close button", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        mockAsk.mockImplementation((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        render(
            <AskCard title="Total revenue" context={context}>
                <div>$71.2M card preview</div>
            </AskCard>,
        );

        const trigger = screen.getByRole("button", { name: "Open Total revenue and ask about it" });
        fireEvent.keyDown(trigger, { key: " " });

        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Explain revenue" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

        expect(capturedSignal?.aborted).toBe(false);

        fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(capturedSignal?.aborted).toBe(true);

        await act(async () => {
            deferred.resolve({ text: "Late", content: [{ type: "text", text: "Late" }], isError: false });
            await deferred.promise;
        });
    });

    it("aborts an in-flight question when closed via Escape", async () => {
        const deferred = createDeferred<DataAgentAnswer>();
        let capturedSignal: AbortSignal | undefined;
        mockAsk.mockImplementation((input: AskInput) => {
            capturedSignal = input.signal;
            return deferred.promise;
        });

        render(
            <AskCard title="Total revenue" context={context}>
                <div>$71.2M card preview</div>
            </AskCard>,
        );

        const trigger = screen.getByRole("button", { name: "Open Total revenue and ask about it" });
        fireEvent.click(trigger);

        const dialog = screen.getByRole("dialog");
        const input = within(dialog).getByRole("textbox", { name: "Ask a question" });
        fireEvent.change(input, { target: { value: "Check budget" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));

        expect(capturedSignal?.aborted).toBe(false);

        fireEvent.keyDown(dialog, { key: "Escape" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(capturedSignal?.aborted).toBe(true);

        await act(async () => {
            deferred.resolve({ text: "Late", content: [{ type: "text", text: "Late" }], isError: false });
            await deferred.promise;
        });
    });

    it("renders only children with no trigger or dialog when dataAgentOn is false", () => {
        envState.dataAgentOn = false;
        render(
            <AskCard title="Total revenue" context={context}>
                <div>$71.2M card preview</div>
            </AskCard>,
        );

        const child = screen.getByText("$71.2M card preview");
        expect(child).toBeInTheDocument();
        expect(screen.queryByRole("button")).not.toBeInTheDocument();
        expect(screen.queryByText("Ask")).not.toBeInTheDocument();

        fireEvent.click(child);
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
});
