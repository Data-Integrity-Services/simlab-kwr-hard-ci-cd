import { isFabricDataAgentError, type DataAgentErrorCode, type DataAgentHistoryTurn } from "@microsoft/rayfin-connector-fabric-dataagent";
import type { PageId } from "@/lib/kw/constants";
import { displayValue, type ExportTable } from "@/lib/kw/export";
import { formatMonth, formatPercent } from "@/lib/kw/format";
import type { Option } from "@/lib/kw/names";

export const MAX_HISTORY_TURNS = 6;
export const MAX_CONTEXT_ROWS = 30;
export const MAX_CONTEXT_CHARS = 6000;

export interface AskContext {
    page: string;
    pageId?: PageId;
    kind?: "page" | "kpi" | "chart" | "table";
    card?: string;
    help?: string;
    metric?: string;
    value?: string;
    subtext?: string;
    rowsText?: string;
    portfolio: string;
    property?: string;
    month: string | null;
    period?: string;
}

export interface AskMessage {
    id: string;
    role: "user" | "assistant";
    text: string;
    isError?: boolean;
    failed?: boolean;
    /** The filters the question was asked with. */
    scope?: string;
    deepLinkUrl?: string;
}

export function formatOption(code: string | null, options: readonly Option[], fallback?: string): string | undefined {
    if (!code) return fallback;
    const found = options.find((o) => o.value === code);
    return found ? `${found.label} (${found.value})` : code;
}

export function formatKpiValue(value: number | string | null | undefined, format?: string): string {
    if (value === null || value === undefined) return "—";
    if (typeof value === "string") return value;
    if (!Number.isFinite(value)) return "—";
    if (format === "0.0%") return formatPercent(value);
    if (format === "#,0") return (Math.round(value) || 0).toLocaleString("en-US");
    return String(value);
}

const cleanCell = (s: string) => s.replace(/\r?\n+/g, " ").replace(/\|/g, "/").trim();

const truncateChars = (s: string, limit: number) =>
    limit <= 0 ? "" : s.length <= limit ? s : limit <= 3 ? s.slice(0, limit) : `${s.slice(0, limit - 3)}...`;

const omissionNote = (shown: number, total: number) => `\n... (showing ${shown} of ${total} rows; ${total - shown} more omitted)`;

export function formatExportTable(table: ExportTable, opts?: { maxRows?: number; maxChars?: number }): string {
    if (table.columns.length === 0) return "";
    const maxRows = opts?.maxRows ?? MAX_CONTEXT_ROWS;
    const maxChars = opts?.maxChars ?? MAX_CONTEXT_CHARS;
    const header = table.columns.map((c) => cleanCell(c.label)).join(" | ");
    if (table.rows.length === 0) return `${header}\n(no rows)`;

    const rowLimit = Math.max(0, Math.min(table.rows.length, maxRows));
    let out = header;
    let shown = 0;

    for (let idx = 0; idx < rowLimit; idx += 1) {
        const row = table.rows[idx];
        const rowText = table.columns.map((col, colIdx) => cleanCell(displayValue(row[colIdx] ?? null, col.kind))).join(" | ");
        const nextOut = `${out}\n${rowText}`;
        const remaining = table.rows.length - (idx + 1);
        const note = remaining > 0 ? omissionNote(idx + 1, table.rows.length) : "";

        if (nextOut.length + note.length <= maxChars) {
            out = nextOut;
            shown = idx + 1;
            continue;
        }
        if (idx === 0) {
            if (remaining === 0) return truncateChars(nextOut, maxChars);
            const budget = maxChars - note.length;
            if (budget > header.length + 4) {
                out = truncateChars(nextOut, budget);
                shown = 1;
            }
        }
        break;
    }

    if (shown < table.rows.length) {
        const note = omissionNote(shown, table.rows.length);
        return out.length + note.length <= maxChars ? `${out}${note}` : truncateChars(`${out}${note}`, maxChars);
    }
    return out;
}

/** "All portfolios · Oak (P01) · Dec 2026 · YTD" */
export const askScope = (c: AskContext): string =>
    [c.portfolio, c.property, c.month && /^\d{4}-\d{2}-\d{2}$/.test(c.month) ? formatMonth(c.month) : c.month, c.period].filter(Boolean).join(" · ");

export function buildQuestion(text: string, context: AskContext): string {
    const lines = [
        "Context:",
        `Page: ${context.page}`,
        `Portfolio: ${context.portfolio}`,
    ];
    if (context.property) lines.push(`Property: ${context.property}`);
    if (context.month) {
        const month = /^\d{4}-\d{2}-\d{2}$/.test(context.month)
            ? `${formatMonth(context.month)} (${context.month})`
            : context.month;
        lines.push(`Month: ${month}`);
    }
    if (context.period) lines.push(`Period: ${context.period}`);
    if (context.card && context.card !== context.metric) lines.push(`Card: ${context.card}`);
    if (context.metric) lines.push(`Metric: ${context.metric}`);
    if (context.value) lines.push(`Displayed value: ${context.value}`);
    if (context.subtext) lines.push(`Details: ${context.subtext}`);
    if (context.help) lines.push(`About: ${context.help}`);
    if (context.rowsText) lines.push(`Data:\n${context.rowsText}`);
    lines.push("", `Question: ${text.trim()}`);
    return lines.join("\n");
}

