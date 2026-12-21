import { useMemo } from "react";
import { VegaVisual, useCssTheme } from "@microsoft/fabric-visuals";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorCard } from "@/components/kw/error-card";
import { PageHeader } from "@/components/kw/page-header";
import { PropertyCountNote } from "@/components/kw/property-count-note";
import { useKwQuery } from "@/hooks/use-kw-query";
import { actualVsBudgetSpec, actualVsBudgetTable } from "@/lib/kw/charts";
import { columnIndex, monthKey, numberOrNull, r4Query, type TableLike } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";

/** Months in the R-4 window (decision Q9). */
const R4_MONTHS = 24;

interface R4Row {
    month: string;
    noi: number | null;
    noiBudget: number | null;
    noiT12: number | null;
    noiBudgetT12: number | null;
    properties: number | null;
    preliminary: boolean;
}

function readR4(t: TableLike | undefined): R4Row[] {
    if (!t) return [];
    const m = columnIndex(t, "MonthDate"), n = columnIndex(t, "NOI"), nb = columnIndex(t, "NOI budget");
    const t12 = columnIndex(t, "NOI T12"), b12 = columnIndex(t, "NOI budget T12"), s = columnIndex(t, "Period status");
    const pc = columnIndex(t, "Properties");
    return t.rows
        .map((row) => ({
            month: monthKey(row[m]) ?? "",
            noi: numberOrNull(row[n]),
            noiBudget: numberOrNull(row[nb]),
            noiT12: numberOrNull(row[t12]),
            noiBudgetT12: numberOrNull(row[b12]),
            properties: numberOrNull(row[pc]),
            preliminary: row[s] === "Preliminary",
        }))
        .filter((r) => r.month !== "");
}

const T12_SPEC = actualVsBudgetSpec("NOI T12", "NOI budget T12", "NOI, trailing 12 months");
const MONTHLY_SPEC = actualVsBudgetSpec("NOI", "NOI budget", "NOI");

/** R-4 Trend: 24 months ending at the selected month. Uses portfolio, property and month; not the period tabs. */
export function Trend() {
    const theme = useCssTheme();
    const { filters } = useFilters();
    const q = useKwQuery(filters.month ? r4Query(filters, R4_MONTHS) : null);
    const rows = useMemo(() => readR4(q.table), [q.table]);
    const t12 = useMemo(
        () => actualVsBudgetTable(rows.map((r) => ({ month: r.month, actual: r.noiT12, budget: r.noiBudgetT12, preliminary: r.preliminary })), "NOI T12", "NOI budget T12"),
        [rows],
    );
    const monthly = useMemo(
        () => actualVsBudgetTable(rows.map((r) => ({ month: r.month, actual: r.noi, budget: r.noiBudget, preliminary: r.preliminary })), "NOI", "NOI budget"),
        [rows],
    );

    return (
        <div className="flex flex-col gap-4 p-6">
            <PageHeader
                title="Trend"
                period={false}
                help={`NOI against budget for the ${R4_MONTHS} months up to the selected month. The period tabs do not apply here. Dashed lines are preliminary months.`}
            />
            {q.error && <ErrorCard message={q.error} />}
            {q.isLoading || !filters.month ? (
                <>
                    <Skeleton className="h-80 rounded-xl bg-white" />
                    <Skeleton className="h-80 rounded-xl bg-white" />
                </>
            ) : (
                <>
                    <VegaVisual
                        header={{
                            title: "Trailing 12 months: NOI vs budget",
                            subtitle: "Each point is the sum of the 12 months ending in that month, which smooths out seasonality.",
                        }}
                        spec={T12_SPEC}
                        data={t12}
                        theme={theme}
                        style={{ height: 320 }}
                    />
                    <VegaVisual
                        header={{ title: "Month by month: NOI vs budget", subtitle: "NOI for each single month." }}
                        spec={MONTHLY_SPEC}
                        data={monthly}
                        theme={theme}
                        style={{ height: 320 }}
                    />
                    <PropertyCountNote points={rows} />
                </>
            )}
        </div>
    );
}
