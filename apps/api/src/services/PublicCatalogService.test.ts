import { describe, expect, it, vi } from "vitest";
import type { DatabaseConnection } from "../database/connection.ts";
import { PublicCatalogRepository } from "../repositories/PublicCatalogRepository.ts";
import { PublicCatalogService } from "./PublicCatalogService.ts";

describe("PublicCatalogService", () => {
  it("returns an empty departments list from an empty published catalog", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    const service = new PublicCatalogService(new PublicCatalogRepository(db));
    await expect(service.departments()).resolves.toEqual({ items: [] });
  });

  it("returns an empty doctors list from an empty published catalog", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    const service = new PublicCatalogService(new PublicCatalogRepository(db));
    await expect(service.doctors()).resolves.toEqual({ items: [] });
  });

  it("uses the mapped repository image when a published gallery item has no available media", async () => {
    const db = {
      query: vi.fn().mockResolvedValue({
        rows: [{ id: "hero-1", category: "hero", media: null, mediaId: "missing-media", mock: true, status: "published" }],
      }),
    } as unknown as DatabaseConnection;

    const result = await new PublicCatalogRepository(db, "/assets").gallery("hospital", "hero");

    expect(result.items[0]?.media).toMatchObject({
      url: "/assets/photos/building-front.webp",
      altEn: "Hospital building",
    });
  });

  it("passes a department slug to the parameterized doctors query", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    const service = new PublicCatalogService(new PublicCatalogRepository(db));
    await service.doctors("cardiology");
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("dep.\"slug\" = $1"), ["cardiology", "nmh-public"]);
  });

  it("queries only published departments", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    await new PublicCatalogService(new PublicCatalogRepository(db)).departments();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("d.\"status\" = 'published'"), ["nmh-public"]);
  });

  it("loads a department with parameterized slug and empty optional relationships", async () => {
    const row = {
      id: "dept-1",
      slug: "radiology",
      status: "published",
      createdAt: new Date("2025-01-01T00:00:00.000Z"),
      heroMediaId: null,
      hero: null,
      doctors: [],
      services: [],
      faqs: [],
    };
    const db = { query: vi.fn().mockResolvedValue({ rows: [row] }) } as unknown as DatabaseConnection;

    const result = await new PublicCatalogRepository(db).department("radiology");

    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining(`'key', fo."key")`),
      ["radiology", "nmh-public"],
    );
    expect(result).toEqual({
      id: "dept-1",
      slug: "radiology",
      doctors: [],
      services: [],
      faqs: [],
      heroMedia: null,
    });
  });

  it("queries only published doctors", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    await new PublicCatalogService(new PublicCatalogRepository(db)).doctors();
    expect(db.query).toHaveBeenCalledWith(expect.any(String), [null, "nmh-public"]);
  });

  it("returns an empty service category list", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    const service = new PublicCatalogService(new PublicCatalogRepository(db));
    await expect(service.serviceCategories()).resolves.toEqual({ items: [] });
  });

  it("sorts service categories by sortOrder and slug", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    await new PublicCatalogService(new PublicCatalogRepository(db)).serviceCategories();
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining('ORDER BY "sortOrder" ASC, "slug" ASC'));
  });

  it("returns an empty services list", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    const service = new PublicCatalogService(new PublicCatalogRepository(db));
    await expect(service.services()).resolves.toEqual({ items: [] });
  });

  it("passes category and department filters to the parameterized services query", async () => {
    const db = { query: vi.fn().mockResolvedValue({ rows: [] }) } as unknown as DatabaseConnection;
    await new PublicCatalogService(new PublicCatalogRepository(db)).services("diagnostics", "cardiology");
    expect(db.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE s."status" = \'published\''),
      ["nmh-public", "diagnostics", "cardiology"],
    );
  });
});
