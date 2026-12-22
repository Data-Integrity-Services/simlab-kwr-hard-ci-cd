import { useFilters } from "@/lib/kw/filters";

/** The chosen property, else the chosen portfolio, else "All portfolios". R-3 ignores the Property filter. */
export function useScopeLabel({ ignoreProperty = false } = {}): string {
    const { filters, portfolios, properties } = useFilters();
    return (
        (!ignoreProperty && filters.property && properties.find((p) => p.value === filters.property)?.label) ||
        (filters.portfolio && portfolios.find((p) => p.value === filters.portfolio)?.label) ||
        "All portfolios"
    );
}
