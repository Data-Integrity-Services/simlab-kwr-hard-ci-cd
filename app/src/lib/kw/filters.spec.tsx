import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KwQueryState } from "@/hooks/use-kw-query";
import { FiltersProvider, useFilters } from "@/lib/kw/filters";

const REPORTING = { columns: [{ name: "[Reporting month]", dataType: "DateTime" }, { name: "[First month]", dataType: "DateTime" }], rows: [["2026-10-01T00:00:00", "2023-12-01T00:00:00"]] };
const EMPTY_REPORTING = { columns: [{ name: "[Reporting month]", dataType: "DateTime" }, { name: "[First month]", dataType: "DateTime" }], rows: [[null, null]] };
const PORTFOLIOS = { columns: [{ name: "DimPortfolio[PortfolioCode]", dataType: "String" }, { name: "DimPortfolio[PortfolioName]", dataType: "String" }], rows: [["P1", "Harbor"]] };
const EMPTY_PORTFOLIOS = { columns: [{ name: "DimPortfolio[PortfolioCode]", dataType: "String" }, { name: "DimPortfolio[PortfolioName]", dataType: "String" }], rows: [] };

const queryMock = vi.hoisted(() => vi.fn<(q: string | null) => KwQueryState>());
vi.mock("@/hooks/use-kw-query", () => ({ useKwQuery: (q: string | null) => queryMock(q) }));

const idle = (): KwQueryState => ({ table: undefined, isLoading: false, error: undefined });
const isPortfolios = (q: string | null) => Boolean(q?.includes("DimPortfolio[PortfolioCode]") && !q.includes("DimProperty"));
const isReporting = (q: string | null) => Boolean(q?.includes("[Reporting month]"));

beforeEach(() => {
    queryMock.mockClear();
    queryMock.mockImplementation((q) => ({ table: isReporting(q) ? REPORTING : undefined, isLoading: false, error: undefined }));
});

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

describe("access and reporting month states", () => {
    it("sets noAccess when portfolios loaded with 0 rows and skips reportingMonthQuery", () => {
        queryMock.mockImplementation((q) => (isPortfolios(q) ? { table: EMPTY_PORTFOLIOS, isLoading: false, error: undefined } : idle()));
        const { result } = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(result.current.noAccess).toBe(true);
        expect(result.current.reportingMonthLoading).toBe(false);
        expect(result.current.noReportingMonth).toBe(false);
        expect(queryMock.mock.calls.some(([q]) => isReporting(q))).toBe(false);
        expect(queryMock).toHaveBeenCalledWith(null);
    });

    it("keeps noAccess false while portfolios are loading, on error, or when portfolios exist", () => {
        queryMock.mockImplementation((q) => (isPortfolios(q) ? { table: undefined, isLoading: true, error: undefined } : idle()));
        const loading = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(loading.result.current.noAccess).toBe(false);

        queryMock.mockImplementation((q) => (isPortfolios(q) ? { table: EMPTY_PORTFOLIOS, isLoading: false, error: "query: failed" } : idle()));
        const failed = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(failed.result.current.noAccess).toBe(false);

        queryMock.mockImplementation((q) => (isPortfolios(q) ? { table: PORTFOLIOS, isLoading: false, error: undefined } : idle()));
        const populated = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(populated.result.current.noAccess).toBe(false);
    });

    it("sets noReportingMonth only when reporting month loaded with null, not while loading or on error", () => {
        const answer = (rep: KwQueryState) => (q: string | null) =>
            isPortfolios(q) ? { table: PORTFOLIOS, isLoading: false, error: undefined } : isReporting(q) ? rep : idle();

        queryMock.mockImplementation(answer({ table: undefined, isLoading: true, error: undefined }));
        const loading = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(loading.result.current.reportingMonthLoading).toBe(true);
        expect(loading.result.current.noReportingMonth).toBe(false);

        queryMock.mockImplementation(answer({ table: EMPTY_REPORTING, isLoading: false, error: "query: failed" }));
        const failed = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(failed.result.current.reportingMonthLoading).toBe(false);
        expect(failed.result.current.noReportingMonth).toBe(false);

        queryMock.mockImplementation(answer({ table: EMPTY_REPORTING, isLoading: false, error: undefined }));
        const empty = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(empty.result.current.reportingMonthLoading).toBe(false);
        expect(empty.result.current.noReportingMonth).toBe(true);

        queryMock.mockImplementation(answer({ table: REPORTING, isLoading: false, error: undefined }));
        const present = renderHook(useFilters, { wrapper: FiltersProvider });
        expect(present.result.current.reportingMonthLoading).toBe(false);
        expect(present.result.current.noReportingMonth).toBe(false);
    });
});
