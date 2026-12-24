import { Card, CardContent } from "@/components/ui/card";
import { AskChat } from "@/components/kw/ask-chat";
import { PageHeader } from "@/components/kw/page-header";
import { useAskContext } from "@/hooks/use-ask-context";
import { PAGE_TITLE } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";

export function Ask() {
    const { filters, listsError } = useFilters();
    const context = useAskContext({ pageId: "ASK", kind: "page" });
    const waitingForMonth = filters.month === null && !listsError;
    const filterKey = `${filters.portfolio ?? ""}|${filters.property ?? ""}|${filters.month ?? ""}|${filters.period}`;

    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4 px-6 py-4">
            <PageHeader
                title={PAGE_TITLE.ASK}
                help="Ask questions in plain language about the current portfolio, property, month and period."
            />
            <Card className="min-h-0 flex-1 py-4 shadow-none">
                <CardContent className="flex min-h-0 flex-1 flex-col">
                    <AskChat
                        key={filterKey}
                        context={context}
                        disabled={waitingForMonth}
                        disabledMessage="Loading reporting month…"
                        className="min-h-0 flex-1"
                    />
                </CardContent>
            </Card>
        </div>
    );
}
