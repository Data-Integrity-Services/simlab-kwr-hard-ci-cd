import type { LegendItem } from "@/components/kw/chart-panel";
import type { Tip } from "@/components/kw/chart-tip";
import type { PropertyRow } from "@/lib/kw/comparison";
import { COLOURS } from "@/lib/kw/constants";
import { formatAmount, formatChangePercent, formatPercent } from "@/lib/kw/format";

/** Colour, legend and tooltip shared by the bubble chart and the ranking. */
export const varianceColour = ({ noiVariance: v }: PropertyRow): string => (!v ? COLOURS.notKnown : v > 0 ? COLOURS.favourable : COLOURS.unfavourable);

export const VARIANCE_LEGEND: LegendItem[] = [
    { label: "Above budget (favourable)", colour: COLOURS.favourable },
    { label: "Below budget (unfavourable)", colour: COLOURS.unfavourable },
];

export const varianceTip = (r: PropertyRow): Tip => ({
    title: r.name,
    rows: [
        { label: "NOI", value: formatAmount(r.noi) },
        { label: "NOI budget", value: formatAmount(r.noiBudget) },
        { label: "NOI variance", value: `${formatAmount(r.noiVariance)} (${formatChangePercent(r.noiVariancePct)})` },
        { label: "NOI margin", value: formatPercent(r.noiMargin) },
    ],
    footer: "Click for the income statement",
});
