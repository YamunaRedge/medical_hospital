/** Domain services built once per app from its deps (shared by every route plugin). */
import type { Deps } from "../deps.ts";
import { PublicCache } from "../lib/cache.ts";
import { AlertHub } from "./alerts.ts";
import { AppointmentService } from "./appointments.ts";
import { BillingService } from "./billing.ts";
import { CatalogService } from "./catalog.ts";
import { ClinicalService } from "./clinical.ts";
import { CollegeService } from "./college.ts";
import { FrontDeskService } from "./frontdesk.ts";
import { LabService } from "./lab.ts";
import { PatientService } from "./patients.ts";
import { PharmacyService } from "./pharmacy.ts";
import { PlainService } from "./plain.ts";
import { PublicService } from "./public.ts";
import { QueueHub, QueueService } from "./queue.ts";
import { SearchService } from "./search.ts";
import { SiteService } from "./site.ts";
import { StoreService } from "./stores.ts";

export interface Services {
  cache: PublicCache;
  catalog: CatalogService;
  plain: PlainService;
  public: PublicService;
  search: SearchService;
  patients: PatientService;
  queue: QueueService;
  hub: QueueHub;
  alerts: AlertHub;
  appointments: AppointmentService;
  clinical: ClinicalService;
  lab: LabService;
  pharmacy: PharmacyService;
  billing: BillingService;
  stores: StoreService;
  frontdesk: FrontDeskService;
  college: CollegeService;
  site: SiteService;
}

export function buildServices(deps: Deps): Services {
  const cache = new PublicCache(deps.redis, deps.config.redisPrefix);
  const patients = new PatientService(deps);
  const queue = new QueueService(deps);
  const reachable = patients.reachable.bind(patients);
  const billing = new BillingService(deps, reachable);
  const publicSvc = new PublicService(deps, cache);
  return {
    cache,
    catalog: new CatalogService(deps, cache),
    plain: new PlainService(deps, cache),
    public: publicSvc,
    search: new SearchService(deps, cache),
    patients,
    queue,
    hub: new QueueHub(deps.redis, deps.config.redisPrefix),
    alerts: new AlertHub(deps.redis, deps.config.redisPrefix),
    appointments: new AppointmentService(deps, patients, queue),
    clinical: new ClinicalService(deps),
    lab: new LabService(deps, reachable),
    pharmacy: new PharmacyService(deps, reachable, cache),
    billing,
    stores: new StoreService(deps, billing, reachable),
    frontdesk: new FrontDeskService(deps),
    college: new CollegeService(deps),
    site: new SiteService(deps, cache, reachable, publicSvc),
  };
}
