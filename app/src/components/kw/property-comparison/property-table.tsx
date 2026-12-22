import { ChevronRight } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PropertyRow } from "@/lib/kw/comparison";
import { useFilters } from "@/lib/kw/filters";
import { formatAmount, formatPercent } from "@/lib/kw/format";
import { favourable } from "@/lib/kw/statement";
import { cn } from "@/lib/utils";

/** The ranked properties; a row opens that property's income statement. */
export function PropertyTable({ rows }: { rows: PropertyRow[] }) {
    const { drillToProperty } = useFilters();
    return (
        <Card className="py-0">
            <CardContent className="overflow-auto px-0">
                <Table>
                    <TableHeader className="bg-white">
                        <TableRow>
                            <TableHead className="w-10 text-right">#</TableHead>
                            <TableHead>Property</TableHead>
                            <TableHead className="text-right">NOI</TableHead>
                            <TableHead className="text-right">NOI budget</TableHead>
                            <TableHead className="text-right">Variance</TableHead>
                            <TableHead className="text-right">Variance %</TableHead>
                            <TableHead className="text-right">NOI margin</TableHead>
                            <TableHead className="w-6" />
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((r, i) => {
                            const fav = favourable(r.noiVariance, "higher");
                            const tone = fav === 1 ? "text-favourable" : fav === -1 ? "text-unfavourable" : "";
                            return (
                                <TableRow
                                    key={r.code}
                                    className="cursor-pointer"
                                    tabIndex={0}
                                    role="link"
                                    aria-label={`Open the income statement for ${r.name}`}
                                    onClick={() => drillToProperty(r.code)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            drillToProperty(r.code);
                                        }
                                    }}
                                >
                                    <TableCell className="text-right text-dis-muted-text tabular-nums">{i + 1}</TableCell>
                                    <TableCell className="font-medium">{r.name}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatAmount(r.noi)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatAmount(r.noiBudget)}</TableCell>
                                    <TableCell className={cn("text-right tabular-nums", tone)}>{formatAmount(r.noiVariance)}</TableCell>
                                    <TableCell className={cn("text-right tabular-nums", tone)}>{formatPercent(r.noiVariancePct)}</TableCell>
                                    <TableCell className="text-right tabular-nums">{formatPercent(r.noiMargin)}</TableCell>
                                    <TableCell>
                                        <ChevronRight className="size-4 text-dis-muted-text" />
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </CardContent>
        </Card>
    );
}
