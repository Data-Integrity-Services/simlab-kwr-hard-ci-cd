import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorCard } from "@/components/kw/error-card";
import { RETRY_DELAY_MS, useKwQuery } from "@/hooks/use-kw-query";
import { clearCachedQueries, configureQueryCache } from "@/lib/query-cache";

const executeQuery = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rayfin-client", () => ({ getRayfinClient: () => ({ connectors: { kwmodel: { executeQuery } } }) }));

const good = (value: number) => ({ status: "success", table: { columns: [{ name: "[v]" }], rows: [[value]] }, requestId: "r" });
const evicted = { status: "error", error: { category: "query", message: "the database was evicted" }, requestId: "r" };

function Page({ query = "Q" }: { query?: string | null }) {
    const q = useKwQuery(query);
    if (q.error) return <ErrorCard message={q.error} />;
    return <p>{q.isLoading ? "Loading" : `value ${String(q.table?.rows[0][0])}`}</p>;
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
    vi.useFakeTimers();
    executeQuery.mockReset();
    clearCachedQueries();
    configureQueryCache({ isCacheableError: () => false }); // as in main.tsx
});
afterEach(() => {
    vi.useRealTimers();
    configureQueryCache({ isCacheableError: undefined });
});

describe("useKwQuery when a query fails", () => {
    it("retries once by itself and never shows the error when that works", async () => {
        executeQuery.mockResolvedValueOnce(evicted).mockResolvedValueOnce(good(7));
        render(<Page />);
        await wait(0);
        expect(screen.getByText("Loading")).toBeTruthy();
        await wait(RETRY_DELAY_MS);
        expect(screen.getByText("value 7")).toBeTruthy();
        expect(executeQuery).toHaveBeenCalledTimes(2);
    });
    it("shows the error after the second failure, and Try again clears it on success", async () => {
        executeQuery.mockResolvedValue(evicted);
        render(<Page />);
        await wait(RETRY_DELAY_MS * 5);
        expect(executeQuery).toHaveBeenCalledTimes(2); // one retry, no more
        expect(screen.getByRole("alert").textContent).toContain("the database was evicted");
        executeQuery.mockResolvedValue(good(9));
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await wait(0);
        expect(screen.getByText("value 9")).toBeTruthy();
        expect(screen.queryByRole("alert")).toBeNull();
    });
    it("shows the error again when Try again fails too", async () => {
        executeQuery.mockRejectedValue(new Error("offline"));
        render(<Page />);
        await wait(RETRY_DELAY_MS);
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await wait(RETRY_DELAY_MS);
        expect(screen.getByRole("alert").textContent).toContain("offline");
        expect(executeQuery).toHaveBeenCalledTimes(4);
    });
    it("Try again runs only the failed queries", async () => {
        executeQuery.mockImplementation(({ query }: { query: string }) => Promise.resolve(query === "BAD" ? evicted : good(1)));
        render(<><Page query="OK" /><Page query="BAD" /></>);
        await wait(RETRY_DELAY_MS);
        executeQuery.mockClear();
        executeQuery.mockResolvedValue(good(2));
        fireEvent.click(screen.getByRole("button", { name: "Try again" }));
        await wait(0);
        expect(executeQuery.mock.calls.map(([a]) => a.query)).toEqual(["BAD"]);
        expect(screen.getByText("value 1")).toBeTruthy();
        expect(screen.getByText("value 2")).toBeTruthy();
    });
    it("asks the model again when the page is opened again after an error", async () => {
        executeQuery.mockResolvedValue(evicted);
        const first = render(<Page />);
        await wait(RETRY_DELAY_MS);
        first.unmount();
        executeQuery.mockResolvedValue(good(3));
        render(<Page />);
        await wait(0);
        expect(screen.getByText("value 3")).toBeTruthy();
    });
    it("does not retry after leaving the page", async () => {
        executeQuery.mockResolvedValue(evicted);
        const page = render(<Page />);
        await wait(0);
        page.unmount();
        await wait(RETRY_DELAY_MS * 2);
        expect(executeQuery).toHaveBeenCalledTimes(1);
    });
    it("shows Loading instead of a stale error when a failed query switches to null and back", async () => {
        executeQuery.mockResolvedValue(evicted);
        const { rerender } = render(<Page query="Q" />);
        await wait(RETRY_DELAY_MS);
        expect(screen.getByRole("alert").textContent).toContain("the database was evicted");

        rerender(<Page query={null} />);
        expect(screen.queryByRole("alert")).toBeNull();

        let resolveNext!: (value: unknown) => void;
        executeQuery.mockImplementation(() => new Promise((r) => { resolveNext = r; }));
        rerender(<Page query="Q" />);
        expect(screen.getByText("Loading")).toBeTruthy();
        expect(screen.queryByRole("alert")).toBeNull();

        await act(async () => {
            resolveNext(good(5));
        });
        expect(screen.getByText("value 5")).toBeTruthy();
    });
});
