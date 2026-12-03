import { describe, expect, it } from "vitest";

import { friendlyError } from "./friendly-error";

describe("friendlyError", () => {
  it("strips the Convex wrapper and stack trace", () => {
    const err = new Error(
      "[CONVEX A(outboundCalls:startOutboundRetellCall)] [Request ID: e27c78981e48622b] Server Error\nUncaught Error: 404 Not Found\n    at async handler (../convex/outboundCalls.ts:103:8)\n\n  Called by client",
    );
    expect(friendlyError(err, "fallback")).toBe("404 Not Found");
  });

  it("keeps a plain sentence, including one that contains ' at '", () => {
    const err = new Error(
      "[CONVEX A(x:y)] [Request ID: 1] Server Error\nUncaught Error: The caller number is not in the Retell account. Look at the Retell dashboard.\n    at handler (../convex/x.ts:9:1)",
    );
    expect(friendlyError(err, "fallback")).toBe(
      "The caller number is not in the Retell account. Look at the Retell dashboard.",
    );
  });

  it("passes through ordinary messages", () => {
    expect(friendlyError(new Error("Enter a phone number."), "fallback")).toBe(
      "Enter a phone number.",
    );
    expect(friendlyError({ message: "Nope" }, "fallback")).toBe("Nope");
  });

  it("uses the fallback when there is nothing to show", () => {
    expect(friendlyError(undefined, "fallback")).toBe("fallback");
    expect(friendlyError(new Error(""), "fallback")).toBe("fallback");
  });
});
