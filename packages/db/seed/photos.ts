/**
 * Owner-supplied photos (assets/photos/cutouts, assets/photos/web) into the media library, WITHOUT a
 * full re-seed. Idempotent: a file already uploaded (same storage key) is reused, never duplicated.
 * Only MOCK rows are changed, and only while they still show a MOCK picture: anything an editor set
 * in the admin portal is left alone.
 *  - Heads of Department: portrait cut-outs (background removed) for the HODs of the first five
 *    featured departments, matched by the doctor's gender; a HOD with no matching photo keeps the
 *    drawn placeholder.
 *  - Department heroes: scene photos for departments they fit.
 *  - Hospital gallery: the scene photos as extra published items.
 * Stock photos stand in for real staff in this DEMO; replace them via the admin media library.
 */
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { PrismaClient } from "@prisma/client";
import { POSTER_PLACEMENT, POSTERS } from "./posters.ts";
import type { SeedEnv } from "./seed.ts";

type Photo = { file: string; w: number; h: number; te: string; en: string };

/** Background-removed portraits (transparent WebP), by the gender they show. */
export const PORTRAITS: (Photo & { gender: "male" | "female" })[] = [
  { file: "assets/photos/cutouts/hod-male-1.webp", w: 1048, h: 1400, gender: "male", te: "డాక్టర్ ఫోటో", en: "Doctor portrait" },
  { file: "assets/photos/cutouts/hod-female-1.webp", w: 1116, h: 1400, gender: "female", te: "డాక్టర్ ఫోటో", en: "Doctor portrait" },
  { file: "assets/photos/cutouts/hod-male-2.webp", w: 1033, h: 1400, gender: "male", te: "డాక్టర్ ఫోటో", en: "Doctor portrait" },
  { file: "assets/photos/cutouts/hod-male-3.webp", w: 953, h: 1400, gender: "male", te: "డాక్టర్ ఫోటో", en: "Doctor portrait" },
];

/** Scene photos: where they fit as department heroes, and their gallery category. */
export const SCENES: (Photo & { departments: string[]; gallery: string })[] = [
  { file: "assets/photos/web/operation-theatre-team.webp", w: 2400, h: 1600, departments: ["cardiology"], gallery: "equipment", te: "ఆపరేషన్ థియేటర్ బృందం", en: "Operation theatre team" },
  { file: "assets/photos/web/operation-theatre-surgeon.webp", w: 1600, h: 2400, departments: ["general-surgery"], gallery: "equipment", te: "ఆపరేషన్ థియేటర్‌లో సర్జన్", en: "Surgeon in the operation theatre" },
  { file: "assets/photos/web/ward-beds.webp", w: 2400, h: 1501, departments: ["general-medicine"], gallery: "wards", te: "జనరల్ వార్డు", en: "General ward" },
  { file: "assets/photos/web/x-ray-hand.webp", w: 1920, h: 2400, departments: ["orthopaedics"], gallery: "equipment", te: "ఎక్స్-రే", en: "X-ray" },
  { file: "assets/photos/web/waiting-area.webp", w: 1601, h: 2400, departments: [], gallery: "campus", te: "వేచి ఉండే ప్రదేశం", en: "Waiting area" },
  { file: "assets/photos/web/stethoscope.webp", w: 1600, h: 2400, departments: [], gallery: "equipment", te: "స్టెతస్కోప్", en: "Stethoscope" },
];

/**
 * Home hero slideshow (gallery category "hero", shown in sortOrder; editors re-order or replace them in the
 * admin gallery). Only large photos: the hero fills the screen.
 */
export const HERO_SLIDES: Photo[] = [
  { file: "assets/photos/building-front.webp", w: 3840, h: 2880, te: "నారాయణ ఆసుపత్రి భవనం", en: "Narayana Hospital building" },
  { file: "assets/photos/web/patient-5.webp", w: 2400, h: 1600, te: "రోగికి బీపీ చూస్తున్న నర్సు", en: "A nurse checking a patient's blood pressure" },
  { file: "assets/photos/web/operation-theatre-team.webp", w: 2400, h: 1600, te: "ఆపరేషన్ థియేటర్ బృందం", en: "Operation theatre team" },
  { file: "assets/photos/web/patient-4.webp", w: 2400, h: 1600, te: "వార్డులో నవ్వుతున్న చిన్నారి", en: "A smiling child in the ward" },
  { file: "assets/photos/web/ward-beds.webp", w: 2400, h: 1501, te: "జనరల్ వార్డు", en: "General ward" },
  // Owner's choice (2026-11-14): shown in the hero although small (800 px wide), so slightly soft full-screen.
  { file: "assets/photos/web/patient-3.webp", w: 800, h: 449, te: "కోలుకున్న రోగి", en: "A recovering patient" },
];

