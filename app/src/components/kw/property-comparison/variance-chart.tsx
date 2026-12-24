import { RankBars } from "@/components/kw/rank-bars";
import { VARIANCE_COLUMNS, VARIANCE_LEGEND, varianceColour, varianceTip } from "@/components/kw/property-comparison/variance-style";
import { moneyTick } from "@/lib/kw/chart-style";
import type { PropertyRow, RankOrder } from "@/lib/kw/comparison";
import { useFilters } from "@/lib/kw/filters";

const variance = (r: PropertyRow) => r.noiVariance;

export function PropertyVarianceChart({ rows, order }: { rows: PropertyRow[]; order: RankOrder }) {
    const { drillToProperty } = useFilters();
    return (
        <RankBars
            title="NOI variance by property"
            help={`${order === "worst" ? "Worst" : "Best"} first. Click a bar to open that property's income statement.`}
            rows={rows}
            value={variance}
            colour={varianceColour}
            tick={moneyTick}
            tip={varianceTip}
            legend={VARIANCE_LEGEND}
            columns={VARIANCE_COLUMNS}
            onPick={(r) => drillToProperty(r.code)}
        />
    );
}
