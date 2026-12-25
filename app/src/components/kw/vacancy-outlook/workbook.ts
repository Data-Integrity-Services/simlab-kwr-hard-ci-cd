import { LEASE_COLUMNS, riskColumns } from "@/components/kw/vacancy-outlook/columns";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { RENEWAL_STATUS } from "@/lib/kw/constants";
import { exportTable, type ExportSheet } from "@/lib/kw/export";
import type { LeaseRow, Totals } from "@/lib/kw/vacancy";

const TOTAL = "Total";

/** One sheet per chart plus the leases of every property in the filters. Each total row is the model's total, as in the cards on the page. */
export function vacancySheets(d: {
    totals: Totals;
    properties: VacancyOutlookData["properties"]["rows"];
    unitTypes: VacancyOutlookData["unitTypes"]["rows"];
    expiring: VacancyOutlookData["expiring"]["rows"];
    leases: LeaseRow[];
}): ExportSheet[] {
    const total = { ...d.totals, name: TOTAL };
    const names = new Map(d.properties.map((p) => [p.code, p.name]));
    const nameOf = (r: LeaseRow) => names.get(r.property ?? "") ?? r.property ?? "";
    const leases = exportTable([{ label: "Property", value: nameOf }, ...LEASE_COLUMNS], [...d.leases].sort((a, b) => nameOf(a).localeCompare(nameOf(b))));
    leases.rows.push(leases.columns.map((_, i) => (i === 0 ? TOTAL : i === leases.columns.length - 1 ? d.totals.rent : null))); // rent is the last column
    return [
        { name: "By property", title: "Vacancy risk by property", table: exportTable(riskColumns("Property"), [...d.properties, total]) },
        {
            name: "Expiring leases by month",
            title: "Expiring leases by month",
            table: exportTable<{ month: string; counts: Record<(typeof RENEWAL_STATUS)[number], number | null> }>(
                [{ label: "Month", kind: "month", value: (r) => r.month }, ...RENEWAL_STATUS.map((s) => ({ label: s, kind: "count" as const, value: (r: { counts: Record<typeof s, number | null> }) => r.counts[s] }))],
                [...d.expiring, { month: TOTAL, counts: d.totals.counts }],
            ),
        },
        { name: "By unit type", title: "Vacancy risk by unit type", table: exportTable(riskColumns("Unit type"), [...d.unitTypes, total]) },
        { name: "Leases", title: "Leases", table: leases },
    ];
}
