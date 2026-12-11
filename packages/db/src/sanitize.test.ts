import { describe, expect, it } from "vitest";
import { sanitizePrismaMessage } from "./index.ts";

describe("sanitizePrismaMessage", () => {
  it("removes host and port", () => {
    const out = sanitizePrismaMessage("Can't reach database server at 127.0.0.1:5432\n\nPlease make sure your database server is running");
    expect(out).not.toMatch(/127\.0\.0\.1|5432/);
    expect(out).toContain("[host]");
  });

  it("drops invocation dumps that carry argument values", () => {
    const msg = 'Invalid `prisma.patient.create()` invocation:\n{\n  data: { name: "Ravi Kumar", mobile: "9876543210" }\n}\nUnique constraint failed on the fields: (`uhid`)';
    const out = sanitizePrismaMessage(msg);
    expect(out).not.toMatch(/Ravi|9876543210/);
  });

  it("strips connection URLs and quoted values", () => {
    const out = sanitizePrismaMessage('Error querying postgresql://nmh_app:secret@db:5432/nmh for value "Lakshmi"');
    expect(out).not.toMatch(/secret|Lakshmi|nmh_app/);
  });

  it("bounds the length", () => {
    expect(sanitizePrismaMessage("x".repeat(5000)).length).toBeLessThanOrEqual(200);
  });
});
