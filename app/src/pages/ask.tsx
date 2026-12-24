import { Card, CardContent } from "@/components/ui/card";
import { AskChat } from "@/components/kw/ask-chat";
import { PageHeader } from "@/components/kw/page-header";
import { formatOption, type AskContext } from "@/lib/kw/ask";
import { PAGE_TITLE } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";

export function Ask() {
    const { filters, portfolios, properties } = useFilters();
    const context: AskContext = {
        page: PAGE_TITLE.ASK,
        portfolio: formatOption(filters.portfolio, portfolios, "All portfolios") ?? "All portfolios",
        property: formatOption(filters.property, properties),
        month: filters.month,
        period: filters.period,
    };
    const filterKey = `${filters.portfolio ?? ""}|${filters.property ?? ""}|${filters.month ?? ""}|${filters.period}`;

    return (
        <div className="flex h-[calc(100svh-8rem)] min-h-[30rem] flex-col gap-4 p-6">
            <PageHeader
                title={PAGE_TITLE.ASK}
                help="Ask questions in plain language about the current portfolio, property, month and period."
            />
            <Card className="min-h-0 flex-1 py-4">
                <CardContent className="flex min-h-0 flex-1 flex-col">
                    <AskChat key={filterKey} context={context} className="min-h-0 flex-1" />
                </CardContent>
            </Card>
        </div>
    );
}
