import { useMemo, useState } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { rankProperties, readProperties, type RankOrder } from "@/lib/kw/comparison";
import { r3Query } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";

/** R-3 data: properties ranked by NOI variance, worst or best first. */
export function usePropertyComparison() {
    const { filters } = useFilters();
    const [order, setOrder] = useState<RankOrder>("worst");
    const on = filters.month !== null;
    const q = useKwQuery(on ? r3Query(filters) : null);
    const rows = useMemo(() => rankProperties(readProperties(q.table), order), [q.table, order]);
    return { rows, order, setOrder, isLoading: q.isLoading || !on, error: q.error };
}
