import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { retryFailedQueries } from "@/hooks/use-kw-query";

/** Runs the failed queries of the page again; the error goes away when they succeed. */
export function TryAgain() {
    return (
        <Button variant="outline" size="xs" className="text-foreground" onClick={retryFailedQueries}>
            Try again
        </Button>
    );
}

export function ErrorCard({ message, what = "The data" }: { message: string; what?: string }) {
    return (
        <Card role="alert" className="border-unfavourable">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm text-unfavourable">
                <span className="min-w-0 flex-1 break-words">
                    {what} could not be loaded. {message}
                </span>
                <TryAgain />
            </CardContent>
        </Card>
    );
}
