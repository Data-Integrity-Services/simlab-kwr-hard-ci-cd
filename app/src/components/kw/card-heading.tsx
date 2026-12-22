import { InfoTip } from "@/components/kw/info-tip";
import { CardTitle } from "@/components/ui/card";

/** Title of a chart or table card. Anything worth explaining goes in the small (i), not in a line under the title. */
export function CardHeading({ title, help }: { title: string; help?: string }) {
    return (
        <CardTitle className="flex items-center gap-1 text-sm leading-5 text-dis-navy">
            {title}
            {help && <InfoTip label={`About: ${title}`} text={help} small />}
        </CardTitle>
    );
}
