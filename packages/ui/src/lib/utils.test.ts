import { describe, expect, it } from "vitest";
import { cn } from "./utils.ts";

describe("cn (tailwind-merge with the design tokens)", () => {
  it("keeps a text colour next to a token font size (text-body is a size, not a colour)", () => {
    expect(cn("text-primary-foreground", "text-body")).toBe("text-primary-foreground text-body");
    expect(cn("text-white text-h3")).toBe("text-white text-h3");
  });
  it("still lets a later font size or width win", () => {
    expect(cn("text-small", "text-body")).toBe("text-body");
    expect(cn("w-btn", "w-24")).toBe("w-24");
    expect(cn("min-w-btn", "min-w-0")).toBe("min-w-0");
  });
});
