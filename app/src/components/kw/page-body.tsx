import type { ReactNode } from "react";

/** Page area under the filter bar: always the full width and at least the full height; `grow` children take what is left. */
export function PageBody({ children }: { children: ReactNode }) {
    return <div className="flex flex-1 flex-col gap-4 px-6 py-4">{children}</div>;
}
