import { describe, expect, it } from "vitest";
import { checkAppEnv, isDataAgentOn, resolveAppEnv } from "./env";

const DEV_WS = "e1d71b26-153a-4bee-b3dc-268e88b35967";
const TEST_WS = "38a13fb2-ac64-4a82-ac2c-1d6b3a27ca60";
const PROD_WS = "c2ff2037-e9eb-4e7f-8bb8-25c7fc8a8dd7";

describe("resolveAppEnv", () => {
    it("uses the label when the workspace agrees", () => {
        expect(resolveAppEnv("DEV", DEV_WS)).toBe("DEV");
        expect(resolveAppEnv("TEST", TEST_WS)).toBe("TEST");
        expect(resolveAppEnv("PROD", PROD_WS)).toBe("PROD");
    });
    it("ignores case and spaces", () => {
        expect(resolveAppEnv(" test ", TEST_WS.toUpperCase())).toBe("TEST");
    });
    it("shows UNKNOWN, never DEV, for an unknown workspace id", () => {
        expect(resolveAppEnv("DEV", "00000000-0000-0000-0000-000000000000")).toBe("UNKNOWN");
        expect(resolveAppEnv("TEST", "00000000-0000-0000-0000-000000000000")).toBe("UNKNOWN");
        expect(resolveAppEnv("TEST", undefined)).toBe("UNKNOWN");
    });
    it("shows UNKNOWN when the label and the workspace disagree (DEV bundle promoted to TEST)", () => {
        expect(resolveAppEnv("TEST", DEV_WS)).toBe("UNKNOWN");
        expect(resolveAppEnv("PROD", TEST_WS)).toBe("UNKNOWN");
        expect(checkAppEnv("TEST", DEV_WS).reason).toBe("label TEST, built for the DEV workspace");
    });
    it("shows UNKNOWN for a missing or invalid label, even in a known workspace", () => {
        expect(resolveAppEnv(undefined, DEV_WS)).toBe("UNKNOWN");
        expect(resolveAppEnv("", DEV_WS)).toBe("UNKNOWN");
        expect(resolveAppEnv("staging", TEST_WS)).toBe("UNKNOWN");
    });
});

describe("isDataAgentOn", () => {
    it("returns true only for on", () => {
        expect(isDataAgentOn("on")).toBe(true);
        expect(isDataAgentOn(" on ")).toBe(true);
        expect(isDataAgentOn("ON")).toBe(true);
    });
    it("returns false for off, other truthy strings, and empty values", () => {
        expect(isDataAgentOn("off")).toBe(false);
        expect(isDataAgentOn("true")).toBe(false);
        expect(isDataAgentOn("yes")).toBe(false);
        expect(isDataAgentOn("1")).toBe(false);
        expect(isDataAgentOn("")).toBe(false);
        expect(isDataAgentOn(undefined)).toBe(false);
    });
});
