import { useMemo } from "react";
import { ChartCard } from "@/components/kw/chart";
import type { NoiMonth } from "@/components/kw/trend/data";
import { actualVsBudgetSpec, actualVsBudgetTable } from "@/lib/kw/charts";

const T12_SPEC = actualVsBudgetSpec("NOI T12", "NOI budget T12", "NOI, trailing 12 months");
const MONTHLY_SPEC = actualVsBudgetSpec("NOI", "NOI budget", "NOI");

export function TrailingNoiChart({ rows, loading }: { rows: NoiMonth[]; loading: boolean }) {
    const data = useMemo(
        () => actualVsBudgetTable(rows.map((r) => ({ month: r.month, actual: r.noiT12, budget: r.noiBudgetT12, preliminary: r.preliminary })), "NOI T12", "NOI budget T12"),
        [rows],
    );
    return (
        <ChartCard
            title="Trailing 12 months: NOI vs budget"
            subtitle="Each point is the sum of the 12 months ending in that month, which smooths out seasonality."
            loading={loading}
            spec={T12_SPEC}
            data={data}
            minHeight={320}
        />
    );
}

export function MonthlyNoiChart({ rows, loading }: { rows: NoiMonth[]; loading: boolean }) {
    const data = useMemo(
        () => actualVsBudgetTable(rows.map((r) => ({ month: r.month, actual: r.noi, budget: r.noiBudget, preliminary: r.preliminary })), "NOI", "NOI budget"),
        [rows],
    );
    return <ChartCard title="Month by month: NOI vs budget" subtitle="NOI for each single month." loading={loading} spec={MONTHLY_SPEC} data={data} minHeight={320} />;
}
