import { render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useArrears, type TenantRow } from "@/components/kw/arrears/data";
import { ArrearsByAgeTable, ArrearsByPropertyTable } from "@/components/kw/arrears/tables";
import { TooltipProvider } from "@/components/ui/tooltip";

const useKwQuery = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery }));
vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => ({ filters: { portfolio: null, property: null, month: "2026-10-01", period: "YTD" }, page: "R7", portfolios: [], properties: [] }),
}));

const tenant: TenantRow = {
    name: "Current tenants",
    values: { B0_30: 100, B31_60: 50, B61_90: 25, BOver90: 10, TotalArrears: 185, PastDue30: 85 },
};
const total: TenantRow = {
    name: "All tenants",
    values: { B0_30: 120, B31_60: 60, B61_90: 30, BOver90: 15, TotalArrears: 225, PastDue30: 105 },
};

beforeEach(() => {
    useKwQuery.mockReset();
    useKwQuery.mockReturnValue({ table: undefined, isLoading: false, error: undefined });
});

describe("ArrearsByAgeTable", () => {
    it("shows a skeleton while loading even if partial tenant or total rows exist", () => {
        const { container } = render(
            <TooltipProvider>
                <ArrearsByAgeTable tenants={[tenant]} total={undefined} loading />
            </TooltipProvider>,
        );
        expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();
        expect(screen.queryByRole("table")).toBeNull();
    });

    it("omits partial rows and disables Export on error", () => {
        render(
            <TooltipProvider>
                <ArrearsByAgeTable tenants={[tenant]} total={undefined} error="query: totals failed" />
            </TooltipProvider>,
        );
        const button = screen.getByRole("button", { name: "Export: Age buckets" });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("title", "Export is unavailable because loading failed");
        expect(screen.queryByText("0-30 days")).toBeNull();
        expect(screen.queryByText("Total arrears")).toBeNull();
    });

    it("renders rows and enables Export when loaded", () => {
        render(
            <TooltipProvider>
                <ArrearsByAgeTable tenants={[tenant]} total={total} />
            </TooltipProvider>,
        );
        expect(screen.getByRole("button", { name: "Export: Age buckets" })).toBeEnabled();
        expect(screen.getByText("0-30 days")).toBeInTheDocument();
        expect(screen.getByText("Total arrears")).toBeInTheDocument();
    });
});

describe("ArrearsByPropertyTable and useArrears", () => {
    it("forwards loading and error states to SimpleTable", () => {
        const { container, rerender } = render(
            <TooltipProvider>
                <ArrearsByPropertyTable rows={[]} loading />
            </TooltipProvider>,
        );
        expect(container.querySelector('[data-slot="skeleton"]')).not.toBeNull();

        rerender(
            <TooltipProvider>
                <ArrearsByPropertyTable rows={[]} error="query: props failed" />
            </TooltipProvider>,
        );
        const button = screen.getByRole("button", { name: "Export: By property" });
        expect(button).toBeDisabled();
        expect(button).toHaveAttribute("title", "Export is unavailable because loading failed");
    });

    it("keeps tenantsLoading true until totals finish and returns scoped errors", () => {
        useKwQuery.mockImplementation((q: string | null) => {
            if (!q) return { table: undefined, isLoading: false, error: undefined };
            if (q.includes("IsCurrentTenant")) return { table: undefined, isLoading: false, error: undefined };
            if (q.includes("DimProperty")) return { table: undefined, isLoading: false, error: "query: prop err" };
            return { table: undefined, isLoading: true, error: "query: total err" };
        });
        const { result } = renderHook(() => useArrears());
        expect(result.current.tenantsLoading).toBe(true);
        expect(result.current.tenantsError).toBe("query: total err");
        expect(result.current.propertiesError).toBe("query: prop err");
    });
});
