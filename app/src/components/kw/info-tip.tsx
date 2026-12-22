import { useState } from "react";
import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** A small (i) with a "how to read" text on hover, keyboard focus or tap. */
export function InfoTip({ label, text, small = false }: { label: string; text: string; small?: boolean }) {
    const [open, setOpen] = useState(false);
    return (
        <Tooltip open={open} onOpenChange={setOpen}>
            <TooltipTrigger
                type="button"
                aria-label={label}
                className="rounded-full p-0.5 text-dis-muted-text hover:text-dis-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                // Radix closes a tooltip on press; keep it open so it also works on touch screens.
                onPointerDown={(e) => e.preventDefault()}
                onClick={(e) => {
                    e.preventDefault();
                    setOpen(true);
                }}
            >
                <Info className={small ? "size-3.5" : "size-4"} aria-hidden />
            </TooltipTrigger>
            <TooltipContent side="bottom" align="start" sideOffset={6} className="max-w-md bg-dis-navy px-3 py-2 text-left leading-relaxed text-pretty text-white [&_svg]:bg-dis-navy [&_svg]:fill-dis-navy">
                {text}
            </TooltipContent>
        </Tooltip>
    );
}
