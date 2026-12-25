import type { ReactNode } from "react";

/** The table of a card in the pop-up: the same rows, colours and heights, with the header in view while it scrolls. */
export function AskTablePreview({ children }: { children: ReactNode }) {
    return (
        <div className="min-h-0 flex-1 overflow-auto [&_[data-slot=table-container]]:overflow-visible [&_[data-slot=table-header]]:sticky [&_[data-slot=table-header]]:top-0 [&_[data-slot=table-header]]:z-[1] [&_[data-slot=table-header]]:bg-white [&_[data-slot=table-header]]:shadow-[0_1px_0_var(--color-dis-border)]">
            {children}
        </div>
    );
}
