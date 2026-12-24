import { describe, expect, it } from "vitest";
import { NO_PERMISSION, SIGN_IN_ENDED, queryErrorText } from "./query-error";

describe("queryErrorText", () => {
    it.each([
        { category: "api", message: "Forbidden", httpStatus: 403 },
        { category: "api", message: "Request failed", code: "PowerBINotAuthorizedException" },
        { category: "api", message: "Request failed", code: "404", details: '{"error":{"code":"PowerBIEntityNotFound"}}' },
    ] as const)("says it plainly when the user has no permission: $message $code", (error) => {
        expect(queryErrorText(error)).toBe(NO_PERMISSION);
    });
    it("asks to sign in again when the sign-in has ended", () => {
        expect(queryErrorText({ category: "api", message: "Authentication required", code: "401", httpStatus: 401 })).toBe(SIGN_IN_ENDED);
    });
    it("keeps the message of any other failure", () => {
        expect(queryErrorText({ category: "query", message: "the database was evicted" })).toBe("query: the database was evicted");
    });
});
