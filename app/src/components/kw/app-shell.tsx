import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Building2, Home, KeyRound, LayoutDashboard, LineChart, ShieldCheck, TableProperties, TrendingDown, Wallet } from "lucide-react";
import { AiIcon } from "@/components/kw/ai-icon";
import {
    Sidebar,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupContent,
    SidebarHeader,
    SidebarInset,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarProvider,
} from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { APP_COMMIT, APP_ENV, APP_ENV_CHECK, APP_VERSION, dataAgentOn } from "@/lib/kw/env";
import { BrandMark } from "@/components/kw/brand-mark";
import { getUnread, subscribe } from "@/lib/kw/ask-store";
import { BRAND } from "@/lib/kw/brand";
import { PAGE_TITLE, type PageId } from "@/lib/kw/constants";
import { useFilters } from "@/lib/kw/filters";
import { cn } from "@/lib/utils";

const PAGES: { id: PageId; icon: typeof LayoutDashboard }[] = [
    { id: "R1", icon: LayoutDashboard },
    { id: "R2", icon: TableProperties },
    { id: "R3", icon: Building2 },
    { id: "R4", icon: LineChart },
    { id: "R5", icon: Home },
    { id: "R6", icon: KeyRound },
    { id: "R7", icon: Wallet },
    { id: "VO", icon: TrendingDown },
    { id: "ASK", icon: AiIcon },
];

/** At the bottom of the sidebar. */
const BOTTOM_PAGES: typeof PAGES = [{ id: "R8", icon: ShieldCheck }];

/** An AI answer nobody has read yet; on the icon when the sidebar is collapsed. */
function NewAnswerDot() {
    if (useSyncExternalStore(subscribe, getUnread).length === 0) return null;
    return (
        <span
            role="img"
            aria-label="New AI answer"
            className="pointer-events-none absolute top-1/2 right-3 size-2.5 -translate-y-1/2 rounded-full bg-env-dev group-data-[collapsible=icon]:top-1.5 group-data-[collapsible=icon]:right-1"
        />
    );
}

function PageMenu({ pages }: { pages: typeof PAGES }) {
    const { page, setPage } = useFilters();
    return (
        <SidebarMenu>
            {pages.map((p) => (
                <SidebarMenuItem key={p.id}>
                    <SidebarMenuButton isActive={page === p.id} tooltip={PAGE_TITLE[p.id]} onClick={() => setPage(p.id)}>
                        <p.icon />
                        <span>{PAGE_TITLE[p.id]}</span>
                    </SidebarMenuButton>
                    {p.id === "ASK" && <NewAnswerDot />}
                </SidebarMenuItem>
            ))}
        </SidebarMenu>
    );
}

/** DEV, TEST and UNKNOWN get a coloured stripe with the version; PROD has none. */
export function EnvBanner() {
    if (APP_ENV === "PROD") return null;
    return (
        <div
            role="status"
            className={cn(
                "flex h-7 shrink-0 items-center justify-center gap-2 text-xs font-semibold tracking-wide text-white",
                APP_ENV === "DEV" ? "bg-env-dev" : APP_ENV === "TEST" ? "bg-env-test" : "bg-env-unknown",
            )}
        >
            <span>{APP_ENV}</span>
            <span aria-hidden>·</span>
            <span>
                {APP_ENV === "DEV"
                    ? "development workspace, not for decisions"
                    : APP_ENV === "TEST"
                      ? "test workspace"
                      : `environment not confirmed (${APP_ENV_CHECK.reason}), not for decisions`}
            </span>
            <span aria-hidden>·</span>
            <span>
                v{APP_VERSION} ({APP_COMMIT})
            </span>
        </div>
    );
}

export function AppShell({ children }: { children: ReactNode }) {
    const { page } = useFilters();
    const main = useRef<HTMLElement>(null);
    // A new page starts at the top, not where the last one was scrolled to.
    useLayoutEffect(() => {
        if (main.current) main.current.scrollTop = 0;
    }, [page]);
    useEffect(() => {
        document.title = `${APP_ENV === "PROD" ? "" : `[${APP_ENV}] `}${BRAND.name}`;
    }, []);
    return (
        <TooltipProvider>
            <div className="flex h-svh flex-col">
                <EnvBanner />
                <SidebarProvider className="min-h-0 flex-1">
                    <Sidebar
                        collapsible="icon"
                        className={cn(
                            // below the 1.75rem environment stripe; at the top of the window in PROD
                            APP_ENV !== "PROD" && "top-7 h-[calc(100svh-1.75rem)]",
                            APP_ENV === "DEV" && "border-r-4 border-r-env-dev",
                            APP_ENV === "TEST" && "border-r-4 border-r-env-test",
                            APP_ENV === "UNKNOWN" && "border-r-4 border-r-env-unknown",
                        )}
                    >
                        <SidebarHeader className="px-4 py-5 group-data-[collapsible=icon]:px-2.5">
                            <BrandMark />
                        </SidebarHeader>
                        <SidebarContent>
                            <SidebarGroup>
                                <SidebarGroupContent>
                                    <PageMenu pages={dataAgentOn ? PAGES : PAGES.filter((p) => p.id !== "ASK")} />
                                </SidebarGroupContent>
                            </SidebarGroup>
                        </SidebarContent>
                        <SidebarFooter className="pb-4">
                            <PageMenu pages={BOTTOM_PAGES} />
                        </SidebarFooter>
                    </Sidebar>
                    <SidebarInset ref={main} className="min-h-0 overflow-auto bg-dis-page">{children}</SidebarInset>
                </SidebarProvider>
            </div>
        </TooltipProvider>
    );
}
