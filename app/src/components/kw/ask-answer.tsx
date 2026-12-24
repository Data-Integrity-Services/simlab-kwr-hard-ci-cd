import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const FILE_NOTE = /^\s*(File\(s\) .* generated as a result of the query\.?|Source: `?[\w.-]+\.csv`?\.?)\s*$/i;
const TABLE_RULE = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const BULLET = /^\s*(?:[-*]|\d+\.)\s+/;

const inline = (text: string): ReactNode[] =>
    text.split(/(\*\*[^*]+\*\*)/).map((part, i) =>
        part.startsWith("**") && part.endsWith("**") && part.length > 4 ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
    );
const cells = (row: string): string[] => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

/** Shows the agent's bold text, lists and tables as React elements. HTML in an answer stays plain text. */
export function AskAnswer({ text }: { text: string }) {
    const lines = text.split(/\r?\n/).filter((line) => !FILE_NOTE.test(line));
    const blocks: ReactNode[] = [];
    let i = 0;
    while (i < lines.length) {
        const start = i;
        if (lines[i].includes("|") && TABLE_RULE.test(lines[i + 1] ?? "") && lines[i + 1].includes("-")) {
            const head = cells(lines[i]);
            const right = cells(lines[i + 1]).map((c) => c.endsWith(":"));
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].includes("|")) rows.push(cells(lines[i++]));
            blocks.push(
                <div key={start} className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                        <thead>
                            <tr>
                                {head.map((c, n) => (
                                    <th key={n} className={cn("border-b border-dis-border px-2 py-1 font-semibold", right[n] ? "text-right" : "text-left")}>
                                        {inline(c)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, r) => (
                                <tr key={r}>
                                    {row.map((c, n) => (
                                        <td key={n} className={cn("border-b border-dis-border/60 px-2 py-1 tabular-nums", right[n] && "text-right")}>
                                            {inline(c)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>,
            );
        } else if (BULLET.test(lines[i])) {
            const items: string[] = [];
            while (i < lines.length && BULLET.test(lines[i])) items.push(lines[i++].replace(BULLET, ""));
            blocks.push(
                <ul key={start} className="list-disc space-y-1 pl-5">
                    {items.map((item, n) => (
                        <li key={n}>{inline(item)}</li>
                    ))}
                </ul>,
            );
        } else {
            if (lines[i].trim()) blocks.push(<p key={start} className="break-words">{inline(lines[i].replace(/^#+\s+/, ""))}</p>);
            i += 1;
        }
    }
    return <div className="flex flex-col gap-2">{blocks}</div>;
}
