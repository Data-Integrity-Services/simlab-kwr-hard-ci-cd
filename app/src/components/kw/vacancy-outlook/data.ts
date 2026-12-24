import { useMemo, useState } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { voByMonthQuery, voByPropertyQuery, voByUnitTypeQuery, voLeasesQuery, voTotalsQuery, voUnitsQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";
import { monthsAfter, readExpiring, readLeases, readRisk, readTotals } from "@/lib/kw/vacancy";

/** IMP-33 data: totals, risk by property and unit type, and leases ending per month. */
export function useVacancyOutlook() {
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? voTotalsQuery(filters) : null);
    const propQ = useKwQuery(on ? voByPropertyQuery(filters) : null);
    const monthQ = useKwQuery(on ? voByMonthQuery(filters) : null);
    const typeQ = useKwQuery(on ? voByUnitTypeQuery(filters) : null);
    const totals = useMemo(() => readTotals(totalsQ.table), [totalsQ.table]);
    const properties = useMemo(() => readRisk(propQ.table, "PropertyCode", "PropertyName"), [propQ.table]);
    const unitTypes = useMemo(() => readRisk(typeQ.table, "UnitTypeDescription", "UnitTypeDescription"), [typeQ.table]);
    const expiring = useMemo(() => readExpiring(monthQ.table, filters.month), [monthQ.table, filters.month]);
    const ahead = filters.month ? monthsAfter(filters.month) : [];
    return {
        /** "Nov 2026 to Jan 2027": the 3 calendar months after the reporting month. */
        range: ahead.length ? `${formatMonth(ahead[0])} to ${formatMonth(ahead[2])}` : "",
        totals: { value: totals, error: totalsQ.error },
        properties: { rows: properties, isLoading: propQ.isLoading || !on, error: propQ.error },
        unitTypes: { rows: unitTypes, isLoading: typeQ.isLoading || !on, error: typeQ.error },
        expiring: { rows: expiring, isLoading: monthQ.isLoading || !on, error: monthQ.error },
    };
}
export type VacancyOutlookData = ReturnType<typeof useVacancyOutlook>;

/** One property's leases: the Property filter wins, otherwise the bar clicked while it is still in the list. */
export function usePropertyLeases(properties: VacancyOutlookData["properties"]["rows"]) {
    const { filters } = useFilters();
    const [picked, setPicked] = useState<string | null>(null);
    const on = filters.month !== null;
    const selected = filters.property ?? (properties.some((p) => p.code === picked) ? picked : null);
    const unitsQ = useKwQuery(on && selected ? voUnitsQuery(filters, selected) : null);
    const leasesQ = useKwQuery(on && selected ? voLeasesQuery(filters, selected) : null);
    const rows = useMemo(() => readLeases(unitsQ.table, leasesQ.table), [unitsQ.table, leasesQ.table]);
    return {
        pick: setPicked,
        /** Name of the property shown, or null when none is chosen. */
        propertyName: selected === null ? null : (properties.find((p) => p.code === selected)?.name ?? selected),
        rows,
        isLoading: selected !== null && (unitsQ.isLoading || leasesQ.isLoading || !on),
        error: unitsQ.error ?? leasesQ.error,
    };
}
export type PropertyLeases = Omit<ReturnType<typeof usePropertyLeases>, "pick">;
