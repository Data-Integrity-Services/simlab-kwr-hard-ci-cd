import { useEffect, useState } from "react";
import type { QueryTable } from "@microsoft/rayfin-connector-fabric-semanticmodel";
import { querySemanticModel } from "@/hooks/use-semantic-model-query";

/** Connector name in rayfin/rayfin.yml (the CLI normalised "kwModel" to "kwmodel"). */
export const KW_CONNECTION = "kwmodel";

export interface KwQueryState {
    table: QueryTable | undefined;
    isLoading: boolean;
    error: string | undefined;
}

interface Settled {
    query: string;
    table: QueryTable | undefined;
    error: string | undefined;
}

/**
 * Runs one DAX query against SM_KW_Portfolio as the signed-in user (delegated connector,
 * so the model's RLS applies). Results go through the template's shared query cache.
 * Pass `null` to skip, for example while the reporting month is still loading.
 */
export function useKwQuery(query: string | null): KwQueryState {
    const [settled, setSettled] = useState<Settled | undefined>(undefined);

    useEffect(() => {
        if (query === null) return;
        let cancelled = false;
        querySemanticModel(KW_CONNECTION, query, false)
            .then((result) => {
                if (cancelled) return;
                setSettled(
                    result.status === "success"
                        ? { query, table: result.table, error: undefined }
                        : { query, table: undefined, error: `${result.error.category}: ${result.error.message}` },
                );
            })
            .catch((err: unknown) => {
                if (!cancelled) setSettled({ query, table: undefined, error: String(err) });
            });
        return () => {
            cancelled = true;
        };
    }, [query]);

    // Only a result for the current query counts; anything else means "still loading".
    const current = query !== null && settled?.query === query ? settled : undefined;
    return {
        table: current?.table,
        error: current?.error,
        isLoading: query !== null && current === undefined,
    };
}
