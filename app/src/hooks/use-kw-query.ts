import { useEffect, useState } from "react";
import type { QueryTable } from "@microsoft/rayfin-connector-fabric-semanticmodel";
import { querySemanticModel } from "@/hooks/use-semantic-model-query";
import { queryErrorText } from "@/lib/kw/query-error";

/** Connector name in rayfin/rayfin.yml (the CLI normalised "kwModel" to "kwmodel"). */
export const KW_CONNECTION = "kwmodel";

/** Pause before the one automatic retry, so a short Fabric hiccup can pass. */
export const RETRY_DELAY_MS = 1000;

export interface KwQueryState {
    table: QueryTable | undefined;
    isLoading: boolean;
    error: string | undefined;
}

type Answer = Pick<KwQueryState, "table" | "error">;

/** One entry per query on screen that failed for good; "Try again" runs them all. */
const failed = new Set<() => void>();

/** Runs every failed query on the page again; the ones that succeeded are left alone. */
export function retryFailedQueries(): void {
    for (const run of [...failed]) run();
}

/** Never rejects. Failed answers are not cached (see main.tsx), so asking again really asks the model. */
async function ask(query: string): Promise<Answer> {
    try {
        const result = await querySemanticModel(KW_CONNECTION, query, false);
        if (result.status === "success") return { table: result.table, error: undefined };
        return { table: undefined, error: queryErrorText(result.error) };
    } catch (err: unknown) {
        return { table: undefined, error: String(err) };
    }
}

/** One query outside a component, for an export: retried once like the hook, then it throws. */
export async function queryOnce(query: string): Promise<QueryTable> {
    let answer = await ask(query);
    if (answer.error !== undefined) {
        await new Promise((done) => setTimeout(done, RETRY_DELAY_MS));
        answer = await ask(query);
    }
    if (!answer.table) throw new Error(answer.error);
    return answer.table;
}

/**
 * Runs one DAX query against SM_KW_Portfolio as the signed-in user (delegated connector,
 * so the model's RLS applies). Results go through the template's shared query cache.
 * A failed query is retried once by itself; after that `error` is set until a retry succeeds.
 * Pass `null` to skip, for example while the reporting month is still loading.
 */
export function useKwQuery(query: string | null): KwQueryState {
    const [settled, setSettled] = useState<(Answer & { query: string }) | undefined>(undefined);
    const [round, setRound] = useState(0);
    const [prevQuery, setPrevQuery] = useState<string | null>(query);
    if (prevQuery !== query) {
        setPrevQuery(query);
        setSettled(undefined);
    }

    useEffect(() => {
        if (query === null) return;
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const settle = (answer: Answer) => {
            if (!cancelled) setSettled({ query, ...answer });
        };
        void ask(query).then((first) => {
            if (cancelled) return;
            if (first.error === undefined) return settle(first);
            timer = setTimeout(() => void ask(query).then(settle), RETRY_DELAY_MS);
        });
        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [query, round]);

    // Only a result for the current query counts; anything else means "still loading".
    const current = query !== null && settled?.query === query ? settled : undefined;
    const hasFailed = current?.error !== undefined;

    useEffect(() => {
        if (!hasFailed) return;
        const run = () => {
            setSettled(undefined);
            setRound((n) => n + 1);
        };
        failed.add(run);
        return () => {
            failed.delete(run);
        };
    }, [hasFailed]);

    return {
        table: current?.table,
        error: current?.error,
        isLoading: query !== null && current === undefined,
    };
}
