import { useMemo } from "react";
import type { TenantRow } from "@/components/kw/arrears/data";
import { ChartCard } from "@/components/kw/chart";
import { BUCKET_BAR_SPEC, bucketBarTable } from "@/lib/kw/charts";
import { BUCKET_KEYS } from "@/lib/kw/constants";

export function ArrearsAgeChart({ tenants, loading }: { tenants: TenantRow[]; loading: boolean }) {
    const data = useMemo(() => bucketBarTable(tenants.map((r) => ({ tenants: r.name, buckets: BUCKET_KEYS.map((k) => r.values[k]) }))), [tenants]);
    return (
        <ChartCard title="Arrears by age" subtitle="Days past due, current and former tenants." loading={loading} spec={BUCKET_BAR_SPEC} data={data} minHeight={320} />
    );
}
