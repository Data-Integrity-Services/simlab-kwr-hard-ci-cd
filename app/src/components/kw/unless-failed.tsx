import type { ReactNode } from "react";
import { MessageCard } from "@/components/kw/message-card";

/** A card whose query failed says so, instead of loading forever or looking empty. The page shows the reason and "Try again" at the top. */
export function UnlessFailed({ error, what, children }: { error: string | undefined; what: string; children: ReactNode }) {
    return error ? <MessageCard>{what} could not be loaded.</MessageCard> : children;
}
