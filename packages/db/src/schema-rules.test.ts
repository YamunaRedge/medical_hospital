/**
 * Static rules over prisma/schema.prisma (BUILD_PROMPT 4.1/4.2, Milestone 1 gate):
 * unique UHID, every FK indexed, money as Int paise, te/en pairs on public content,
 * MOCK flag on seedable tables, and every 4.2 module/model present.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isIndexed, parseSchema, type ModelDef } from "./schema-text.ts";

const schemaPath = fileURLToPath(new URL("../prisma/schema.prisma", import.meta.url));
const schema = parseSchema(readFileSync(schemaPath, "utf8"));
const models = [...schema.models.values()];
const model = (n: string): ModelDef => {
  const m = schema.models.get(n);
  if (!m) throw new Error(`model ${n} missing`);
  return m;
};

describe("schema parser sanity", () => {
  it("parsed a realistic number of models and enums", () => {
    expect(models.length).toBeGreaterThan(100);
    expect(schema.enums.size).toBeGreaterThan(30);
  });
  it("found the foreign keys (so the FK-index rule is not vacuous)", () => {
    const fks = models.flatMap((m) => m.fields.filter((f) => f.relationFields));
    expect(fks.length).toBeGreaterThan(150);
  });
  it("detects an unindexed FK in a synthetic schema", () => {
    const s = parseSchema(`model A {\n id String @id\n bId String\n b B @relation(fields: [bId], references: [id])\n}\nmodel B {\n id String @id\n a A[]\n}\n`);
    const a = s.models.get("A")!;
    expect(isIndexed(a, ["bId"])).toBe(false);
  });
});

describe("BUILD_PROMPT 4.2: every module's models exist", () => {
  const required: Record<string, string[]> = {
    identity: ["User", "Role", "Permission", "UserRole", "RolePermission", "Session", "LoginAttempt", "PatientOtp", "TotpSecret", "AuthExchangeCode"],
    patients: ["Patient", "FamilyLink", "Consent", "DataRequest", "PatientSchemeCard"],
    catalog: [
      "Department", "Doctor", "DoctorSchedule", "DoctorLeave", "Service", "ServiceCategory", "Package", "PackageItem",
      "LabTest", "LabCategory", "Scheme", "Insurer", "Faq", "Banner", "GalleryItem", "Camp", "Job", "JobApplication",
      "Testimonial", "Page", "ContentBlock", "ContentVersion", "MediaAsset", "Holiday", "PopupRule", "Accreditation",
    ],
    appointments: ["Appointment", "Waitlist"],
    queue: ["QueueToken", "QueueStat"],
    visits: ["Visit", "ConsultationNote", "Order", "Prescription", "PrescriptionItem", "FollowUp"],
    lab: ["LabOrder", "LabOrderItem", "Sample", "LabResult", "LabReport", "LabConsumable", "LabConsumableMovement"],
    pharmacy: ["Medicine", "StockBatch", "PharmacyOrder", "PharmacyOrderItem", "Substitution", "StockMovement"],
    billing: ["Bill", "BillLine", "Payment", "PaymentIntent", "Refund", "Receipt", "SchemeClaim", "DailyCashClose", "WebhookEvent"],
    stores: ["Cart", "CartItem", "StoreOrder"],
    ambulance: ["AmbulanceRequest", "Vehicle", "Driver"],
    referrals: ["Referrer", "Referral"],
    feedback: ["Feedback", "Complaint"],
    admissions: ["Course", "Intake", "Enquiry", "Application", "ApplicationDocument", "Notice", "Event", "EventRegistration", "Faculty", "CollegeDepartment", "Alumni"],
    bloodbank: ["BloodStock", "DonorRegistration", "BloodRequest"],
    notifications: ["NotificationTemplate", "Message", "NotificationPreference"],
    audit: ["AuditLog"],
    outbox: ["OutboxEvent", "ProcessedEvent", "DeadLetter"],
    analytics: ["DailyRollup"],
    search: ["SearchSynonym"],
    settings: ["Setting", "FeatureFlag"],
    files: ["FileObject"],
    idempotency: ["IdempotencyRecord"],
  };
  for (const [mod, names] of Object.entries(required)) {
    it(`${mod}: ${names.length} models`, () => {
      const missing = names.filter((n) => !schema.models.has(n));
      expect(missing).toEqual([]);
    });
  }
});

describe("constraints the owner expects", () => {
  it("Patient.uhid is unique and required", () => {
    const f = model("Patient").fields.find((x) => x.name === "uhid");
    expect(f?.optional).toBe(false);
    expect(f?.attrs).toMatch(/@unique/);
  });

  it("every foreign-key column set is the leading part of an index", () => {
    const unindexed: string[] = [];
    for (const m of models) {
      for (const f of m.fields) {
        if (f.relationFields && !isIndexed(m, f.relationFields)) unindexed.push(`${m.name}(${f.relationFields.join(",")})`);
      }
    }
    expect(unindexed).toEqual([]);
  });

  it("money is integer paise: *Paise fields are Int, and no money-like field escapes the suffix", () => {
    const bad: string[] = [];
    const moneyLike = /(price|fee|amount|cost|mrp|total|paid|discount|refunded|expected|counted|variance|tariff|charge)/i;
    for (const m of models) {
      for (const f of m.fields) {
        // Int for amounts; BigInt only for aggregate rollups that can exceed 2^31 paise.
        if (f.name.endsWith("Paise") && f.type !== "Int" && !(f.type === "BigInt" && m.name === "DailyRollup")) bad.push(`${m.name}.${f.name} is ${f.type}`);
        if (!f.name.endsWith("Paise") && moneyLike.test(f.name) && ["Int", "Float", "Decimal", "BigInt"].includes(f.type)) {
          bad.push(`${m.name}.${f.name} looks like money but is not *Paise`);
        }
        if (f.type === "Float" && moneyLike.test(f.name)) bad.push(`${m.name}.${f.name} uses Float for money`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("every Telugu text field has an English partner (or a canonical base field)", () => {
    const bad: string[] = [];
    for (const m of models) {
      const names = new Set(m.fields.map((f) => f.name));
      for (const f of m.fields) {
        if (f.type !== "String") continue;
        const te = /^(.+)Te$/.exec(f.name);
        const en = /^(.+)En$/.exec(f.name);
        if (te && !names.has(`${te[1]}En`) && !names.has(te[1] ?? "")) bad.push(`${m.name}.${f.name} has no ${te[1]}En`);
        if (en && !names.has(`${en[1]}Te`)) bad.push(`${m.name}.${f.name} has no ${en[1]}Te`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("every publishable (public) content model has te/en text", () => {
    const bad: string[] = [];
    for (const m of models) {
      if (!m.fields.some((f) => f.type === "PublishStatus")) continue;
      const hasPair = m.fields.some((f) => f.name.endsWith("Te")) && m.fields.some((f) => f.name.endsWith("En"));
      const hasLower = m.fields.some((f) => f.name === "te") && m.fields.some((f) => f.name === "en");
      if (!hasPair && !hasLower && m.name !== "Insurer" && m.name !== "PopupRule") bad.push(m.name);
    }
    expect(bad).toEqual([]);
  });

  it("every seedable table carries a mock flag", () => {
    // System/config tables that are never seeded with MOCK rows. Join rows
    // disappear with their parents through ON DELETE CASCADE.
    const noMock = new Set([
      "Role", "Permission", "UserRole", "RolePermission", "Session", "LoginAttempt", "PatientOtp", "TotpSecret",
      "AuthExchangeCode", "IdempotencyRecord", "DoctorDepartment", "ServiceDoctor", "ServiceLabTest", "PackageDepartment",
      "PackageItem", "ContentVersion", "PrescriptionItem", "FollowUp", "LabOrderItem", "Sample",
      "LabReport", "PharmacyOrderItem", "BillLine", "WebhookEvent",
      "DailyCashClose", "Cart", "CartItem", "QueueStat", "ApplicationDocument", "NotificationPreference",
      "OutboxEvent", "ProcessedEvent", "DeadLetter", "DailyRollup", "FeatureFlag",
    ]);
    const missing = models.filter((m) => !noMock.has(m.name) && !m.fields.some((f) => f.name === "mock")).map((m) => m.name);
    expect(missing).toEqual([]);
  });

  it("double booking is impossible: unique (doctorId, slotStart, activeSlot) on Appointment", () => {
    expect(isIndexed(model("Appointment"), ["doctorId", "slotStart", "activeSlot"])).toBe(true);
  });

  it("idempotency keys are unique", () => {
    expect(model("PaymentIntent").fields.find((f) => f.name === "idempotencyKey")?.attrs).toMatch(/@unique/);
    expect(isIndexed(model("IdempotencyRecord"), ["key", "route", "actorKey"])).toBe(true);
    expect(isIndexed(model("WebhookEvent"), ["provider", "providerEventId"])).toBe(true);
    expect(isIndexed(model("ProcessedEvent"), ["consumer", "eventId"])).toBe(true);
  });

  it("clinical, financial and consent records are never cascade-deleted through a parent", () => {
    const protectedModels = [
      "ConsultationNote", "LabResult", "LabReport", "LabOrderItem", "Sample", "PrescriptionItem", "FollowUp",
      "Consent", "DataRequest", "BillLine", "Payment", "Refund", "PharmacyOrderItem", "StockMovement", "Receipt",
    ];
    const cascades = protectedModels.flatMap((n) =>
      model(n).fields.filter((f) => f.relationFields && /onDelete:\s*Cascade/.test(f.attrs)).map((f) => `${n}.${f.name}`),
    );
    expect(cascades).toEqual([]);
  });

  it("every staff actor column (*ById, actorUserId, authorUserId) is a real foreign key to User", () => {
    const missing: string[] = [];
    for (const m of models) {
      const fkCols = new Set(m.fields.flatMap((f) => f.relationFields ?? []));
      for (const f of m.fields) {
        if (/(ById|^actorUserId|^authorUserId)$/.test(f.name) && m.name !== "AuditLog" && !fkCols.has(f.name)) missing.push(`${m.name}.${f.name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("status fields are enums, not free strings", () => {
    const free = models.flatMap((m) => m.fields.filter((f) => f.name === "status" && f.type === "String").map((f) => `${m.name}.${f.name}`));
    expect(free).toEqual([]);
  });

  it("encrypted clinical fields are marked *Enc with a keyId", () => {
    for (const [m, f] of [["ConsultationNote", "bodyEnc"], ["LabResult", "valuesEnc"], ["TotpSecret", "secretEnc"]] as const) {
      const fields = model(m).fields.map((x) => x.name);
      expect(fields).toContain(f);
      expect(fields).toContain("keyId");
    }
  });
});

describe("raw-SQL migration", () => {
  const migrationsDir = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
  const dirs = readdirSync(migrationsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const raw = readFileSync(`${migrationsDir}${dirs.find((d) => d.includes("constraints"))}/migration.sql`, "utf8");

  it("migrations are ordered init -> constraints -> protected-rows guard -> immutable flags", () => {
    expect(dirs[0]).toMatch(/_init$/);
    expect(dirs[1]).toMatch(/_constraints_and_audit_guard$/);
    expect(dirs[2]).toMatch(/_protected_rows_delete_guard$/);
    expect(dirs[3]).toMatch(/_protected_rows_immutable_flags$/);
  });

  describe("hard-delete guard coverage (parsed from the SQL arrays, not from any quoted word)", () => {
    const sqlOf = (part: string) => readFileSync(`${migrationsDir}${dirs.find((d) => d.includes(part))}/migration.sql`, "utf8");
    const guard = sqlOf("protected_rows_delete_guard");
    const flags = sqlOf("protected_rows_immutable_flags");
    /** Names in `<name> text[] := ARRAY[ 'A', 'B' ];` */
    const flatArray = (sql: string, name: string) => {
      const m = new RegExp(`\\b${name} text\\[\\] := ARRAY\\[([^\\]]*)\\];`).exec(sql);
      expect(m, `${name} array`).not.toBeNull();
      return [...m![1]!.matchAll(/'(\w+)'/g)].map((x) => x[1]!);
    };
    /** First column of every row in `children text[][] := ARRAY[ ARRAY['A', ...], ... ];` */
    const childTables = (sql: string) => {
      const m = /\bchildren text\[\]\[\] := ARRAY\[([\s\S]*?)\];/.exec(sql);
      expect(m, "children array").not.toBeNull();
      return [...m![1]!.matchAll(/ARRAY\['(\w+)'/g)].map((x) => x[1]!);
    };
    const direct = [...flatArray(guard, "direct"), ...flatArray(flags, "new_flagged")];
    const children = childTables(guard);
    const neverDeleted = flatArray(flags, "never_deleted");

    const requiredFlagged = ["Patient", "Consent", "DataRequest", "Appointment", "Visit", "ConsultationNote", "Prescription", "LabOrder",
      "LabResult", "Bill", "Payment", "PaymentIntent", "Refund", "Receipt", "SchemeClaim", "PharmacyOrder", "StockMovement",
      "LabConsumableMovement", "Order", "StoreOrder"];
    const requiredChildren = ["BillLine", "PrescriptionItem", "LabOrderItem", "LabReport", "Sample", "PharmacyOrderItem", "FollowUp"];
    const requiredNeverDeleted = ["DailyCashClose", "WebhookEvent"];

    it.each(requiredFlagged)("%s: delete-guarded by its own mock flag", (t) => {
      expect(schema.models.get(t)?.fields.some((f) => f.name === "mock"), `${t}.mock`).toBe(true);
      expect(direct).toContain(t);
    });
    it.each(requiredChildren)("%s: delete-guarded through its parent", (t) => expect(children).toContain(t));
    it.each(requiredNeverDeleted)("%s: never deletable", (t) => expect(neverDeleted).toContain(t));

    it("every flagged table has an immutable mock flag; every child has an immutable parent key", () => {
      expect([...flatArray(flags, "flagged")].sort()).toEqual([...direct].sort());
      expect(childTables(flags).sort()).toEqual([...children].sort());
    });
  });

  it("every column referenced by a hand-written CHECK/EXCLUDE exists on that table", () => {
    const problems: string[] = [];
    const stmts = raw.split(";").map((s) => s.trim()).filter((s) => /^ALTER TABLE\s+"\w+"\s+ADD CONSTRAINT/.test(s));
    expect(stmts.length).toBeGreaterThan(60);
    for (const s of stmts) {
      const [, table, cname] = /^ALTER TABLE\s+"(\w+)"\s+ADD CONSTRAINT\s+"(\w+)"/.exec(s)!;
      const m = schema.models.get(table!);
      if (!m) {
        problems.push(`${cname}: table ${table} not in schema`);
        continue;
      }
      const cols = new Set(m.fields.map((f) => f.name));
      const body = s.slice(s.indexOf(cname!) + cname!.length + 1);
      for (const [, ident] of body.matchAll(/"(\w+)"/g)) {
        if (!cols.has(ident!)) problems.push(`${cname}: "${ident}" is not a column of ${table}`);
      }
      if (cname!.length > 63) problems.push(`${cname}: name longer than 63 chars`);
    }
    expect(problems).toEqual([]);
  });

  it("nullable marker columns are only tested NULL-safely (IS TRUE / IS NULL), so a NULL can never pass a CHECK", () => {
    const sql = raw.replace(/--[^\n]*/g, ""); // comments are not executable SQL; line numbers are preserved
    const unsafe = [...sql.matchAll(/"(activeSlot|isPrimary|active|isActive)"(?!\s+IS\b)/g)].map((m) => {
      const line = sql.slice(0, m.index).split("\n").length;
      return `line ${line}: "${m[1]}"`;
    });
    expect(unsafe).toEqual([]);
  });

  it("enum literals used in CHECKs exist in the schema enums", () => {
    const text = readFileSync(schemaPath, "utf8");
    for (const lit of ["cancelled", "published", "active", "department", "doctor", "service", "general", "college"]) {
      expect(text, lit).toMatch(new RegExp(`^\\s+${lit}\\s*$`, "m"));
    }
  });

  it.each([
    ["stock never negative", /"StockBatch_qty_nonneg"\s+CHECK \("qty" >= 0\)/],
    ["paise non-negative loop", /column_name LIKE '%Paise'/],
    ["audit append-only trigger", /BEFORE UPDATE OR DELETE ON "AuditLog"/],
    ["audit truncate guard", /BEFORE TRUNCATE ON "AuditLog"/],
    ["active slot invariant", /"Appointment_active_slot_chk"/],
    ["rating 1..5", /"Feedback_rating_chk"\s+CHECK \("rating" BETWEEN 1 AND 5\)/],
  ])("contains %s", (_name, re) => expect(raw).toMatch(re));
});
