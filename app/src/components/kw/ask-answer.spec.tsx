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

    it("renders ordered lists separately from unordered lists", () => {
        const { container } = render(
            <AskAnswer text={"- alpha\n* beta\n1. first\n2. second\n- gamma"} />,
        );
        const uls = container.querySelectorAll("ul");
        const ols = container.querySelectorAll("ol");
        expect(uls).toHaveLength(2);
        expect(ols).toHaveLength(1);
        expect(uls[0].className).toContain("list-disc");
        expect(ols[0].className).toContain("list-decimal");
        expect(Array.from(uls[0].querySelectorAll("li")).map((el) => el.textContent)).toEqual(["alpha", "beta"]);
        expect(Array.from(ols[0].querySelectorAll("li")).map((el) => el.textContent)).toEqual(["first", "second"]);
        expect(Array.from(uls[1].querySelectorAll("li")).map((el) => el.textContent)).toEqual(["gamma"]);
    });

    it("supports single-dash table separators with right alignment", () => {
        const { container } = render(
            <AskAnswer text={"| Property | NOI |\n| - | -: |\n| Alder | $100 |"} />,
        );
        expect(container.querySelector("table")).toBeTruthy();
        expect(screen.getByRole("columnheader", { name: "Property" }).className).toContain("text-left");
        expect(screen.getByRole("columnheader", { name: "NOI" }).className).toContain("text-right");
        expect(screen.getByRole("cell", { name: "Alder" }).className).toContain("text-left");
        expect(screen.getByRole("cell", { name: "$100" }).className).toContain("text-right");
    });

    it("does not treat a pipe-less --- line under a pipe line as a table", () => {
        const { container } = render(
            <AskAnswer text={"Scenario A | Scenario B\n---\nNext paragraph"} />,
        );
        expect(container.querySelector("table")).toBeNull();
        expect(Array.from(container.querySelectorAll("p")).map((p) => p.textContent)).toEqual([
            "Scenario A | Scenario B",
            "---",
            "Next paragraph",
        ]);
    });

    it("applies text-center alignment for |:---:| columns", () => {
        render(<AskAnswer text={"| Portfolio | Share |\n|:---:|---:|\n| Core | 60% |"} />);
        expect(screen.getByRole("columnheader", { name: "Portfolio" }).className).toContain("text-center");
        expect(screen.getByRole("cell", { name: "Core" }).className).toContain("text-center");
        expect(screen.getByRole("columnheader", { name: "Share" }).className).toContain("text-right");
        expect(screen.getByRole("cell", { name: "60%" }).className).toContain("text-right");
    });

    it("renders two consecutive tables without a blank line as separate tables", () => {
        const { container } = render(
            <AskAnswer text={"| A |\n|---|\n| 1 |\n| B |\n|---|\n| 2 |"} />,
        );
        const tables = container.querySelectorAll("table");
        expect(tables).toHaveLength(2);
        expect(tables[0].textContent).toContain("A1");
        expect(tables[1].textContent).toContain("B2");
    });

    it("renders bold with single asterisks and bold-italic without stray asterisks", () => {
        const { container } = render(<AskAnswer text={"***Total***: **NOI * Margin**"} />);
        expect(container.querySelector("strong > em")?.textContent).toBe("Total");
        const strongs = container.querySelectorAll("strong");
        expect(strongs).toHaveLength(2);
        expect(strongs[1].textContent).toBe("NOI * Margin");
        expect(container.textContent).toBe("Total: NOI * Margin");
    });

    it("adds break-words to list items and keeps markdown links and HTML as plain text", () => {
        const { container } = render(
            <AskAnswer text={"[x](javascript:alert(1))\n- <img src=x onerror=alert(1)>\n1. ordered item"} />,
        );
        expect(container.querySelector("a, img")).toBeNull();
        expect(container.textContent).toContain("[x](javascript:alert(1))");
        expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
        const items = screen.getAllByRole("listitem");
        expect(items).toHaveLength(2);
        for (const item of items) {
            expect(item.className).toContain("break-words");
        }
    });

    it("filters Source csv notes, strips heading hashes, and parses CRLF lines", () => {
        const { container } = render(
            <AskAnswer text={"# Portfolio Summary\r\nNOI is **$10M**.\r\nSource: report.csv\r\n"} />,
        );
        expect(container.textContent).not.toContain("Source:");
        expect(container.textContent).not.toContain("report.csv");
        expect(Array.from(container.querySelectorAll("p")).map((p) => p.textContent)).toEqual([
            "Portfolio Summary",
            "NOI is $10M.",
        ]);
        expect(container.querySelector("strong")?.textContent).toBe("$10M");
    });
});
