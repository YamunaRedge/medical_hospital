/**
 * JSON for a JSON-LD <script>. The data contains editor-entered text (names, FAQ answers), so "<"
 * is escaped: otherwise a stored "</script><script>..." would close the tag and run on the site.
 * U+2028/U+2029 are escaped too (valid in JSON, line breaks in older JS parsers).
 */
const LS = new RegExp(String.fromCharCode(0x2028), "g");
const PS = new RegExp(String.fromCharCode(0x2029), "g");

export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c").replace(LS, "\\u2028").replace(PS, "\\u2029");
