import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAskContext, type UseAskContextOptions } from "@/hooks/use-ask-context";
import type { PageId } from "@/lib/kw/constants";
import type { KwFilters } from "@/lib/kw/dax";

const mockFilterState = vi.hoisted(() => ({
    filters: {
        portfolio: "CORE",
        property: "P01",
        month: "2026-09-01",
        period: "YTD",
    } as KwFilters,
    page: "R1" as PageId,
    portfolios: [
        { value: "CORE", label: "Core Residential" },
        { value: "VAL", label: "Value-Add" },
    ],
    properties: [
        { portfolio: "CORE", value: "P01", label: "Alder Court" },
        { portfolio: "VAL", value: "P02", label: "Birch Place" },
    ],
    reportingMonth: "2026-10-01" as string | null,
    firstMonth: "2023-12-01" as string | null,
}));

vi.mock("@/lib/kw/filters", () => ({
    useFilters: () => mockFilterState,
}));

describe("useAskContext", () => {
    beforeEach(() => {
        mockFilterState.filters = {
            portfolio: "CORE",
            property: "P01",
            month: "2026-09-01",
            period: "YTD",
        };
        mockFilterState.page = "R1";
        mockFilterState.reportingMonth = "2026-10-01";
        mockFilterState.firstMonth = "2023-12-01";
    });

    it("formats ITD period with firstMonth when available", () => {
        mockFilterState.filters = { ...mockFilterState.filters, period: "ITD" };
        const { result, rerender } = renderHook(() => useAskContext());
        expect(result.current.period).toBe("ITD (from Dec 2023)");

        mockFilterState.firstMonth = null;
        rerender();
        expect(result.current.period).toBe("ITD");
    });

    it("omits property on R-3 Property comparison even when a property filter is set", () => {
        mockFilterState.page = "R3";
        const { result } = renderHook(() => useAskContext({ property: "Alder Court (P01)" }));
        expect(result.current.page).toBe("Property comparison");
        expect(result.current.property).toBeUndefined();
    });

    it("uses Monthly on R-4 Trend and when monthly option is true", () => {
        mockFilterState.page = "R4";
        const { result: trendCtx } = renderHook(() => useAskContext());
        expect(trendCtx.current.period).toBe("Monthly");

        mockFilterState.page = "R1";
        const { result: monthlyCtx } = renderHook(() => useAskContext({ monthly: true }));
        expect(monthlyCtx.current.period).toBe("Monthly");
    });

    it("uses Month end on R-7 Arrears and normalizes 'at month end'", () => {
        mockFilterState.page = "R7";
        const { result: arrearsCtx } = renderHook(() => useAskContext());
        expect(arrearsCtx.current.period).toBe("Month end");

        mockFilterState.page = "R5";
        const { result: unitsCtx } = renderHook(() => useAskContext({ period: "at month end" }));
        expect(unitsCtx.current.period).toBe("Month end");
    });

    it("always uses reportingMonth and forward 3-month period on VO Vacancy outlook", () => {
        mockFilterState.page = "VO";
        mockFilterState.filters = { ...mockFilterState.filters, month: "2026-08-01" };
        mockFilterState.reportingMonth = "2026-10-01";
        const { result } = renderHook(() => useAskContext());
        expect(result.current.month).toBe("2026-10-01");
        expect(result.current.period).toBe("Next 3 months after reporting month");
    });

    it("uses fallbackMonth on R-1 when filters.month is null and omits period on R-8", () => {
        mockFilterState.page = "R1";
        mockFilterState.filters = { ...mockFilterState.filters, month: null };
        const { result, rerender } = renderHook(
            ({ opts }: { opts?: UseAskContextOptions }) => useAskContext(opts),
            { initialProps: { opts: { fallbackMonth: "2026-10-01" } as UseAskContextOptions } },
        );
        expect(result.current.month).toBe("2026-10-01");

        rerender({ opts: { pageId: "R8", fallbackMonth: "2026-10-01" } });
        expect(result.current.period).toBeUndefined();
    });
});
