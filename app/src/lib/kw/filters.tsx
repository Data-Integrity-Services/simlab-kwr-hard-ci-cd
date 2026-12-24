import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import {
    columnIndex,
    monthKey,
    monthsQuery,
    optional,
    portfoliosQuery,
    propertiesQuery,
    reportingMonthQuery,
    type KwFilters,
    type Period,
} from "@/lib/kw/dax";
import { PAGE_FILTERS, type PageId } from "@/lib/kw/constants";
import { NO_PERMISSION } from "@/lib/kw/query-error";
import { readPortfolioOptions, readPropertyOptions, type Option, type PropertyOption } from "@/lib/kw/names";


interface FiltersContextValue {
    filters: KwFilters;
    /** [Reporting month] for the current portfolio/property (BR-11), yyyy-mm-01. */
    reportingMonth: string | null;
    /** [First month with actuals] for the current portfolio/property, where ITD starts. */
    firstMonth: string | null;
    /** The month the user picked, or null while the app follows the reporting month (R-1 sends no month filter then). */
    pickedMonth: string | null;
    portfolios: Option[];
    properties: PropertyOption[];
    months: Option[];
    listsError: string | undefined;
    /** The user has no portfolio, or may not open the model at all. */
    noAccess: boolean;
    reportingMonthLoading: boolean;
    noReportingMonth: boolean;
    /** Without the reporting month the pages that wait for it cannot start. */
    reportingMonthFailed: boolean;
    setPortfolio: (code: string | null) => void;
    setProperty: (code: string | null) => void;
    setMonth: (month: string) => void;
    setPeriod: (period: Period) => void;
    page: PageId;
    setPage: (page: PageId) => void;
    /** Set when R-2 was opened from R-3, so R-2 can offer "Back to property comparison". */
    drillFrom: PageId | null;
    /** R-3 -> R-2: filter on the property, keep the current month and period. */
    drillToProperty: (code: string) => void;
    /** R-2 -> R-3: clear the property filter again. */
    backFromDrill: () => void;
}

const FiltersContext = createContext<FiltersContextValue | null>(null);

import { formatMonth } from "@/lib/kw/format";

/**
 * Shared filters (app_plan.md section 5): portfolio, property, month and period, kept
 * while moving between pages. The month follows [Reporting month] until the user picks one.
 */
export function FiltersProvider({ children }: { children: ReactNode }) {
    const [portfolio, setPortfolioState] = useState<string | null>(null);
    const [property, setPropertyState] = useState<string | null>(null);
    const [pickedMonth, setPickedMonth] = useState<string | null>(null);
    const [period, setPeriod] = useState<Period>("YTD");
    const [page, setPageState] = useState<PageId>("R1");
    const [drillFrom, setDrillFrom] = useState<PageId | null>(null);

    const pf = useKwQuery(portfoliosQuery());
    const pr = useKwQuery(propertiesQuery());
    const mo = useKwQuery(monthsQuery());
    const portfolios = useMemo(() => readPortfolioOptions(pf.table), [pf.table]);
    const noAccess = pf.error === NO_PERMISSION || (pf.table !== undefined && !pf.isLoading && !pf.error && portfolios.length === 0);
    // A property chosen on another page must not move the month here while its filter is hidden.
    const base: KwFilters = { portfolio, property: PAGE_FILTERS[page].includes("property") ? property : null, month: null, period };
    const rep = useKwQuery(noAccess ? null : reportingMonthQuery(base));
    const reportingMonthLoading = !noAccess && rep.isLoading;

    const [reportingMonth, firstMonth] = useMemo(() => {
        const row = rep.table?.rows[0];
        return row ? [monthKey(row[columnIndex(rep.table!, "Reporting month")]), monthKey(optional(rep.table!, row, "First month"))] : [null, null];
    }, [rep.table]);
    const noReportingMonth = !noAccess && rep.table !== undefined && !rep.isLoading && !rep.error && reportingMonth === null;

    const properties = useMemo(() => readPropertyOptions(pr.table), [pr.table]);

    const months = useMemo<Option[]>(() => {
        const t = mo.table;
        if (!t) return [];
        const c = columnIndex(t, "MonthDate");
        return t.rows
            .map((r) => monthKey(r[c]))
            .filter((k): k is string => k !== null)
            .map((k) => ({ value: k, label: formatMonth(k) }));
    }, [mo.table]);

    // A month the user picked stays; otherwise follow the reporting month. A page without the Month filter always uses the reporting month.
    const month = (PAGE_FILTERS[page].includes("month") ? pickedMonth : null) ?? reportingMonth;

    const setPortfolio = useCallback((code: string | null) => {
        setPortfolioState(code);
        setPropertyState(null);
        setPickedMonth(null);
    }, []);
    const setProperty = useCallback(
        (code: string | null) => {
            // A property drill (R-3 -> R-2) may name a property outside the chosen portfolio: align it.
            const owner = code ? properties.find((x) => x.value === code)?.portfolio : undefined;
            if (owner) setPortfolioState((current) => (current && current !== owner ? owner : current));
            setPropertyState(code);
            setPickedMonth(null);
        },
        [properties],
    );

    const setPage = useCallback((next: PageId) => {
        setDrillFrom(null);
        setPageState(next);
    }, []);
    const drillToProperty = useCallback(
        (code: string) => {
            const owner = properties.find((x) => x.value === code)?.portfolio;
            if (owner) setPortfolioState((current) => (current && current !== owner ? owner : current));
            setPropertyState(code);
            setPickedMonth(month); // same month as on R-3, even if the property's reporting month differs
            setDrillFrom("R3");
            setPageState("R2");
        },
        [properties, month],
    );
    const backFromDrill = useCallback(() => {
        setPropertyState(null);
        setDrillFrom(null);
        setPageState("R3");
    }, []);

    const value: FiltersContextValue = {
        filters: { portfolio, property, month, period },
        reportingMonth,
        firstMonth,
        pickedMonth,
        portfolios,
        properties,
        months,
        listsError: pf.error ?? pr.error ?? mo.error ?? rep.error,
        noAccess,
        reportingMonthLoading,
        noReportingMonth,
        reportingMonthFailed: rep.error !== undefined,
        setPortfolio,
        setProperty,
        setMonth: setPickedMonth,
        setPeriod,
        page,
        setPage,
        drillFrom,
        drillToProperty,
        backFromDrill,
    };
    return <FiltersContext.Provider value={value}>{children}</FiltersContext.Provider>;
}

export function useFilters(): FiltersContextValue {
    const ctx = useContext(FiltersContext);
    if (!ctx) throw new Error("useFilters must be used inside <FiltersProvider>");
    return ctx;
}
