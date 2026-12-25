import { useState } from "react";
import type { ExportContext } from "@/lib/kw/export";
import { useFilters } from "@/lib/kw/filters";

function save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export interface ExportFile {
    name: string;
    blob: Blob;
}

/** Saves the file that `make` builds from the filters on screen; says when it is busy and when it failed. */
export function useExport() {
    const { filters, page, portfolios, properties } = useFilters();
    const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
    const run = async (make: (context: ExportContext) => Promise<ExportFile>) => {
        setState("busy");
        try {
            const { name, blob } = await make({
                page,
                portfolio: portfolios.find((p) => p.value === filters.portfolio)?.label ?? filters.portfolio ?? "All portfolios",
                property: properties.find((p) => p.value === filters.property)?.label ?? filters.property ?? "All properties",
                month: filters.month,
                period: filters.period,
            });
            save(blob, name);
            setState("idle");
        } catch (e) {
            console.error("Export failed", e);
            setState("failed");
        }
    };
    return { run, busy: state === "busy", failed: state === "failed" };
}
