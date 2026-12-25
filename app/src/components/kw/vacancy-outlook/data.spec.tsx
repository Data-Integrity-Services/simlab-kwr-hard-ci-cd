import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePropertyLeases } from "@/components/kw/vacancy-outlook/data";
import type { KwFilters } from "@/lib/kw/dax";

const state = vi.hoisted(() => ({
    filters: { portfolio: null, property: "P1", month: null, period: "YTD" } as KwFilters,
    unitsLoading: false,
    leasesLoading: false,
}));

vi.mock("@/lib/kw/filters", () => ({ useFilters: () => ({ filters: state.filters }) }));
vi.mock("@/hooks/use-kw-query", () => ({
    useKwQuery: (q: string | null) => ({
        table: undefined,
        isLoading: q === null ? false : q.includes("DimUnit[UnitKey]") ? state.unitsLoading : state.leasesLoading,
        error: undefined,
    }),
}));

beforeEach(() => {
    state.filters = { portfolio: null, property: "P1", month: null, period: "YTD" };
    state.unitsLoading = false;
    state.leasesLoading = false;
});

describe("usePropertyLeases", () => {
    it("stays loading while filters.property is set and filters.month is null, then clears once settled", () => {
        const { result, rerender } = renderHook(() => usePropertyLeases([]));
        expect(result.current.propertyName).toBe("P1");
        expect(result.current.isLoading).toBe(true);

        state.filters = { ...state.filters, month: "2026-10-01" };
        state.unitsLoading = true;
        rerender();
        expect(result.current.isLoading).toBe(true);

        state.unitsLoading = false;
        rerender();
        expect(result.current.isLoading).toBe(false);
    });

    it("is not loading when no property is selected", () => {
        state.filters = { ...state.filters, property: null, month: null };
        const { result } = renderHook(() => usePropertyLeases([]));
        expect(result.current.propertyName).toBeNull();
        expect(result.current.isLoading).toBe(false);
    });
});
