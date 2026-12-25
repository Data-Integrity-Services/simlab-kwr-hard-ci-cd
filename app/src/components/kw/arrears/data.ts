import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { ARREARS_PROPERTY_KEYS, ARREARS_TENANT_KEYS, ARREARS_TOTAL_KEYS, BUCKET_KEYS, TENANT_LABEL } from "@/lib/kw/constants";
import { columnIndex, r7ByPropertyQuery, r7ByTenantQuery, r7TotalsQuery, type TableLike } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { readByName, readNumbers, readRow, sortBy } from "@/lib/kw/operations";

export interface TenantRow {
    name: string;
    values: Record<(typeof ARREARS_TENANT_KEYS)[number], number | null>;
}

/** Current tenants first, then former tenants. */
export function readTenants(t: TableLike | undefined): TenantRow[] {
    if (!t) return [];
    const c = columnIndex(t, "IsCurrentTenant");
    return t.rows
        .map((row) => ({
            current: row[c] === true,
            name: row[c] === true ? TENANT_LABEL.current : TENANT_LABEL.former,
            values: readNumbers(t, row, ARREARS_TENANT_KEYS),
        }))
        .sort((a, b) => Number(b.current) - Number(a.current));
}

/** R-7 data: totals, current/former tenants by age bucket, and properties (highest arrears first). */
export function useArrears() {
    const { filters } = useFilters();
    const on = filters.month !== null;
    const totalsQ = useKwQuery(on ? r7TotalsQuery(filters) : null);
    const tenantQ = useKwQuery(on ? r7ByTenantQuery(filters) : null);
    const propQ = useKwQuery(on ? r7ByPropertyQuery(filters) : null);
    const totals = useMemo(() => readRow(totalsQ.table, ARREARS_TOTAL_KEYS), [totalsQ.table]);
    const tenants = useMemo(() => readTenants(tenantQ.table), [tenantQ.table]);
    const properties = useMemo(
        () => sortBy(readByName(propQ.table, "PropertyCode", "PropertyName", ARREARS_PROPERTY_KEYS), (r) => r.values.TotalArrears, "desc"),
        [propQ.table],
    );
    // The "All tenants" row comes from the model totals, not from adding the two rows.
    const allTenants = useMemo<TenantRow | undefined>(() => {
        if (!totals) return undefined;
        const keys = [...BUCKET_KEYS, "TotalArrears", "PastDue30"] as const;
        return { name: "All tenants", values: Object.fromEntries(keys.map((k) => [k, totals[k]])) as TenantRow["values"] };
    }, [totals]);
    return {
        totals,
        tenants,
        allTenants,
        properties,
        propertiesLoading: propQ.isLoading || !on,
        tenantsLoading: tenantQ.isLoading || totalsQ.isLoading || !on,
        error: totalsQ.error ?? tenantQ.error ?? propQ.error,
        totalsError: totalsQ.error,
        tenantsError: totalsQ.error ?? tenantQ.error,
        propertiesError: propQ.error,
    };
}
export type ArrearsTotals = ReturnType<typeof useArrears>["totals"];