/** Virtual tour stops that have a photo (gallery category "tour-<stop>"); the others show a placeholder. */
export const TOUR_PHOTOS: [stop: string, file: string][] = [
  ["entrance", "assets/photos/building-front.webp"],
  ["reception", "assets/photos/web/waiting-area.webp"],
  ["opd", "assets/photos/web/patient-5.webp"],
  ["emergency", "assets/photos/web/emergency-entrance.webp"],
  ["theatres", "assets/photos/web/operation-theatre-team.webp"],
  ["wards", "assets/photos/web/ward-beds.webp"],
];

/** Emergency entrance (gallery category "emergency"): the home page emergency banner. */
export const EMERGENCY_PHOTO: Photo = { file: "assets/photos/web/emergency-entrance.webp", w: 670, h: 394, te: "అత్యవసర విభాగం ప్రవేశం, అంబులెన్స్", en: "Emergency entrance with an ambulance" };

/**
 * Patient photos for the "Patients speak" stories. STOCK pictures for the demo only: patient-1/2 are
 * stock previews and patient-3 carries a stock watermark. Replace every one with a real, consented photo
 * (or a licensed one) before launch.
 */
export const PATIENT_PHOTOS: Photo[] = [
  { file: "assets/photos/web/patient-1.webp", w: 612, h: 408, te: "నవ్వుతున్న రోగి", en: "A smiling patient" },
  { file: "assets/photos/web/patient-2.webp", w: 612, h: 408, te: "నర్సుతో పెద్దావిడ", en: "An elderly patient with a nurse" },
  { file: "assets/photos/web/patient-3.webp", w: 800, h: 449, te: "కోలుకున్న రోగి", en: "A recovering patient" },
  { file: "assets/photos/web/patient-4.webp", w: 2400, h: 1600, te: "వార్డులో నవ్వుతున్న చిన్నారి", en: "A smiling child in the ward" },
  { file: "assets/photos/web/patient-5.webp", w: 2400, h: 1600, te: "రోగికి బీపీ చూస్తున్న నర్సు", en: "A nurse checking a patient's blood pressure" },
];

/**
 * MOCK patient stories (made up for the demo; marked mock and as samples on the site). No medical claims
 * or results, only the visit experience. `photo` indexes PATIENT_PHOTOS; stories without one are text only.
 */
export const SAMPLE_STORIES: { name: [string, string]; dept: string; photo?: number; en: string; te: string }[] = [
  { name: ["Venkata Rao, Nellore", "వెంకట రావు, నెల్లూరు"], dept: "cardiology", photo: 2, en: "The doctor explained everything slowly in Telugu. My family knew what was happening at every step.", te: "డాక్టర్ గారు తెలుగులో నెమ్మదిగా అన్నీ వివరించారు. ప్రతి దశలో ఏం జరుగుతోందో మా కుటుంబానికి తెలిసింది." },
  { name: ["Padma, Kavali", "పద్మ, కావలి"], dept: "general-medicine", photo: 1, en: "The nurses checked on my mother every hour. We never felt alone in the ward.", te: "నర్సులు ప్రతి గంటకు మా అమ్మను చూసుకున్నారు. వార్డులో మేము ఎప్పుడూ ఒంటరిగా అనిపించలేదు." },
  { name: ["Srinivasulu, Gudur", "శ్రీనివాసులు, గూడూరు"], dept: "orthopaedics", en: "Booking on the website was easy, and the token number on WhatsApp saved us hours of waiting.", te: "వెబ్‌సైట్‌లో బుకింగ్ సులభంగా అయింది. వాట్సాప్‌లో వచ్చిన టోకెన్ నంబర్ వల్ల గంటల తరబడి వేచి ఉండాల్సిన అవసరం రాలేదు." },
  { name: ["Ravi's family, Atmakur", "రవి కుటుంబం, ఆత్మకూరు"], dept: "paediatrics", photo: 3, en: "Our son was scared, but the children's ward team made him laugh. He calls them his friends now.", te: "మా బాబు భయపడ్డాడు, కానీ పిల్లల వార్డు సిబ్బంది వాడిని నవ్వించారు. ఇప్పుడు వాళ్లను తన స్నేహితులు అంటాడు." },
  { name: ["Kumari, Buchireddypalem", "కుమారి, బుచ్చిరెడ్డిపాలెం"], dept: "obstetrics-gynaecology", en: "From the first check-up to the delivery, the same team looked after me. That gave me courage.", te: "మొదటి పరీక్ష నుండి కాన్పు వరకు ఒకే బృందం నన్ను చూసుకుంది. అది నాకు ధైర్యాన్ని ఇచ్చింది." },
  { name: ["Mohammed Rafi, Nellore", "మహమ్మద్ రఫీ, నెల్లూరు"], dept: "general-surgery", photo: 4, en: "The Aarogyasri desk handled all the papers. We did not pay anything we were not told about.", te: "ఆరోగ్యశ్రీ డెస్క్ అన్ని పత్రాలు చూసుకుంది. ముందుగా చెప్పని ఏ ఖర్చూ మేము చెల్లించలేదు." },
  { name: ["Lakshmamma, Sullurpeta", "లక్ష్మమ్మ, సూళ్లూరుపేట"], dept: "nephrology", en: "Dialysis three times a week is hard, but the staff remember my name and always ask about my grandchildren.", te: "వారానికి మూడుసార్లు డయాలసిస్ కష్టమే, కానీ సిబ్బంది నా పేరు గుర్తుంచుకుని ఎప్పుడూ మా మనవళ్ల గురించి అడుగుతారు." },
  { name: ["Prasad, Venkatagiri", "ప్రసాద్, వెంకటగిరి"], dept: "emergency-medicine", photo: 0, en: "We reached the emergency at 2 am. A doctor saw my father within minutes.", te: "రాత్రి 2 గంటలకు అత్యవసర విభాగానికి చేరుకున్నాం. నిమిషాల్లోనే డాక్టర్ మా నాన్నను చూశారు." },
  { name: ["Sujatha, Naidupeta", "సుజాత, నాయుడుపేట"], dept: "ophthalmology", en: "My reports came on my phone, so I did not have to travel again just to collect them.", te: "నా రిపోర్టులు ఫోన్‌కే వచ్చాయి. వాటి కోసం మళ్లీ ప్రయాణం చేయాల్సిన అవసరం రాలేదు." },
];

