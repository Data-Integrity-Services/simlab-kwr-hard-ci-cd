import writeExcelFile, { type Cell } from "write-excel-file/universal-single-thread";
import { filterLine, type ExportContext, type ExportTable, type ExportValue, type ValueKind } from "@/lib/kw/export";

/** Loaded only when someone exports to Excel (it brings the xlsx library). */

/** The cells hold the unrounded number or a real date; the format only changes how Excel shows it. */
const FORMAT: Partial<Record<ValueKind, string>> = { amount: "#,##0.00", percent: "0.0%", count: "#,##0", month: "mmm yyyy", date: "yyyy-mm-dd" };

function cell(v: ExportValue, kind: ValueKind): Cell {
    if (v === null) return null;
    if (typeof v === "number") return { value: v, type: Number, format: FORMAT[kind] };
    if (kind === "month" || kind === "date") return { value: new Date(`${v.slice(0, 10)}T00:00:00Z`), type: Date, format: FORMAT[kind] };
    return { value: v, type: String };
}

export const sheetName = (title: string) => title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).replace(/^'+|'+$/g, "") || "Export";

export function toXlsx(title: string, c: ExportContext, t: ExportTable): Promise<Blob> {
    const width = (i: number) => Math.min(48, Math.max(12, t.columns[i].label.length + 2, ...t.rows.map((r) => (typeof r[i] === "string" ? r[i].length + 2 : 0))));
    return writeExcelFile(
        [
            [{ value: filterLine(title, c, t), type: String }],
            t.columns.map((x) => ({ value: x.label, type: String, fontWeight: "bold" as const })),
            ...t.rows.map((r) => r.map((v, i) => cell(v, t.columns[i].kind))),
        ],
        { sheet: sheetName(title), columns: t.columns.map((_, i) => ({ width: width(i) })), stickyRowsCount: 2 },
    ).toBlob();
}
