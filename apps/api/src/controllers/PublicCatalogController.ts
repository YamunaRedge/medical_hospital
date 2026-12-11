import type { Request, Response } from "express";
import type { PublicCatalogService } from "../services/PublicCatalogService.ts";
import { ApiError } from "../utils/ApiError.ts";

export class PublicCatalogController {
  constructor(private readonly service: PublicCatalogService) {}

  async departments(_req: Request, res: Response): Promise<void> {
    const result = await this.service.departments();
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(result);
  }

  async doctors(req: Request, res: Response): Promise<void> {
    const department = typeof req.query.department === "string" ? req.query.department : undefined;
    const result = await this.service.doctors(department);
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(result);
  }

  async serviceCategories(_req: Request, res: Response): Promise<void> {
    const result = await this.service.serviceCategories();
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(result);
  }

  async services(req: Request, res: Response): Promise<void> {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const department = typeof req.query.department === "string" ? req.query.department : undefined;
    const result = await this.service.services(category, department);
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(result);
  }

  async department(req: Request, res: Response): Promise<void> {
    const item = await this.service.department(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Department not found");
    res.status(200).json(item);
  }

  async doctor(req: Request, res: Response): Promise<void> {
    const item = await this.service.doctor(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Doctor not found");
    res.status(200).json(item);
  }

  async serviceDetail(req: Request, res: Response): Promise<void> {
    const item = await this.service.service(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Service not found");
    res.status(200).json(item);
  }

  async labCategories(_req: Request, res: Response): Promise<void> {
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(await this.service.labCategories());
  }

  async labTests(req: Request, res: Response): Promise<void> {
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(await this.service.labTests(category));
  }

  async labTest(req: Request, res: Response): Promise<void> {
    const item = await this.service.labTest(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Lab test not found");
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(item);
  }

  async packages(_req: Request, res: Response): Promise<void> {
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(await this.service.packages());
  }

  async package(req: Request, res: Response): Promise<void> {
    const item = await this.service.package(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Package not found");
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(item);
  }

  async gallery(req: Request, res: Response): Promise<void> {
    const site = typeof req.query.site === "string" ? req.query.site : undefined;
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(await this.service.gallery(site, category));
  }

  async schemes(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.schemes()); }
  async insurers(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.insurers()); }
  async faqs(req: Request, res: Response): Promise<void> {
    const scope = typeof req.query.scope === "string" ? req.query.scope : undefined;
    const department = typeof req.query.department === "string" ? req.query.department : undefined;
    const groupKey = typeof req.query.groupKey === "string" ? req.query.groupKey : undefined;
    res.status(200).json(await this.service.faqs(scope, department, groupKey));
  }
  async banners(req: Request, res: Response): Promise<void> {
    const placement = typeof req.query.placement === "string" ? req.query.placement : undefined;
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json(await this.service.banners(placement));
  }
  async camps(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.camps()); }
  async camp(req: Request, res: Response): Promise<void> {
    const item = await this.service.camp(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Camp not found");
    res.status(200).json(item);
  }
  async jobs(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.jobs()); }
  async job(req: Request, res: Response): Promise<void> {
    const item = await this.service.job(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Job not found");
    res.status(200).json(item);
  }
  async testimonials(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.testimonials()); }
  async accreditations(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.accreditations()); }
  async bloodStock(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.bloodStock()); }
  async consentNotices(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.consentNotices()); }
  async features(_req: Request, res: Response): Promise<void> { res.status(200).json(await this.service.features()); }
  async page(req: Request, res: Response): Promise<void> {
    const item = await this.service.pages(String(req.params.key));
    if (!item) throw new ApiError("not_found", "Page not found");
    res.status(200).json(item);
  }
  async opdToday(req: Request, res: Response): Promise<void> {
    const department = typeof req.query.department === "string" ? req.query.department : undefined;
    res.status(200).json(await this.service.opdToday(department));
  }
  async medicines(req: Request, res: Response): Promise<void> {
    const form = typeof req.query.form === "string" ? req.query.form : undefined;
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const rx = typeof req.query.rx === "string" ? req.query.rx : undefined;
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
    const cursor = typeof req.query.cursor === "string" ? req.query.cursor : undefined;
    res.status(200).json(await this.service.medicines(form, q, rx, Number.isFinite(limit) ? limit : undefined, cursor));
  }
  async medicine(req: Request, res: Response): Promise<void> {
    const item = await this.service.medicine(String(req.params.slug));
    if (!item) throw new ApiError("not_found", "Medicine not found");
    res.status(200).json(item);
  }
  async medicineForms(_req: Request, res: Response): Promise<void> {
    res.status(200).json(await this.service.medicineForms());
  }
  async search(req: Request, res: Response): Promise<void> {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 40;
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json({
      q,
      hits: q.length >= 2 ? (await this.service.search(q, limit)).items : [],
      tookMs: 0,
    });
  }
  async searchSuggest(req: Request, res: Response): Promise<void> {
    const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
    res.setHeader("cache-control", "public, max-age=5").setHeader("x-cache", "miss").status(200).json({
      q,
      hits: q.length >= 1 ? (await this.service.search(q, 8)).items : [],
      tookMs: 0,
    });
  }
}
