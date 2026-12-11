export function telHref(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const formatted = value.replace(/\(.*\)/, "").trim();
  if (!/^[\d+\s().-]+$/.test(formatted)) return null;

  const number = formatted.replace(/[^\d+]/g, "");
  const digits = number.replace(/\D/g, "");
  if (digits.length < 3 || digits.length > 15) return null;
  if (number.includes("+") && (!number.startsWith("+") || (number.match(/\+/g)?.length ?? 0) > 1)) return null;

  return `tel:${number}`;
}
