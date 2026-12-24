import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import {
    columnIndex,
    monthKey,
    monthsQuery,
    portfoliosQuery,
    propertiesQuery,
    reportingMonthQuery,
    type KwFilters,
    type Period,
} from "@/lib/kw/dax";

export interface Option {
    value: string;
    label: string;
}
export interface PropertyOption extends Option {
    portfolio: string;
}

export type PageId = "R1" | "R2" | "R3" | "R4" | "R5" | "R6" | "R7" | "R8" | "ASK";

interface FiltersContextValue {
    filters: KwFilters;
    /** [Reporting month] for the current portfolio/property (BR-11), yyyy-mm-01. */
    reportingMonth: string | null;
    /** The month the user picked, or null while the app follows the reporting month (R-1 sends no month filter then). */
    pickedMonth: string | null;
    portfolios: Option[];
    properties: PropertyOption[];
    months: Option[];
    listsError: string | undefined;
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
    const base: KwFilters = { portfolio, property, month: null, period };
    const rep = useKwQuery(reportingMonthQuery(base));

    const reportingMonth = useMemo(
        () => (rep.table?.rows[0] ? monthKey(rep.table.rows[0][columnIndex(rep.table, "Reporting month")]) : null),
        [rep.table],
    );

    const portfolios = useMemo<Option[]>(() => {
        const t = pf.table;
        if (!t) return [];
        const c = columnIndex(t, "PortfolioCode"), n = columnIndex(t, "PortfolioName");
        return t.rows.map((r) => ({ value: String(r[c]), label: String(r[n]) }));
    }, [pf.table]);

    const properties = useMemo<PropertyOption[]>(() => {
        const t = pr.table;
        if (!t) return [];
        const p = columnIndex(t, "PortfolioCode"), c = columnIndex(t, "PropertyCode"), n = columnIndex(t, "PropertyName");
        return t.rows.map((r) => ({ portfolio: String(r[p]), value: String(r[c]), label: String(r[n]) }));
    }, [pr.table]);

    const months = useMemo<Option[]>(() => {
        const t = mo.table;
        if (!t) return [];
        const c = columnIndex(t, "MonthDate");
        return t.rows
            .map((r) => monthKey(r[c]))
            .filter((k): k is string => k !== null)
            .map((k) => ({ value: k, label: formatMonth(k) }));
    }, [mo.table]);

    // A month the user picked stays; otherwise follow the reporting month.
    const month = pickedMonth ?? reportingMonth;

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
        pickedMonth,
        portfolios,
        properties,
        months,
        listsError: pf.error ?? pr.error ?? mo.error ?? rep.error,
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
