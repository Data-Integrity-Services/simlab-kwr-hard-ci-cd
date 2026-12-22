import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { RankOrder } from "@/lib/kw/comparison";

export function OrderTabs({ order, onChange }: { order: RankOrder; onChange: (order: RankOrder) => void }) {
    return (
        <Tabs value={order} onValueChange={(v) => onChange(v as RankOrder)}>
            <TabsList>
                <TabsTrigger value="worst">Worst first</TabsTrigger>
                <TabsTrigger value="best">Best first</TabsTrigger>
            </TabsList>
        </Tabs>
    );
}
