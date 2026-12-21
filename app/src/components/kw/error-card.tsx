import { Card, CardContent } from "@/components/ui/card";

export function ErrorCard({ message, what = "The data" }: { message: string; what?: string }) {
    return (
        <Card className="border-unfavourable">
            <CardContent className="text-sm text-unfavourable">
                {what} could not be loaded. {message}
            </CardContent>
        </Card>
    );
}
