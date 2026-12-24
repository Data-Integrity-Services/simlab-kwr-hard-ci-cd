import { useMemo } from "react";
import type { Block } from "@/components/kw/data-trust/data";
import { RankBars } from "@/components/kw/rank-bars";
import { loadAgeBand } from "@/lib/kw/chart-data";
import { countTick } from "@/lib/kw/chart-style";
import { LOAD_AGE_SERIES } from "@/lib/kw/constants";
import type { TrustRow } from "@/lib/kw/trust";

const hours = (r: TrustRow) => r.loadAgeHours;
const text = (r: TrustRow) => `${(r.loadAgeHours ?? 0).toFixed(1)} h`;
const colour = (r: TrustRow) => loadAgeBand(r.loadAgeHours ?? 0).colour;

/** Hours since each portfolio's last successful load; the colour is the limit it has passed. */
export function LoadAgeChart({ rows, isLoading, error }: Block<TrustRow>) {
    const known = useMemo(() => rows.filter((r) => r.loadAgeHours !== null), [rows]);
    if (error || (!isLoading && known.length === 0)) return null;
    return (
        <RankBars
            title="Hours since the last successful load"
            help="Amber over 26 hours, red over 50 hours."
            rows={known}
            value={hours}
            label={text}
            colour={colour}
            tick={countTick}
            columns={[{ label: "Portfolio", value: (r) => r.name }, { label: "Hours since the last successful load", kind: "number", value: hours }]}
            tip={(r) => ({ title: r.name, rows: [{ label: "Last successful load", value: `${text(r)} ago` }] })}
            legend={LOAD_AGE_SERIES}
            loading={isLoading}
            rowHeight={32}
            minHeight={200}
        />
    );
}
