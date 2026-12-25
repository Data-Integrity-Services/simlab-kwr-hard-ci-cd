import { describe, expect, it } from "vitest";
import { FabricDataAgentError, type DataAgentErrorCode } from "@microsoft/rayfin-connector-fabric-dataagent";
import { PAGE_TITLE, type PageId } from "@/lib/kw/constants";
import { exportTable, type ExportTable } from "@/lib/kw/export";
import {
    askErrorMessage,
    buildQuestion,
    formatExportTable,
    formatKpiValue,
    formatOption,
    MAX_CONTEXT_CHARS,
    MAX_CONTEXT_ROWS,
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

    it("tailors 3 questions per kind and never mentions budget on R5, R6, R7, or VO", () => {
        const kinds: Array<"kpi" | "chart" | "table" | "page"> = ["kpi", "chart", "table", "page"];
        const budgetPages: PageId[] = ["R1", "R2", "R3", "R4"];
        const nonBudgetPages: PageId[] = ["R5", "R6", "R7", "VO"];

        for (const pageId of budgetPages) {
            for (const kind of kinds) {
                const qs = suggestedQuestions({
                    page: PAGE_TITLE[pageId],
                    pageId,
                    kind,
                    card: kind === "page" ? undefined : "Sample item",
                    portfolio: "All portfolios",
                    month: "2026-10-01",
                });
                expect(qs).toHaveLength(3);
                expect(qs.some((q) => /budget/i.test(q))).toBe(true);
            }
        }

        for (const pageId of nonBudgetPages) {
            for (const kind of kinds) {
                const qs = suggestedQuestions({
                    page: PAGE_TITLE[pageId],
                    pageId,
                    kind,
                    card: kind === "page" ? undefined : "Sample item",
                    portfolio: "All portfolios",
                    month: "2026-10-01",
                });
                expect(qs).toHaveLength(3);
                for (const q of qs) {
                    expect(q).not.toMatch(/budget/i);
                }
            }
        }
    });

    it("formats export tables using displayValue, sanitizing cells, and enforcing row and char caps", () => {
        expect(MAX_CONTEXT_ROWS).toBe(30);
        expect(MAX_CONTEXT_CHARS).toBe(6000);

        expect(formatExportTable({ columns: [], rows: [] })).toBe("");

        const emptyTable = exportTable(
            [
                { label: "Property", value: (r: { name: string }) => r.name },
                { label: "Amount", kind: "amount", value: () => null },
            ],
            [],
        );
        expect(formatExportTable(emptyTable)).toBe("Property | Amount\n(no rows)");

        const formatted = exportTable(
            [
                { label: "Property | Code", value: (r: { name: string; month: string; rev: number | null; occ: number; units: number }) => r.name },
                { label: "Month", kind: "month", value: (r) => r.month },
                { label: "Revenue", kind: "amount", value: (r) => r.rev },
                { label: "Occ", kind: "percent", value: (r) => r.occ },
                { label: "Units", kind: "count", value: (r) => r.units },
            ],
            [
                { name: "Oak\nNorth | A", month: "2026-10-01", rev: 1234.5, occ: 0.942, units: 1200 },
                { name: "Elm", month: "2026-09-01", rev: null, occ: 0.85, units: 42 },
            ],
        );
        expect(formatExportTable(formatted)).toBe(
            [
                "Property / Code | Month | Revenue | Occ | Units",
                "Oak North / A | Oct 2026 | $1,234.50 | 94.2% | 1,200",
                "Elm | Sept 2026 | — | 85.0% | 42",
            ].join("\n"),
        );

        const manyRows: ExportTable = {
            columns: [
                { label: "Property", kind: "text" },
                { label: "Units", kind: "count" },
            ],
            rows: Array.from({ length: 35 }, (_, i) => [`Prop ${i + 1}`, i + 10]),
        };
        const rowCapped = formatExportTable(manyRows);
        expect(rowCapped).toContain("Prop 30 | 39");
        expect(rowCapped).not.toContain("Prop 31 | 40");
        expect(rowCapped.endsWith("\n... (showing 30 of 35 rows; 5 more omitted)")).toBe(true);

        const wideRows: ExportTable = {
            columns: [
                { label: "Property", kind: "text" },
                { label: "Notes", kind: "text" },
            ],
            rows: Array.from({ length: 25 }, (_, i) => [`Prop ${i + 1}`, "x".repeat(400)]),
        };
        const charCapped = formatExportTable(wideRows);
        expect(charCapped.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
        expect(charCapped).toMatch(/\.\.\. \(showing \d+ of 25 rows; \d+ more omitted\)$/);
        expect(charCapped).not.toContain("Prop 25 |");

        const hugeFirstRow: ExportTable = {
            columns: [{ label: "Text", kind: "text" }],
            rows: [["z".repeat(7000)]],
        };
        const truncatedSingle = formatExportTable(hugeFirstRow);
        expect(truncatedSingle.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    });

    it("includes card, help, and rowsText in buildQuestion without duplicating card when equal to metric", () => {
        const prompt = buildQuestion("Explain this chart", {
            page: "Occupancy",
            pageId: "R5",
            kind: "chart",
            card: "Occupancy trend",
            help: "Residential units only",
            rowsText: "Month | Physical\nOct 2026 | 94.2%",
            portfolio: "All portfolios",
            month: "2026-10-01",
            period: "YTD",
        });
        expect(prompt).toContain("Card: Occupancy trend\n");
        expect(prompt).toContain("About: Residential units only\n");
        expect(prompt).toContain("Data:\nMonth | Physical\nOct 2026 | 94.2%\n");

        const sameMetricPrompt = buildQuestion("Explain NOI", {
            page: "Portfolio dashboard",
            card: "NOI",
            metric: "NOI",
            portfolio: "All portfolios",
            month: null,
        });
        expect(sameMetricPrompt).not.toContain("Card: NOI");
        expect(sameMetricPrompt).toContain("Metric: NOI");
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