export function toHistory(messages: readonly AskMessage[], maxTurns = MAX_HISTORY_TURNS): DataAgentHistoryTurn[] {
    const cap = maxTurns - (maxTurns % 2);
    if (cap <= 0) return [];
    const turns: DataAgentHistoryTurn[] = [];
    for (let i = 0; i < messages.length - 1; i += 1) {
        const msg = messages[i];
        const next = messages[i + 1];
        if (msg.role === "user" && !msg.failed && next.role === "assistant" && !next.isError) {
            turns.push({ role: "user", content: msg.text });
            turns.push({ role: "assistant", content: next.text });
            i += 1;
        }
    }
    return turns.slice(-cap);
}

export function askErrorMessage(err: unknown): string {
    if (!isFabricDataAgentError(err)) {
        return "Something went wrong while asking the data agent. Please try again.";
    }
    const code: DataAgentErrorCode = err.code;
    switch (code) {
        case "DATA_AGENT_FORBIDDEN":
            return "You do not have permission to use the data agent. Ask your workspace admin for access.";
        case "DATA_AGENT_NOT_PUBLISHED":
        case "DATA_AGENT_NOT_FOUND":
            return "The data agent is not published or could not be found in this workspace.";
        case "DATA_AGENT_TIMEOUT":
        case "DATA_AGENT_TASK_EXPIRED":
            return "The question timed out before an answer was ready. Try a narrower question or try again.";
        case "DATA_AGENT_THROTTLED":
            if (typeof err.retryAfterSeconds === "number" && Number.isFinite(err.retryAfterSeconds) && err.retryAfterSeconds > 0) {
                return `The data agent is busy. Wait ${Math.ceil(err.retryAfterSeconds)} seconds and try again.`;
            }
            return "The data agent is busy right now. Wait a moment and try again.";
        case "DATA_AGENT_INVALID_QUESTION":
            return "That question could not be processed. Try rephrasing it.";
        case "DATA_AGENT_TASK_CANCELLED":
            return "The question was cancelled.";
        case "DATA_AGENT_UNAVAILABLE":
            return "The data agent is temporarily unavailable. Please try again shortly.";
        case "DATA_AGENT_RESULT_TOO_LARGE":
            return "The answer was too large to return. Try narrowing the portfolio, property or period.";
        case "DATA_AGENT_LOCAL_UNSUPPORTED":
            return "The data agent is only available when running inside Microsoft Fabric.";
        case "DATA_AGENT_TASK_FAILED":
        case "DATA_AGENT_TASK_NOT_FOUND":
        case "DATA_AGENT_TASK_INPUT_REQUIRED":
        case "DATA_AGENT_PROTOCOL_MISMATCH":
        case "DATA_AGENT_OPERATION_NOT_SUPPORTED":
        case "DATA_AGENT_INVALID_RESPONSE":
            return "The data agent could not answer that question. Please try again.";
        default: {
            const exhaustive: never = code;
            void exhaustive;
            return "The data agent could not answer that question. Please try again.";
        }
    }
}

const NO_BUDGET_PAGES = new Set<PageId>(["R5", "R6", "R7", "R8", "VO"]);

export function suggestedQuestions(context: AskContext): string[] {
    const hasBudget = !context.pageId || !NO_BUDGET_PAGES.has(context.pageId);
    const subject = context.metric ?? context.card;

    if (context.kind === "chart") {
        const target = subject ?? "this chart";
        return [
            `What stands out in ${target}?`,
            `Which items or months drive the largest shifts in ${target}?`,
            hasBudget
                ? `How do actuals compare with budget in ${target}?`
                : `Which outlier or pattern stands out in ${target}?`,
        ];
    }
    if (context.kind === "table") {
        const target = subject ?? "this table";
        return [
            `Which rows stand out in ${target}?`,
            `What explains the top and bottom rows in ${target}?`,
            hasBudget
                ? `Where are the largest variances from budget in ${target}?`
                : `Which rows need attention first in ${target}?`,
        ];
    }
    if (context.kind === "kpi" || subject) {
        const target = subject ?? "this figure";
        return [
            `What is driving ${target} in this view?`,
            `Which properties contribute most to ${target}?`,
            hasBudget
                ? `How does ${target} compare with budget and last year?`
                : `How has ${target} moved over recent months?`,
        ];
    }
    if (hasBudget) {
        return [
            "How does NOI compare with budget across the portfolio, and which properties are driving the variance?",
            "Which properties have the lowest physical occupancy right now?",
            "Which properties have the highest arrears over 30 days?",
        ];
    }
    return [
        "Which properties have the lowest physical occupancy right now?",
        "How are new lease and renewal trade-outs trending across the portfolio?",
        "Which properties have the highest arrears over 30 days?",
    ];
}

export function safeHttpsUrl(url: string | undefined): string | undefined {
    const trimmed = url?.trim();
    if (!trimmed || !/^https:\/\//i.test(trimmed)) return undefined;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol !== "https:" || parsed.username || parsed.password) return undefined;
        return parsed.href;
    } catch {
        return undefined;
    }
}
