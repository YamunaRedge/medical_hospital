import type { PublicCatalogRepository } from "../repositories/PublicCatalogRepository.ts";

export class PublicCatalogService {
  constructor(private readonly repository: PublicCatalogRepository) {}

  departments() {
    return this.repository.departments();
  }

  doctors(department?: string) {
    return this.repository.doctors(department);
  }

  serviceCategories() {
    return this.repository.serviceCategories();
  }

  services(category?: string, department?: string) {
    return this.repository.services(category, department);
  }
  department(slug: string) { return this.repository.department(slug); }
  doctor(slug: string) { return this.repository.doctor(slug); }
  service(slug: string) { return this.repository.service(slug); }

  labCategories() { return this.repository.labCategories(); }
  labTests(category?: string) { return this.repository.labTests(category); }
  labTest(slug: string) { return this.repository.labTest(slug); }
  packages() { return this.repository.packages(); }
  package(slug: string) { return this.repository.package(slug); }
  gallery(site?: string, category?: string) { return this.repository.gallery(site, category); }
  schemes() { return this.repository.schemes(); }
  insurers() { return this.repository.insurers(); }
  faqs(scope?: string, department?: string, groupKey?: string) { return this.repository.faqs(scope, department, groupKey); }
  banners(placement?: string) { return this.repository.banners(placement); }
  camps() { return this.repository.camps(); }
  camp(slug: string) { return this.repository.camp(slug); }
  jobs() { return this.repository.jobs(); }
  job(slug: string) { return this.repository.job(slug); }
  testimonials() { return this.repository.testimonials(); }
  accreditations() { return this.repository.accreditations(); }
  bloodStock() { return this.repository.bloodStock(); }
  consentNotices() { return this.repository.consentNotices(); }
  features() { return this.repository.features(); }
  pages(key: string) { return this.repository.pages(key); }
  opdToday(department?: string) { return this.repository.opdToday(department); }
  medicines(form?: string, q?: string, rx?: string, limit?: number, cursor?: string) { return this.repository.medicines(form, q, rx, limit, cursor); }
  medicine(slug: string) { return this.repository.medicine(slug); }
  medicineForms() { return this.repository.medicineForms(); }
  search(q: string, limit?: number) { return this.repository.search(q, limit); }
}
