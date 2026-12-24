import { isFabricDataAgentError, type DataAgentErrorCode, type DataAgentHistoryTurn } from "@microsoft/rayfin-connector-fabric-dataagent";
import { formatMonth, formatPercent } from "@/lib/kw/format";

export const MAX_HISTORY_TURNS = 6;

export const PAGE_TITLES: Record<string, string> = {
    R1: "Portfolio dashboard",
    R2: "Income statement",
    R3: "Property comparison",
    R4: "Trend",
    R5: "Occupancy",
    R6: "Leasing and trade-out",
    R7: "Arrears",
    R8: "Data trust",
    ASK: "Ask the data",
};

export interface AskContext {
    page: string;
    metric?: string;
    value?: string;
    subtext?: string;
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
    deepLinkUrl?: string;
}

export interface FilterOption {
    value: string;
    label: string;
}

export function formatOption(code: string | null, options: readonly FilterOption[], fallback?: string): string | undefined {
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
    if (context.metric) lines.push(`Metric: ${context.metric}`);
    if (context.value) lines.push(`Displayed value: ${context.value}`);
    if (context.subtext) lines.push(`Details: ${context.subtext}`);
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

export function suggestedQuestions(context: AskContext): string[] {
    if (context.metric) {
        return [
            `What is driving ${context.metric} in this view?`,
            `Which properties contribute most to ${context.metric}?`,
            `How has ${context.metric} changed over the last 12 months?`,
        ];
    }
    return [
        "How does NOI compare with budget across the portfolio, and which properties are driving the variance?",
        "Which properties have the lowest physical occupancy right now?",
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
