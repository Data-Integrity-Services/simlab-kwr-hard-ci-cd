import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FiltersProvider, useFilters } from "@/lib/kw/filters";

const REPORTING = { columns: [{ name: "[Reporting month]" }, { name: "[First month]" }], rows: [["2026-10-01T00:00:00", "2023-12-01T00:00:00"]] };
vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery: (q: string) => ({ table: q.includes("[Reporting month]") ? REPORTING : undefined, isLoading: false, error: undefined }) }));

describe("month filter", () => {
    it("Vacancy outlook always uses the reporting month; the month picked elsewhere is kept for the other pages", () => {
        const { result } = renderHook(useFilters, { wrapper: FiltersProvider });
        act(() => result.current.setMonth("2026-08-01"));
        expect(result.current.filters.month).toBe("2026-08-01");
        act(() => result.current.setPage("VO"));
        expect(result.current.filters.month).toBe("2026-10-01");
        act(() => result.current.setPage("R7"));
        expect(result.current.filters.month).toBe("2026-08-01");
    });
});
