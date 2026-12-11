import { describe, expect, it } from "vitest";
import { evaluatePrivileges } from "./index.ts";

const base = { role: "nmh_app", isSuperuser: false, ownsAuditLog: false, hasMaintenance: false };

describe("evaluatePrivileges", () => {
  it("accepts the least-privilege app login", () => expect(evaluatePrivileges(base)).toEqual({ ok: true }));
  it("refuses a superuser", () => expect(evaluatePrivileges({ ...base, role: "postgres", isSuperuser: true })).toMatchObject({ ok: false }));
  it("refuses the schema owner", () => expect(evaluatePrivileges({ ...base, role: "nmh", ownsAuditLog: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/owns the schema/) }));
  it("refuses a role holding maintenance powers", () => expect(evaluatePrivileges({ ...base, hasMaintenance: true })).toMatchObject({ ok: false }));
});
