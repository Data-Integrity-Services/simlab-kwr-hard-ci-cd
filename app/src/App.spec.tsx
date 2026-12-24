//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import App from "@/App";
import type { KwQueryState } from "@/hooks/use-kw-query";
import { portfoliosQuery } from "@/lib/kw/dax";

const queryMock = vi.hoisted(() => vi.fn<(q: string | null) => KwQueryState>());
vi.mock("@/hooks/use-kw-query", () => ({
    useKwQuery: (q: string | null) => queryMock(q),
    retryFailedQueries: vi.fn(),
}));

const PORTFOLIOS = { columns: [{ name: "DimPortfolio[PortfolioCode]", dataType: "String" }, { name: "DimPortfolio[PortfolioName]", dataType: "String" }], rows: [["P1", "Harbor"]] };
const EMPTY_PORTFOLIOS = { columns: [{ name: "DimPortfolio[PortfolioCode]", dataType: "String" }, { name: "DimPortfolio[PortfolioName]", dataType: "String" }], rows: [] };
const EMPTY_REPORTING = { columns: [{ name: "[Reporting month]", dataType: "DateTime" }, { name: "[First month]", dataType: "DateTime" }], rows: [[null, null]] };
const NO_ACCESS = "You have no access to any portfolio yet. Ask the app owner for access.";

beforeEach(() => {
    queryMock.mockReturnValue({ table: undefined, isLoading: true, error: undefined });
});

const envState = vi.hoisted(() => ({ dataAgentOn: true }));

vi.mock("@/lib/kw/env", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/kw/env")>();
    return {
        ...actual,
        get dataAgentOn() {
            return envState.dataAgentOn;
        },
    };
});

describe("App", () => {
    beforeEach(() => {
        envState.dataAgentOn = true;
    });

    it("renders without throwing", () => {
        expect(() => render(<App />)).not.toThrow();
    });

    it("mounts content into the document", () => {
        render(<App />);
        expect(document.body).not.toBeEmptyDOMElement();
    });

    it("hides Ask the data menu item and Ask page when dataAgentOn is false", () => {
        envState.dataAgentOn = false;
        render(<App />);

        expect(screen.queryByRole("button", { name: "Ask the data" })).not.toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Ask the data" })).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: "Ask a question" })).not.toBeInTheDocument();
        expect(screen.queryByText(/Ask questions in plain language/)).not.toBeInTheDocument();
    });

    it("shows Ask the data when dataAgentOn is true and hides both menu item and page when flipped to false", () => {
        envState.dataAgentOn = true;
        const { rerender } = render(<App />);

        const askButton = screen.getByRole("button", { name: "Ask the data" });
        expect(askButton).toBeInTheDocument();

        fireEvent.click(askButton);
        expect(screen.getByRole("heading", { name: "Ask the data" })).toBeInTheDocument();
        expect(screen.getByRole("textbox", { name: "Ask a question" })).toBeInTheDocument();

        envState.dataAgentOn = false;
        rerender(<App />);

        expect(screen.queryByRole("button", { name: "Ask the data" })).not.toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "Ask the data" })).not.toBeInTheDocument();
        expect(screen.queryByRole("textbox", { name: "Ask a question" })).not.toBeInTheDocument();
        expect(screen.queryByText(/Ask questions in plain language/)).not.toBeInTheDocument();
    });

    it("shows the no-access message without endless loading for a 0-portfolio user", () => {
        queryMock.mockImplementation((q) =>
            q === portfoliosQuery()
                ? { table: EMPTY_PORTFOLIOS, isLoading: false, error: undefined }
                : { table: undefined, isLoading: false, error: undefined },
        );
        const { container } = render(<App />);
        expect(screen.getByText(NO_ACCESS)).toBeInTheDocument();
        expect(screen.queryByText("Loading…")).toBeNull();
        const monthSelect = screen.getByRole("combobox", { name: "Month" });
        expect(monthSelect.textContent).toContain("No reporting month");
        expect(monthSelect).toBeDisabled();
        expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);
    });

    it("does not show the no-access message while loading or when the portfolio list fails", () => {
        render(<App />);
        expect(screen.queryByText(NO_ACCESS)).toBeNull();

        queryMock.mockImplementation((q) =>
            q === portfoliosQuery()
                ? { table: undefined, isLoading: false, error: "query: failed" }
                : { table: undefined, isLoading: false, error: undefined },
        );
        render(<App />);
        expect(screen.queryByText(NO_ACCESS)).toBeNull();
        expect(screen.getByRole("alert").textContent).toContain("query: failed");
    });

    it("shows 'No data for this selection.' instead of skeletons when reporting month is null", () => {
        queryMock.mockImplementation((q) => {
            if (q === portfoliosQuery()) return { table: PORTFOLIOS, isLoading: false, error: undefined };
            if (q?.includes("[Reporting month]")) return { table: EMPTY_REPORTING, isLoading: false, error: undefined };
            return { table: undefined, isLoading: true, error: undefined };
        });
        const { container } = render(<App />);
        expect(screen.getByText("No data for this selection.")).toBeInTheDocument();
        expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);

        fireEvent.click(screen.getByRole("button", { name: "Data trust" }));
        expect(screen.queryByText("No data for this selection.")).toBeNull();
        expect(screen.getByRole("heading", { name: "Data trust" })).toBeInTheDocument();
    });
});
