import { Download } from "lucide-react";
import { ExportFailed } from "@/components/kw/export-failed";
import { useExport } from "@/components/kw/use-export";
import type { VacancyOutlookData } from "@/components/kw/vacancy-outlook/data";
import { vacancySheets } from "@/components/kw/vacancy-outlook/workbook";
import { Button } from "@/components/ui/button";
import { queryOnce } from "@/hooks/use-kw-query";
import { voLeasesQuery, voUnitsQuery } from "@/lib/kw/dax";
import { fileName } from "@/lib/kw/export";
import { useFilters } from "@/lib/kw/filters";
import { readLeases } from "@/lib/kw/vacancy";

type Props = Pick<VacancyOutlookData, "totals" | "properties" | "unitTypes" | "expiring">;

/**
 * IMP-69: the whole page as one Excel file, for the portfolio and property in the filters. The charts are saved as loaded;
 * only the leases are asked for here, because the page lists those of one property at a time.
 */
export function ExportVacancyButton({ totals, properties, unitTypes, expiring }: Props) {
    const { filters } = useFilters();
    const { run, busy, failed } = useExport();
    const loaded = totals.value && !totals.error && [properties, unitTypes, expiring].every((b) => !b.isLoading && !b.error);
    const save = () =>
        run(async (context) => {
            const [units, leases, xlsx] = await Promise.all([queryOnce(voUnitsQuery(filters, null)), queryOnce(voLeasesQuery(filters, null)), import("@/lib/kw/export-xlsx")]);
            const sheets = vacancySheets({ totals: totals.value!, properties: properties.rows, unitTypes: unitTypes.rows, expiring: expiring.rows, leases: readLeases(units, leases) });
            return { name: fileName(context, sheets[0].table, "xlsx"), blob: await xlsx.toXlsxBook(sheets, context) };
        });
    return (
        <>
            {failed && <ExportFailed />}
            <Button variant="outline" size="sm" onClick={() => void save()} disabled={!loaded || busy} aria-busy={busy}>
                <Download aria-hidden />
                {busy ? "Preparing…" : "Export to Excel"}
            </Button>
        </>
    );
}
