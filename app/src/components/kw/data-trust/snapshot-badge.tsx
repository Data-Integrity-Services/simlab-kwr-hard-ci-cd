import { Badge } from "@/components/ui/badge";
import { formatUtcDateTime } from "@/lib/kw/trust";

export function SnapshotBadge({ at }: { at: string | null }) {
    if (!at) return null;
    return (
        <Badge variant="outline" title="When log.usp_trust_snapshot last ran; load age is worked out when this page loads">
            Snapshot {formatUtcDateTime(at)}
        </Badge>
    );
}
