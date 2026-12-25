import type { Column } from "@/components/kw/simple-table";
import type { ExportColumn } from "@/lib/kw/export";
import type { LeaseRow, RiskRow } from "@/lib/kw/vacancy";

/** What the risk charts show, for an export. The value of a total row comes from the page's totals. */
export const riskColumns = (name: string): ExportColumn<Omit<RiskRow, "code">>[] => [
    { label: name, value: (r) => r.name },
    { label: "Vacancy risk %", kind: "percent", value: (r) => r.vacancyRisk },
    { label: "On notice %", kind: "percent", value: (r) => r.onNotice },
    { label: "Units at risk", kind: "count", value: (r) => r.atRisk },
    { label: "of which on notice", kind: "count", value: (r) => r.notice },
    { label: "Residential units", kind: "count", value: (r) => r.units },
    { label: "Rent at risk per month", kind: "amount", value: (r) => r.rent },
];

export const LEASE_COLUMNS: Column<LeaseRow>[] = [
    { key: "unit", label: "Unit", value: (r) => r.unit },
    { key: "type", label: "Unit type", value: (r) => r.unitType },
    { key: "start", label: "Lease start", kind: "date", value: (r) => r.leaseStart },
    { key: "end", label: "Lease end", kind: "date", value: (r) => r.leaseEnd, render: (r) => r.leaseEnd ?? "not in these 3 months" },
    { key: "renewal", label: "Renewal", value: (r) => r.renewal },
    { key: "notice", label: "On notice, not re-let", value: (r) => (r.onNotice ? "Yes" : "No"), className: (r) => (r.onNotice ? "font-semibold" : undefined) },
    { key: "risk", label: "At risk", value: (r) => (r.atRisk ? "Yes" : "No") },
    { key: "rent", label: "Rent at risk per month", kind: "amount", value: (r) => r.rent },
];
