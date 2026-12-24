import { useEffect, type ReactNode } from "react";
import { BarChart3, Building2, Home, KeyRound, LayoutDashboard, LineChart, MessageSquare, ShieldCheck, TableProperties, TrendingDown, Wallet } from "lucide-react";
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
    { id: "R8", icon: ShieldCheck },
    { id: "VO", icon: TrendingDown },
    { id: "ASK", icon: MessageSquare },
];

/** DEV, TEST and UNKNOWN get a coloured stripe; PROD shows the version only in the sidebar footer. */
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
    const { page, setPage } = useFilters();
    const pages = dataAgentOn ? PAGES : PAGES.filter((p) => p.id !== "ASK");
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
                                    <SidebarMenu>
                                        {pages.map((p) => (
                                            <SidebarMenuItem key={p.id}>
                                                <SidebarMenuButton
                                                    isActive={page === p.id}
                                                    tooltip={PAGE_TITLE[p.id]}
                                                    onClick={() => setPage(p.id)}
                                                >
                                                    <p.icon />
                                                    <span>{PAGE_TITLE[p.id]}</span>
                                                </SidebarMenuButton>
                                            </SidebarMenuItem>
                                        ))}
                                    </SidebarMenu>
                                </SidebarGroupContent>
                            </SidebarGroup>
                        </SidebarContent>
                        <SidebarFooter className="px-4 py-3 text-xs text-sidebar-foreground/70">
                            <div className="flex items-center gap-2">
                                <BarChart3 className="size-3.5" aria-hidden />
                                <span>
                                    {APP_ENV} · v{APP_VERSION} ({APP_COMMIT})
                                </span>
                            </div>
                        </SidebarFooter>
                    </Sidebar>
                    <SidebarInset className="min-h-0 overflow-auto bg-dis-page">{children}</SidebarInset>
                </SidebarProvider>
            </div>
        </TooltipProvider>
    );
}