export type PhotoCounts = { uploaded: number; reused: number; hodPhotos: number; hodWithout: string[]; heroes: number; gallery: number; stories: number; posters: number };

export async function applyPhotos(db: PrismaClient, env: SeedEnv, root: string): Promise<PhotoCounts> {
  const s3 = env.s3 ? new S3Client({ endpoint: env.s3.endpoint, region: env.s3.region, forcePathStyle: true, credentials: { accessKeyId: env.s3.accessKeyId, secretAccessKey: env.s3.secretAccessKey } }) : null;
  const bucket = env.s3?.bucket ?? "nmh-public";
  const out: PhotoCounts = { uploaded: 0, reused: 0, hodPhotos: 0, hodWithout: [], heroes: 0, gallery: 0, stories: 0, posters: 0 };
  const now = new Date();

  /** One MediaAsset per file, keyed by a stable storage key (re-runs reuse it). */
  const mediaFor = async (p: Photo, category: string): Promise<string> => {
    const name = p.file.split("/").pop()!;
    const key = `media/seed/photos/${name}`;
    const existing = await db.fileObject.findFirst({ where: { bucket, key }, select: { id: true, mediaAsset: { select: { id: true } } } });
    if (existing?.mediaAsset) {
      out.reused++;
      return existing.mediaAsset.id;
    }
    const body = readFileSync(`${root}${p.file}`);
    if (s3) await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: "image/webp" }));
    const fileId = existing?.id ?? randomUUID();
    if (!existing) await db.fileObject.create({ data: { id: fileId, bucket, key, mime: "image/webp", originalName: name, sizeBytes: body.length, purpose: "media", avStatus: "not_scanned", uploadedAt: now, mock: true } });
    const asset = await db.mediaAsset.create({ data: { fileId, altTe: `${p.te} (నమూనా ఫోటో)`, altEn: `${p.en} (sample photo)`, width: p.w, height: p.h, category, mock: true } });
    out.uploaded++;
    return asset.id;
  };
  /** A MOCK row may take a new picture only while its current one is MOCK too (or missing). */
  const replaceable = async (mediaId: string | null) => !mediaId || ((await db.mediaAsset.findUnique({ where: { id: mediaId }, select: { mock: true } }))?.mock ?? true);

  // Heads of Department of the first five featured departments, one portrait each by gender.
  const depts = await db.department.findMany({ where: { featured: true, hodDoctorId: { not: null } }, orderBy: { sortOrder: "asc" }, take: 5, select: { slug: true, hod: { select: { id: true, nameEn: true, gender: true, mock: true, photoMediaId: true } } } });
  const left = [...PORTRAITS];
  for (const d of depts) {
    const doc = d.hod!;
    const i = left.findIndex((p) => p.gender === doc.gender);
    if (i < 0) {
      out.hodWithout.push(`${d.slug} (${doc.nameEn}, ${doc.gender})`);
      continue;
    }
    const [p] = left.splice(i, 1);
    if (!doc.mock || !(await replaceable(doc.photoMediaId))) continue;
    await db.doctor.update({ where: { id: doc.id }, data: { photoMediaId: await mediaFor(p!, "doctor") } });
    out.hodPhotos++;
  }

  // Department heroes and the hospital gallery.
  for (const [i, s] of SCENES.entries()) {
    const mediaId = await mediaFor(s, "gallery");
    for (const slug of s.departments) {
      const dept = await db.department.findUnique({ where: { slug }, select: { id: true, mock: true, heroMediaId: true } });
      if (dept?.mock && dept.heroMediaId !== mediaId && (await replaceable(dept.heroMediaId))) {
        await db.department.update({ where: { id: dept.id }, data: { heroMediaId: mediaId } });
        out.heroes++;
      }
    }
    if (!(await db.galleryItem.findFirst({ where: { mediaId, site: "hospital" } }))) {
      await db.galleryItem.create({ data: { mediaId, site: "hospital", category: s.gallery, captionTe: `${s.te} - నమూనా ఫోటో`, captionEn: `${s.en} - sample photo`, sortOrder: 100 + i, status: "published", publishedAt: now, mock: true } });
      out.gallery++;
    }
  }
  /** A published MOCK gallery item for this photo in this category (once). */
  const galleryOnce = async (p: Photo, category: string, sortOrder: number) => {
    const mediaId = await mediaFor(p, "gallery");
    if (!(await db.galleryItem.findFirst({ where: { mediaId, site: "hospital", category } }))) {
      await db.galleryItem.create({ data: { mediaId, site: "hospital", category, captionTe: `${p.te} - నమూనా ఫోటో`, captionEn: `${p.en} - sample photo`, sortOrder, status: "published", publishedAt: now, mock: true } });
      out.gallery++;
    }
  };
  for (const [i, p] of HERO_SLIDES.entries()) await galleryOnce(p, "hero", i);
  await galleryOnce(EMERGENCY_PHOTO, "emergency", 0);
  // Virtual tour: reuse the photo already in the library for each file.
  const known = [...HERO_SLIDES, EMERGENCY_PHOTO, ...SCENES, ...PATIENT_PHOTOS];
  for (const [i, [stop, file]] of TOUR_PHOTOS.entries()) {
    const p = known.find((k) => k.file === file);
    if (p) await galleryOnce(p, `tour-${stop}`, i);
  }

  // Poster pop-up: one published MOCK banner per poster (once, matched by its English title).
  for (const [i, p] of POSTERS.entries()) {
    const photo = known.find((k) => k.file === p.photo);
    if (!photo) throw new Error(`poster ${p.key}: unknown photo ${p.photo}`);
    if (await db.banner.findFirst({ where: { placement: POSTER_PLACEMENT, titleEn: p.title[0] } })) continue;
    await db.banner.create({ data: { placement: POSTER_PLACEMENT, titleEn: p.title[0], titleTe: p.title[1], bodyEn: p.body[0], bodyTe: p.body[1], ctaLabelEn: p.ctaLabel[0], ctaLabelTe: p.ctaLabel[1], ctaHref: p.cta, mediaId: await mediaFor(photo, "banner"), endsAt: p.days ? new Date(now.getTime() + p.days * 86_400_000) : null, sortOrder: i, status: "published", publishedAt: now, mock: true } });
    out.posters++;
  }

  // Patients speak: the MOCK stories (once each, keyed by their consent reference), with their photos.
  const photoIds: string[] = [];
  for (const p of PATIENT_PHOTOS) photoIds.push(await mediaFor(p, "testimonial"));
  const existing = await db.testimonial.count({ where: { mock: true } });
  for (const [i, st] of SAMPLE_STORIES.entries()) {
    const consentRef = `MOCK-STORY-${i + 1}`;
    if (await db.testimonial.findFirst({ where: { consentRef } })) continue;
    const dept = await db.department.findUnique({ where: { slug: st.dept }, select: { id: true } });
    await db.testimonial.create({ data: { displayNameEn: st.name[0], displayNameTe: st.name[1], quoteEn: st.en, quoteTe: st.te, departmentId: dept?.id ?? null, mediaId: st.photo === undefined ? null : photoIds[st.photo]!, consentGiven: true, consentRef, sortOrder: existing + i, status: "published", publishedAt: now, mock: true } });
    out.stories++;
  }
  return out;
}
