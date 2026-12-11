import { describe, expect, it } from "vitest";
import { canUsePortal, PERMISSION_KEYS, PORTAL_KEYS, PORTAL_ROLES, PRIVILEGED_ROLES, ROLE_KEYS, ROLE_PERMISSIONS, permissionsFor } from "./rbac.ts";

describe("RBAC catalogue", () => {
  it("has the ten roles from BUILD_PROMPT 4.2, plus viewer (owner's admin spec, 2026-11-16)", () => {
    expect([...ROLE_KEYS].sort()).toEqual(["admin", "billing", "content_editor", "doctor", "lab", "patient", "pharmacist", "reception", "referrer", "super_admin", "viewer"].sort());
  });

  it("every granted permission exists; super_admin holds all; admin holds all but the super-only ones", () => {
    for (const r of ROLE_KEYS) for (const p of ROLE_PERMISSIONS[r]) expect(PERMISSION_KEYS, `${r}:${p}`).toContain(p);
    expect(new Set(ROLE_PERMISSIONS.super_admin)).toEqual(new Set(PERMISSION_KEYS));
    const missing = PERMISSION_KEYS.filter((p) => !ROLE_PERMISSIONS.admin.includes(p)).sort();
    expect(missing).toEqual(["audit.export", "role.assign.privileged", "setting.secret.edit"]);
  });

  it("only super_admin can grant privileged roles, export audit or edit secrets", () => {
    for (const r of ROLE_KEYS.filter((k) => k !== "super_admin")) {
      for (const p of ["role.assign.privileged", "audit.export", "setting.secret.edit"] as const) expect(ROLE_PERMISSIONS[r].includes(p), `${r}:${p}`).toBe(false);
    }
    expect(PRIVILEGED_ROLES).toEqual(["admin", "super_admin"]);
  });

  it("patients and referrers hold no staff permissions", () => {
    expect([...permissionsFor(["patient"])]).toEqual(["file.upload.prescription"]);
    expect([...permissionsFor(["referrer"])].sort()).toEqual(["referral.create", "referral.read.own"]);
  });

  it("each portal admits its own role only; admin portal admits editors and admins", () => {
    for (const p of PORTAL_KEYS) expect(PORTAL_ROLES[p].length).toBeGreaterThan(0);
    expect(canUsePortal(["doctor"], "portal_doctor")).toBe(true);
    expect(canUsePortal(["doctor"], "portal_lab")).toBe(false);
    expect(canUsePortal(["patient"], "portal_admin")).toBe(false);
    expect(canUsePortal(["content_editor"], "portal_admin")).toBe(true);
    // Admin portal roles from the owner's admin spec; Viewer only there.
    for (const r of ["reception", "lab", "viewer"] as const) expect(canUsePortal([r], "portal_admin")).toBe(true);
    expect(canUsePortal(["viewer"], "portal_reception")).toBe(false);
    expect(canUsePortal(["doctor"], "portal_admin")).toBe(false);
  });

  it("viewer is read only: no edit, manage, create, upload, write or other changing permission", () => {
    const changing = /\.(edit|manage|create|upload|write|publish|assign|verify|release|enter|collect|dispense|record|perform|merge|checkin|cancel|export)\b|^(order|refund|bill)\.create$/;
    const bad = [...permissionsFor(["viewer"])].filter((p) => changing.test(p));
    expect(bad).toEqual([]);
    expect(permissionsFor(["viewer"]).has("content.read")).toBe(true);
    expect(canUsePortal(["super_admin"], "portal_billing")).toBe(false);
  });
});
