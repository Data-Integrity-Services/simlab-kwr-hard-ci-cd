import { describe, expect, it } from "vitest";
import { FabricDataAgentError, type DataAgentErrorCode } from "@microsoft/rayfin-connector-fabric-dataagent";
import { PAGE_TITLE } from "@/lib/kw/constants";
import {
    askErrorMessage,
    buildQuestion,
    formatKpiValue,
    formatOption,
    MAX_HISTORY_TURNS,
    safeHttpsUrl,
    suggestedQuestions,
    toHistory,
    type AskMessage,
} from "./ask";

describe("ask helpers", () => {
    it("exposes page titles and history turn limit", () => {
        expect(MAX_HISTORY_TURNS).toBe(6);
        expect(PAGE_TITLE.R1).toBe("Portfolio dashboard");
        expect(PAGE_TITLE.ASK).toBe("Ask the data");
    });

    it("formats filter options with label and code or falls back", () => {
        const options = [
            { value: "CORE", label: "Core Residential" },
            { value: "VAL", label: "Value-Add" },
        ];
        expect(formatOption("CORE", options)).toBe("Core Residential (CORE)");
        expect(formatOption("UNKNOWN", options)).toBe("UNKNOWN");
        expect(formatOption(null, options, "All portfolios")).toBe("All portfolios");
        expect(formatOption(null, options)).toBeUndefined();
    });

    it("formats KPI values by model format", () => {
        expect(formatKpiValue(null)).toBe("—");
        expect(formatKpiValue(undefined)).toBe("—");
        expect(formatKpiValue(Number.NaN)).toBe("—");
        expect(formatKpiValue(Number.POSITIVE_INFINITY)).toBe("—");
        expect(formatKpiValue("$71.2M")).toBe("$71.2M");
        expect(formatKpiValue(0.6134, "0.0%")).toBe("61.3%");
        expect(formatKpiValue(-0.0003, "0.0%")).toBe("0.0%");
        expect(formatKpiValue(-0.2, "#,0")).toBe("0");
        expect(formatKpiValue(1234.6, "#,0")).toBe("1,235");
        expect(formatKpiValue(42)).toBe("42");
    });

    it("builds a prompt with full card context", () => {
        const prompt = buildQuestion("  Why is NOI ahead of budget?  ", {
            page: "Portfolio dashboard",
            portfolio: "Core Residential (CORE)",
            property: "Alder Court (P01)",
            month: "2026-10-01",
            period: "YTD",
            metric: "NOI",
            value: "$12.4M",
            subtext: "+$0.5M vs budget",
        });

        expect(prompt).toBe(
            [
                "Context:",
                "Page: Portfolio dashboard",
                "Portfolio: Core Residential (CORE)",
                "Property: Alder Court (P01)",
                "Month: Oct 2026 (2026-10-01)",
                "Period: YTD",
                "Metric: NOI",
                "Displayed value: $12.4M",
                "Details: +$0.5M vs budget",
                "",
                "Question: Why is NOI ahead of budget?",
            ].join("\n"),
        );
    });

    it("builds a prompt with minimal page context", () => {
        const prompt = buildQuestion("Summarize portfolio performance", {
            page: "Ask the data",
            portfolio: "All portfolios",
            month: null,
        });

        expect(prompt).toBe(
            [
                "Context:",
                "Page: Ask the data",
                "Portfolio: All portfolios",
                "",
                "Question: Summarize portfolio performance",
            ].join("\n"),
        );
    });

    it("keeps preformatted month text without duplicating ISO keys", () => {
        const prompt = buildQuestion("Check trend", {
            page: "Trend",
            portfolio: "All portfolios",
            month: "Oct 2026",
        });

        expect(prompt).toContain("Month: Oct 2026\n");
    });

    it("caps history at 6 turns and excludes failed, error, and unpaired messages", () => {
        const messages: AskMessage[] = [
            { id: "1", role: "user", text: "Failed question", failed: true },
            { id: "2", role: "assistant", text: "Timed out", isError: true },
            { id: "3", role: "user", text: "Q1" },
            { id: "4", role: "assistant", text: "A1" },
            { id: "5", role: "user", text: "Q2" },
            { id: "6", role: "assistant", text: "A2" },
            { id: "7", role: "user", text: "Stopped question", failed: true },
            { id: "8", role: "assistant", text: "Stopped.", isError: true },
            { id: "9", role: "user", text: "Q3" },
            { id: "10", role: "assistant", text: "A3" },
            { id: "11", role: "user", text: "Q4" },
            { id: "12", role: "assistant", text: "A4" },
            { id: "13", role: "user", text: "Pending question" },
        ];

        expect(toHistory(messages)).toEqual([
            { role: "user", content: "Q2" },
            { role: "assistant", content: "A2" },
            { role: "user", content: "Q3" },
            { role: "assistant", content: "A3" },
            { role: "user", content: "Q4" },
            { role: "assistant", content: "A4" },
        ]);
        expect(toHistory(messages, 3)).toEqual([
            { role: "user", content: "Q4" },
            { role: "assistant", content: "A4" },
        ]);
        expect(toHistory(messages, 1)).toEqual([]);
        expect(toHistory(messages, 0)).toEqual([]);
    });

    it("maps every data agent error code without leaking raw messages or causes", () => {
        const secret = "SECRET_INTERNAL_STACK_TOKEN";
        const cases: Array<[DataAgentErrorCode, string, number?]> = [
            ["DATA_AGENT_FORBIDDEN", "permission"],
            ["DATA_AGENT_NOT_PUBLISHED", "not published"],
            ["DATA_AGENT_NOT_FOUND", "not published"],
            ["DATA_AGENT_TIMEOUT", "timed out"],
            ["DATA_AGENT_TASK_EXPIRED", "timed out"],
            ["DATA_AGENT_THROTTLED", "Wait 5 seconds", 4.2],
            ["DATA_AGENT_THROTTLED", "Wait a moment"],
            ["DATA_AGENT_UNAVAILABLE", "temporarily unavailable"],
            ["DATA_AGENT_INVALID_QUESTION", "rephrasing"],
            ["DATA_AGENT_TASK_CANCELLED", "cancelled"],
            ["DATA_AGENT_RESULT_TOO_LARGE", "too large"],
            ["DATA_AGENT_LOCAL_UNSUPPORTED", "Microsoft Fabric"],
            ["DATA_AGENT_TASK_FAILED", "could not answer"],
            ["DATA_AGENT_TASK_NOT_FOUND", "could not answer"],
            ["DATA_AGENT_TASK_INPUT_REQUIRED", "could not answer"],
            ["DATA_AGENT_PROTOCOL_MISMATCH", "could not answer"],
            ["DATA_AGENT_OPERATION_NOT_SUPPORTED", "could not answer"],
            ["DATA_AGENT_INVALID_RESPONSE", "could not answer"],
        ];

        for (const [code, expectedSubstring, retryAfterSeconds] of cases) {
            const err = new FabricDataAgentError(code, secret, {
                cause: { raw: secret },
                retryAfterSeconds,
            });
            const msg = askErrorMessage(err);
            expect(msg).toContain(expectedSubstring);
            expect(msg).not.toContain(secret);
        }

        const unknownMsg = askErrorMessage(new Error(secret));
        expect(unknownMsg).toBe("Something went wrong while asking the data agent. Please try again.");
        expect(unknownMsg).not.toContain(secret);
    });

    it("returns metric-specific or portfolio-level suggested questions", () => {
        const withMetric = suggestedQuestions({
            page: "Portfolio dashboard",
            portfolio: "All portfolios",
            month: null,
            metric: "NOI margin",
        });
        expect(withMetric).toHaveLength(3);
        expect(withMetric.every((q) => q.includes("NOI margin"))).toBe(true);

        const withoutMetric = suggestedQuestions({
            page: "Ask the data",
            portfolio: "All portfolios",
            month: null,
        });
        expect(withoutMetric).toHaveLength(3);
        expect(withoutMetric[0]).toContain("NOI");
        expect(withoutMetric[1]).toContain("occupancy");
        expect(withoutMetric[2]).toContain("arrears");
    });

    it("allows only https URLs in safeHttpsUrl", () => {
        expect(safeHttpsUrl("https://app.fabric.microsoft.com/groups/1")).toBe("https://app.fabric.microsoft.com/groups/1");
        expect(safeHttpsUrl(" https://app.fabric.microsoft.com/x ")).toBe("https://app.fabric.microsoft.com/x");
        expect(safeHttpsUrl("http://app.fabric.microsoft.com")).toBeUndefined();
        expect(safeHttpsUrl("javascript:alert(1)")).toBeUndefined();
        expect(safeHttpsUrl("https:foo")).toBeUndefined();
        expect(safeHttpsUrl("https://user:pass@app.fabric.microsoft.com/x")).toBeUndefined();
        expect(safeHttpsUrl("not-a-url")).toBeUndefined();
        expect(safeHttpsUrl(undefined)).toBeUndefined();
    });
});
