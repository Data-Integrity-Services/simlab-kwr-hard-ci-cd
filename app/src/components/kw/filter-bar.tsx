import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PERIODS, type Period } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { formatMonth } from "@/lib/kw/format";

const ALL = "__all__";

/** Shown when the pointer is on a period tab. */
const PERIOD_HELP: Record<Period, string> = {
    MTD: "Month to date: the selected month",
    YTD: "Year to date: January to the selected month",
    T12: "Trailing 12 months, ending with the selected month",
    ITD: "Inception to date: the first month with actuals to the selected month",
};

/** Shared filters shown on every page (app_plan.md section 5). */
export function FilterBar() {
    const { filters, reportingMonth, firstMonth, portfolios, properties, months, setPortfolio, setProperty, setMonth, setPeriod, page } =
        useFilters();
    // R-3 compares all properties; R-4 shows months and R-7 month-end balances, not a period.
    const propertyOff = page === "R3" || page === "R8"; // R-8 is per portfolio
    const periodOff = page === "R4" || page === "R7" || page === "R8" || page === "VO"; // R-7 month end; R-8 is "now"; IMP-33 looks ahead
    const visibleProperties = filters.portfolio ? properties.filter((p) => p.portfolio === filters.portfolio) : properties;
    const preliminary = !!(filters.month && reportingMonth && filters.month > reportingMonth);

    return (
        <div className="sticky top-0 z-10 flex flex-wrap items-end gap-3 border-b border-dis-border bg-white px-6 py-3">
            <SidebarTrigger className="mb-1 text-dis-navy" />
            <Field label="Portfolio">
                <Select value={filters.portfolio ?? ALL} onValueChange={(v) => setPortfolio(v === ALL ? null : v)}>
                    <SelectTrigger className="w-52" aria-label="Portfolio">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>All portfolios</SelectItem>
                        {portfolios.map((p) => (
                            <SelectItem key={p.value} value={p.value}>
                                {p.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field label="Property">
                <Select
                    value={propertyOff ? ALL : (filters.property ?? ALL)}
                    onValueChange={(v) => setProperty(v === ALL ? null : v)}
                    disabled={propertyOff}
                >
                    <SelectTrigger className="w-60" aria-label="Property">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value={ALL}>All properties</SelectItem>
                        {visibleProperties.map((p) => (
                            <SelectItem key={p.value} value={p.value}>
                                {p.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field label="Month">
                <Select value={filters.month ?? undefined} onValueChange={setMonth} disabled={!filters.month}>
                    <SelectTrigger className="w-52" aria-label="Month">
                        <SelectValue placeholder="Loading…" />
                    </SelectTrigger>
                    <SelectContent>
                        {months.map((m) => (
                            <SelectItem key={m.value} value={m.value}>
                                {m.label}
                                {m.value === reportingMonth ? " (reporting)" : ""}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field label="Period">
                <Tabs value={filters.period} onValueChange={(v) => setPeriod(v as Period)}>
                    <TabsList>
                        {PERIODS.map((p) => (
                            <TabsTrigger key={p} value={p} disabled={periodOff} title={PERIOD_HELP[p]}>
                                {p}
                            </TabsTrigger>
                        ))}
                    </TabsList>
                </Tabs>
            </Field>
            <div className="mb-1.5 ml-auto flex items-center gap-2 text-xs text-dis-muted-text">
                {!periodOff && filters.period === "ITD" && firstMonth && <span>ITD from {formatMonth(firstMonth)}</span>}
                {reportingMonth && filters.month !== reportingMonth && <span>Reporting month: {formatMonth(reportingMonth)}</span>}
                {preliminary && (
                    <Badge className="bg-env-dev text-white" title="This month is after the reporting month (BR-11)">
                        Preliminary
                    </Badge>
                )}
            </div>
        </div>
    );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <label className="flex flex-col gap-1 text-xs font-medium text-dis-muted-text">
            {label}
            {children}
        </label>
    );
}
