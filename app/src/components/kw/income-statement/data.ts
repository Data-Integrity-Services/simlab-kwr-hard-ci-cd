import { useMemo } from "react";
import { useKwQuery } from "@/hooks/use-kw-query";
import { r2LinesQuery, r2NoiQuery, r2SectionsQuery } from "@/lib/kw/dax";
import { useFilters } from "@/lib/kw/filters";
import { priorPeriod, readLines, readNoi, readSections } from "@/lib/kw/statement";

/** R-2 data: tree lines, section totals and the NOI row for the period. */
export function useIncomeStatement() {
    const { filters } = useFilters();
    const on = filters.month !== null;
    const linesQ = useKwQuery(on ? r2LinesQuery(filters) : null);
    const sectionsQ = useKwQuery(on ? r2SectionsQuery(filters) : null);
    const noiQ = useKwQuery(on ? r2NoiQuery(filters) : null);
    const lines = useMemo(() => readLines(linesQ.table), [linesQ.table]);
    const totals = useMemo(() => readSections(sectionsQ.table), [sectionsQ.table]);
    const noi = useMemo(() => readNoi(noiQ.table), [noiQ.table]);
    const prior = filters.month ? priorPeriod(filters.month, filters.period) : null;
    return {
        /** First and last month of the same period last year; null for ITD. */
        prior,
        /** False when the model has no complete period last year (LY measures are blank); the comparison is then left out. */
        hasPrior: noi !== undefined && noi.prior !== null,
        lines,
        totals,
        noi,
        isLoading: linesQ.isLoading || sectionsQ.isLoading || noiQ.isLoading || !on,
        error: linesQ.error ?? sectionsQ.error ?? noiQ.error,
    };
}
export type IncomeStatementData = ReturnType<typeof useIncomeStatement>;
