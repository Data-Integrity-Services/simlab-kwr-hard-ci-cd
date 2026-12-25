import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";

/** A card with one line of plain text, e.g. when a selection has no data. */
export function MessageCard({ children }: { children: ReactNode }) {
    return (
        <Card>
            <CardContent className="text-sm text-dis-muted-text">{children}</CardContent>
        </Card>
    );
}
