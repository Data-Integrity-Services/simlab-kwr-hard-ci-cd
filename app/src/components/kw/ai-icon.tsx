import { createLucideIcon } from "lucide-react";

/** "AI" in a rounded square with two sparkles: the mark for everything that asks the data agent. */
export const AiIcon = createLucideIcon("kw-ai", [
    ["path", { d: "M12.5 3.5H6a3.5 3.5 0 0 0-3.5 3.5v11A3.5 3.5 0 0 0 6 21.5h11a3.5 3.5 0 0 0 3.5-3.5v-5", key: "frame" }],
    ["path", { d: "m6.2 17.3 2.8-7 2.8 7M7.2 15h3.6M15.5 10.3v7", key: "letters" }],
    ["path", { d: "M18 .8q.6 3.2 3.8 3.8-3.2.6-3.8 3.8-.6-3.2-3.8-3.8 3.2-.6 3.8-3.8Z", fill: "currentColor", stroke: "none", key: "sparkle" }],
    ["path", { d: "M22 7.6q.3 1.5 1.8 1.8-1.5.3-1.8 1.8-.3-1.5-1.8-1.8 1.5-.3 1.8-1.8Z", fill: "currentColor", stroke: "none", key: "sparkle-small" }],
]);
