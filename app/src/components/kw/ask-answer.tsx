import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const FILE_NOTE = /^\s*(File\(s\) .* generated as a result of the query\.?|Source: `?[\w.-]+\.csv`?\.?)\s*$/i;
const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
const UNORDERED = /^\s*[-*]\s+/;
const ORDERED = /^\s*\d+\.\s+/;

const isTableStart = (lines: string[], idx: number): boolean =>
    lines[idx].includes("|") && (lines[idx + 1] ?? "").includes("|") && TABLE_RULE.test(lines[idx + 1] ?? "");

const inline = (text: string): ReactNode[] =>
    text.split(/(\*\*\*(?:[^*]|\*(?!\*\*))+\*\*\*|\*\*(?:[^*]|\*(?!\*))+\*\*)/).map((part, i) => {
        if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
            return (
                <strong key={i}>
                    <em>{part.slice(3, -3)}</em>
                </strong>
            );
        }
        if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return <strong key={i}>{part.slice(2, -2)}</strong>;
        }
        return part;
    });
const cells = (row: string): string[] => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/** Shows the agent's bold text, lists and tables as React elements. HTML in an answer stays plain text. */
export function AskAnswer({ text }: { text: string }) {
    const lines = text.split(/\r?\n/).filter((line) => !FILE_NOTE.test(line));
    const blocks: ReactNode[] = [];
    let i = 0;
    while (i < lines.length) {
        const start = i;
        if (isTableStart(lines, i)) {
            const head = cells(lines[i]);
            const align = cells(lines[i + 1]).map((c) =>
                c.startsWith(":") && c.endsWith(":") ? "text-center" : c.endsWith(":") ? "text-right" : "text-left",
            );
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].includes("|") && !isTableStart(lines, i)) rows.push(cells(lines[i++]));
            blocks.push(
                <div key={start} className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr>
                                {head.map((c, n) => (
                                    <th key={n} className={cn("border-b border-dis-border px-2 py-1 font-semibold", align[n] ?? "text-left")}>
                                        {inline(c)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, r) => (
                                <tr key={r}>
                                    {row.map((c, n) => (
                                        <td key={n} className={cn("border-b border-dis-border/60 px-2 py-1 tabular-nums", align[n] ?? "text-left")}>
                                            {inline(c)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>,
            );
        } else if (UNORDERED.test(lines[i]) || ORDERED.test(lines[i])) {
            const ordered = ORDERED.test(lines[i]);
            const pattern = ordered ? ORDERED : UNORDERED;
            const items: string[] = [];
            while (i < lines.length && pattern.test(lines[i])) items.push(lines[i++].replace(pattern, ""));
            const List = ordered ? "ol" : "ul";
            blocks.push(
                <List key={start} className={ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}>
                    {items.map((item, n) => (
                        <li key={n} className="break-words">
                            {inline(item)}
                        </li>
                    ))}
                </List>,
            );
        } else {
            if (lines[i].trim()) blocks.push(<p key={start} className="break-words">{inline(lines[i].replace(/^#+\s+/, ""))}</p>);
            i += 1;
        }
    }
    return <div className="flex flex-col gap-2">{blocks}</div>;
}
