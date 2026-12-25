import writeExcelFile, { type Cell } from "write-excel-file/universal-single-thread";
import { filterLine, type ExportContext, type ExportSheet, type ExportTable, type ExportValue, type ValueKind } from "@/lib/kw/export";

/** Loaded only when someone exports to Excel (it brings the xlsx library). */

/** The cells hold the unrounded number or a real date; the format only changes how Excel shows it. */
const FORMAT: Partial<Record<ValueKind, string>> = { amount: "#,##0.00", percent: "0.0%", count: "#,##0", month: "mmm yyyy", date: "yyyy-mm-dd" };

function cell(v: ExportValue, kind: ValueKind): Cell {
    if (v === null) return null;
    if (typeof v === "number") return !Number.isFinite(v) ? null : { value: v, type: Number, format: FORMAT[kind] };
    if ((kind === "month" || kind === "date") && /^\d{4}-\d{2}-\d{2}/.test(v)) {
        const date = new Date(`${v.slice(0, 10)}T00:00:00Z`);
        if (!Number.isNaN(date.getTime())) return { value: date, type: Date, format: FORMAT[kind] };
    }
    return { value: v, type: String };
}

export const sheetName = (title: string) => title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31).replace(/^['\s]+|['\s]+$/g, "") || "Export";

/** Excel refuses two sheets with one name (upper and lower case count as the same): the second gets " (2)". */
export function sheetNames(titles: string[]): string[] {
    const used = new Set<string>();
    return titles.map((title) => {
        const base = sheetName(title);
        let name = base;
        for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`;
        used.add(name.toLowerCase());
        return name;
    });
}

/** Characters a value needs; numbers with thousands separators and 2 decimals. */
const textWidth = (v: ExportValue) => (typeof v === "string" ? v.length : typeof v === "number" ? Math.round(Math.abs(v)).toLocaleString("en-US").length + 4 : 0);

/** One file with one sheet per table; every sheet starts with its own line of filters. */
export function toXlsxBook(sheets: ExportSheet[], c: ExportContext): Promise<Blob> {
    const names = sheetNames(sheets.map((s) => s.name));
    return writeExcelFile(
        sheets.map(({ title, table: t }, s) => ({
            sheet: names[s],
            data: [
                [{ value: filterLine(title, c, t), type: String }],
                t.columns.map((x) => ({ value: x.label, type: String, fontWeight: "bold" as const })),
                ...t.rows.map((r) => r.map((v, i) => cell(v, t.columns[i].kind))),
            ],
            columns: t.columns.map(({ label }, i) => ({
                width: t.rows.reduce((w, r) => Math.max(w, Math.min(48, textWidth(r[i]) + 2)), Math.max(12, label.length + 2)),
            })),
            stickyRowsCount: 2,
        })),
    ).toBlob();
}

export const toXlsx = (title: string, c: ExportContext, table: ExportTable): Promise<Blob> => toXlsxBook([{ name: title, title, table }], c);
