export interface Tip {
    title: string;
    /** Small text after the title, e.g. "preliminary". */
    note?: string;
    rows: { label: string; value: string; colour?: string }[];
    /** What a click does; hidden in the Ask AI pop-up, where a click does nothing. */
    footer?: string;
}

/** The one tooltip look for every chart: title, then label and formatted value per line. */
export function TipCard({ title, note, rows, footer }: Tip) {
    return (
        <div className="grid min-w-36 gap-1 rounded-lg border border-dis-border bg-white px-2.5 py-2 text-xs shadow-lg">
            <div className="font-semibold text-dis-navy">
                {title}
                {note && <span className="font-normal text-dis-muted-text"> · {note}</span>}
            </div>
            {rows.map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-4">
                    <span className="flex items-center gap-1.5 text-dis-muted-text">
                        {r.colour && <span className="size-2 rounded-full" style={{ background: r.colour }} />}
                        {r.label}
                    </span>
                    <span className="font-medium text-foreground tabular-nums">{r.value}</span>
                </div>
            ))}
            {footer && <div data-tip-footer className="text-dis-muted-text">{footer}</div>}
        </div>
    );
}

/** `content` of a ChartTooltip: builds the card from the data row under the pointer (Recharts passes active and payload). */
export function ChartTip<T>({ build, active, payload }: { build: (row: T) => Tip; active?: boolean; payload?: readonly { payload?: unknown }[] }) {
    const row = payload?.[0]?.payload;
    return active && row ? <TipCard {...build(row as T)} /> : null;
}
