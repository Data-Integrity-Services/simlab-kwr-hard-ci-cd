//-----------------------------------------------------------------------
// <copyright company="Microsoft Corporation">
//        Copyright (c) Microsoft Corporation.  All rights reserved.
//        Licensed under the MIT license. See LICENSE file in the project root for full license information.
// </copyright>
//-----------------------------------------------------------------------

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import App from "@/App";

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
});
