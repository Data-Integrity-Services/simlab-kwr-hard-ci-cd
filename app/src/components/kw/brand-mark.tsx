import { BRAND } from "@/lib/kw/brand";

/** Sidebar header: the logo from brand.ts, or the name as a text wordmark while there is none. */
export function BrandMark() {
    return (
        <>
            {BRAND.logo ? (
                <img src={BRAND.logo} alt={BRAND.name} className="h-8 w-auto max-w-full self-start object-contain" />
            ) : (
                <div className="text-base font-semibold text-white">
                    <span className="group-data-[collapsible=icon]:hidden">{BRAND.name}</span>
                    <span className="hidden group-data-[collapsible=icon]:inline" aria-hidden>
                        {BRAND.shortName}
                    </span>
                </div>
            )}
            <div className="text-xs text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden">{BRAND.tagline}</div>
        </>
    );
}
