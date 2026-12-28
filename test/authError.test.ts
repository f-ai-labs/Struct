import { describe, expect, it } from "vitest";
import { authErrorMessage } from "../src/lib/auth";

describe("authErrorMessage", () => {
  it("extracts messages from Error instances", () => {
    expect(authErrorMessage(new Error("boom"))).toBe("boom");
  });

  it("extracts messages from plain-object error shapes (never '[object Object]')", () => {
    expect(authErrorMessage({ message: "provider is not enabled" })).toMatch(/isn't enabled/);
    expect(authErrorMessage({ error_description: "access denied" })).toContain("access denied");
    expect(authErrorMessage({ error: { message: "Invalid login credentials" } })).toContain("Incorrect email or password");
    expect(authErrorMessage({})).not.toContain("[object Object]");
    expect(authErrorMessage(null)).not.toContain("[object Object]");
    expect(authErrorMessage(undefined)).not.toContain("[object Object]");
  });

  it("translates callback server_error into an actionable secret-mismatch hint", () => {
    const msg = authErrorMessage({ message: "server_error: Error exchanging code for token" });
    expect(msg).toContain("Client Secret");
    expect(msg).toContain("server_error");
  });

  it("passes strings through with the usual translations", () => {
    expect(authErrorMessage("Invalid login credentials")).toContain("Incorrect email or password");
  });
});
