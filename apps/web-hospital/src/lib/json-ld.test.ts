import { describe, expect, it } from "vitest";
import { jsonLdText } from "./json-ld";

describe("JSON-LD escaping", () => {
  it("cannot close the script tag, and still parses to the same data", () => {
    const data = { name: "</script><script>alert(1)</script>", note: `a${String.fromCharCode(0x2028)}b` };
    const text = jsonLdText(data);
    expect(text).not.toContain("</script");
    expect(text).not.toContain("<");
    expect(text).not.toContain(String.fromCharCode(0x2028));
    expect(JSON.parse(text)).toEqual(data);
  });
});
