import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFilters } from "@/lib/kw/filters";

/** Shown only after a click-through from the property comparison. */
export function BackToComparison() {
    const { drillFrom, backFromDrill } = useFilters();
    if (drillFrom !== "R3") return null;
    return (
        <Button variant="outline" size="sm" className="w-fit" onClick={backFromDrill}>
            <ArrowLeft /> Back to property comparison
        </Button>
    );
}
