import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AskAnswer } from "./ask-answer";

describe("AskAnswer", () => {
    it("shows bold text, lists and tables, and drops the file note", () => {
        const { container } = render(
            <AskAnswer text={"NOI is **$128.3M**.\n\n- one\n- two\n\n| Property | NOI |\n|---|---:|\n| Ironwood | -$67,923 |\n\nFile(s) noi.csv were generated as a result of the query."} />,
        );
        expect(container.querySelector("strong")?.textContent).toBe("$128.3M");
        expect(screen.getAllByRole("listitem")).toHaveLength(2);
        expect(screen.getByRole("cell", { name: "-$67,923" })).toBeTruthy();
        expect(container.textContent).not.toContain(".csv");
    });

    it("keeps HTML as plain text, also in bold text and table cells", () => {
        const { container } = render(<AskAnswer text={"<script>x</script> **<b>y</b>**\n| a |\n|---|\n| <img src=x> |"} />);
        expect(container.querySelector("script, b, img")).toBeNull();
        expect(container.textContent).toContain("<script>x</script>");
        expect(container.textContent).toContain("<img src=x>");
    });
});
