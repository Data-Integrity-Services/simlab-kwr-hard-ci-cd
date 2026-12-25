import { formatOption, type AskContext } from "@/lib/kw/ask";
import { PAGE_FILTERS, PAGE_TITLE, type PageId } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";

export interface UseAskContextOptions extends Partial<AskContext> {
    monthly?: boolean;
    fallbackMonth?: string | null;
}

function resolvePeriod(
    pageId: PageId,
    period: string,
    firstMonth: string | null,
    options?: UseAskContextOptions,
): string | undefined {
    if (options?.period) return options.period === "at month end" ? "Month end" : options.period;
    if (options?.monthly) return "Monthly";
    if (pageId === "R7") return "Month end";
    if (pageId === "VO") return "Next 3 months after reporting month";
    if (pageId === "R4") return "Monthly";
    if (PAGE_FILTERS[pageId].includes("period")) {
        return period === "ITD" && firstMonth ? `ITD (from ${formatMonth(firstMonth)})` : period;
    }
    return undefined;
}

export function useAskContext(options?: UseAskContextOptions): AskContext {
    const { filters, page, portfolios, properties, reportingMonth, firstMonth } = useFilters();
    const pageId = options?.pageId ?? page;
    const pageTitle = options?.page ?? PAGE_TITLE[pageId];
    const portfolio = options?.portfolio ?? (formatOption(filters.portfolio, portfolios ?? [], "All portfolios") ?? "All portfolios");
    const property = PAGE_FILTERS[pageId].includes("property")
        ? (options?.property ?? formatOption(filters.property, properties ?? []))
        : undefined;
    const month =
        options?.month !== undefined
            ? options.month
            : pageId === "VO"
              ? (reportingMonth ?? filters.month)
              : (filters.month ?? options?.fallbackMonth ?? null);
    const period = resolvePeriod(pageId, filters.period, firstMonth, options);

    return {
        page: pageTitle,
        pageId,
        kind: options?.kind,
        card: options?.card,
        help: options?.help,
        metric: options?.metric,
        value: options?.value,
        subtext: options?.subtext,
        rowsText: options?.rowsText,
        portfolio,
        property,
        month,
        period,
    };
}
