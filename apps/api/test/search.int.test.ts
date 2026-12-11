/**
 * Search on seed-volume data (BUILD_PROMPT 9: 25 departments, 60 doctors, 120 services,
 * 300 tests, 60 FAQs), created here as published MOCK rows and removed afterwards.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness } from "./harness.ts";

const h = new Harness("search");
let createdCardiology = false;
let cardiologyId = "";

const DEPTS: [string, string, string][] = [
  ["cardiology", "Cardiology", "కార్డియాలజీ"], ["neurology", "Neurology", "న్యూరాలజీ"], ["orthopaedics", "Orthopaedics", "ఆర్థోపెడిక్స్"], ["paediatrics", "Paediatrics", "పిల్లల వైద్యం"],
  ["nephrology", "Nephrology", "నెఫ్రాలజీ"], ["dermatology", "Dermatology", "చర్మ వైద్యం"], ["ophthalmology", "Ophthalmology", "కంటి వైద్యం"], ["ent", "ENT", "చెవి ముక్కు గొంతు"],
  ["gastroenterology", "Gastroenterology", "గ్యాస్ట్రోఎంటరాలజీ"], ["pulmonology", "Pulmonology", "ఊపిరితిత్తుల వైద్యం"], ["urology", "Urology", "యూరాలజీ"], ["oncology", "Oncology", "క్యాన్సర్ వైద్యం"],
  ["endocrinology", "Endocrinology", "ఎండోక్రినాలజీ"], ["psychiatry", "Psychiatry", "మానసిక వైద్యం"], ["general-medicine", "General Medicine", "జనరల్ మెడిసిన్"], ["general-surgery", "General Surgery", "జనరల్ సర్జరీ"],
  ["obstetrics-gynaecology", "Obstetrics and Gynaecology", "స్త్రీ వైద్యం"], ["dental", "Dental", "దంత వైద్యం"], ["physiotherapy", "Physiotherapy", "ఫిజియోథెరపీ"], ["radiology", "Radiology", "రేడియాలజీ"],
  ["anaesthesia", "Anaesthesia", "అనస్థీషియా"], ["emergency", "Emergency Medicine", "అత్యవసర వైద్యం"], ["rheumatology", "Rheumatology", "రుమటాలజీ"], ["plastic-surgery", "Plastic Surgery", "ప్లాస్టిక్ సర్జరీ"],
  ["neurosurgery", "Neurosurgery", "న్యూరో సర్జరీ"],
];
const FIRST = ["Ravi", "Lakshmi", "Suresh", "Padma", "Kiran", "Anitha", "Srinivas", "Kavitha", "Venkat", "Sujatha", "Ramesh", "Madhavi"];
const FIRST_TE = ["రవి", "లక్ష్మి", "సురేష్", "పద్మ", "కిరణ్", "అనిత", "శ్రీనివాస్", "కవిత", "వెంకట్", "సుజాత", "రమేష్", "మాధవి"];
const LAST = ["Reddy", "Naidu", "Rao", "Sharma", "Chowdary", "Kumar"];
const LAST_TE = ["రెడ్డి", "నాయుడు", "రావు", "శర్మ", "చౌదరి", "కుమార్"];
const TESTS = ["Complete Blood Count", "Lipid Profile", "Thyroid Profile", "HbA1c", "Liver Function Test", "Kidney Function Test", "Vitamin D", "Vitamin B12", "Urine Routine", "ECG", "2D Echo", "Chest X-Ray", "Ultrasound Abdomen", "CT Brain", "MRI Spine"];
const TESTS_TE = ["సంపూర్ణ రక్త పరీక్ష", "కొలెస్ట్రాల్ పరీక్ష", "థైరాయిడ్ పరీక్ష", "షుగర్ సగటు పరీక్ష", "కాలేయ పరీక్ష", "కిడ్నీ పరీక్ష", "విటమిన్ డి", "విటమిన్ బి12", "మూత్ర పరీక్ష", "ఈసీజీ", "గుండె ఎకో", "ఛాతీ ఎక్స్-రే", "పొట్ట అల్ట్రాసౌండ్", "మెదడు సీటీ", "వెన్నెముక ఎంఆర్ఐ"];

beforeAll(async () => {
  await h.start();
  const t = h.tag;
  const db = h.db;
  const existing = await db.department.findUnique({ where: { slug: "cardiology" } });
  if (existing) {
    cardiologyId = existing.id;
    if (existing.status !== "published") throw new Error("a non-published 'cardiology' department exists; the synonym test needs it published");
  } else {
    const c = await db.department.create({ data: { slug: "cardiology", nameEn: "Cardiology", nameTe: "కార్డియాలజీ", summaryEn: "Heart care: angiography, angioplasty, pacemakers", summaryTe: "గుండె వైద్యం", categoryKey: "medical", status: "published", publishedAt: new Date(), mock: true } });
    cardiologyId = c.id;
    createdCardiology = true;
  }
  const deps = await Promise.all(
    DEPTS.slice(1).map(([slug, en, te]) =>
      db.department.create({ data: { slug: `${slug}-${t}`, nameEn: `${en}`, nameTe: te, summaryEn: `${en} care`, summaryTe: `${te} సేవలు`, categoryKey: "medical", status: "published", publishedAt: new Date(), mock: true } }),
    ),
  );
  const cat = await db.serviceCategory.create({ data: { slug: `scat-${t}`, nameEn: "Procedures", nameTe: "ప్రక్రియలు", mock: true } });
  const lcat = await db.labCategory.create({ data: { slug: `lcat-${t}`, nameEn: "Pathology", nameTe: "పాథాలజీ", mock: true } });
  await db.doctor.createMany({
    data: Array.from({ length: 60 }, (_, i) => ({
      slug: `sdoc-${t}-${i}`,
      nameEn: `Dr ${FIRST[i % 12]} ${LAST[i % 6]} ${i}`,
      nameTe: `డా. ${FIRST_TE[i % 12]} ${LAST_TE[i % 6]}`,
      qualificationsEn: "MBBS, MD",
      qualificationsTe: "ఎంబీబీఎస్, ఎండీ",
      designationEn: `Consultant ${DEPTS[i % 25]![1]}`,
      designationTe: `కన్సల్టెంట్ ${DEPTS[i % 25]![2]}`,
      status: "published" as const,
      publishedAt: new Date(),
      mock: true,
    })),
  });
  await db.service.createMany({
    data: Array.from({ length: 120 }, (_, i) => ({
      slug: `ssvc-${t}-${i}`,
      categoryId: cat.id,
      departmentId: deps[i % deps.length]!.id,
      nameEn: `${["Angioplasty", "Knee Replacement", "Cataract Surgery", "Dialysis", "Endoscopy", "Physiotherapy Session", "Appendectomy", "Normal Delivery"][i % 8]} ${i}`,
      nameTe: `${["యాంజియోప్లాస్టీ", "మోకాలి మార్పిడి", "కంటి శుక్లం ఆపరేషన్", "డయాలసిస్", "ఎండోస్కోపీ", "ఫిజియోథెరపీ", "అపెండిక్స్ ఆపరేషన్", "సాధారణ ప్రసవం"][i % 8]} ${i}`,
      summaryEn: "Procedure summary",
      summaryTe: "ప్రక్రియ సారాంశం",
      status: "published" as const,
      publishedAt: new Date(),
      mock: true,
    })),
  });
  await db.labTest.createMany({
    data: Array.from({ length: 300 }, (_, i) => ({
      code: `S${t.toUpperCase()}${i}`.slice(0, 30),
      slug: `stest-${t}-${i}`,
      categoryId: lcat.id,
      nameEn: `${TESTS[i % 15]} ${i}`,
      nameTe: `${TESTS_TE[i % 15]} ${i}`,
      sampleTypeEn: "Blood",
      sampleTypeTe: "రక్తం",
      turnaroundHours: 24,
      pricePaise: 30_000 + i * 100,
      status: "published" as const,
      publishedAt: new Date(),
      mock: true,
    })),
  });
  await db.faq.createMany({
    data: Array.from({ length: 60 }, (_, i) => ({
      scope: "general" as const,
      groupKey: `sfaq-${t}`,
      questionEn: `${["What are the OPD timings", "How do I book an appointment", "Is Aarogyasri accepted", "Where is the pharmacy", "How do I get my lab report"][i % 5]} (${i})?`,
      questionTe: `${["ఓపీడీ సమయాలు ఏమిటి", "అపాయింట్‌మెంట్ ఎలా బుక్ చేయాలి", "ఆరోగ్యశ్రీ అంగీకరిస్తారా", "ఫార్మసీ ఎక్కడ ఉంది", "ల్యాబ్ రిపోర్ట్ ఎలా పొందాలి"][i % 5]} (${i})?`,
      answerEn: "Answer",
      answerTe: "జవాబు",
      status: "published" as const,
      publishedAt: new Date(),
      mock: true,
    })),
  });
}, 120_000);

afterAll(async () => {
  h.checkLogs();
  const t = h.tag;
  const db = h.db;
  await db.faq.deleteMany({ where: { groupKey: `sfaq-${t}` } });
  await db.labTest.deleteMany({ where: { slug: { startsWith: `stest-${t}` } } });
  await db.service.deleteMany({ where: { slug: { startsWith: `ssvc-${t}` } } });
  await db.doctor.deleteMany({ where: { slug: { startsWith: `sdoc-${t}` } } });
  await db.department.deleteMany({ where: { slug: { endsWith: `-${t}` } } });
  if (createdCardiology) await db.department.deleteMany({ where: { id: cardiologyId } });
  await db.serviceCategory.deleteMany({ where: { slug: `scat-${t}` } });
  await db.labCategory.deleteMany({ where: { slug: `lcat-${t}` } });
  await h.stop();
});

const search = async (q: string, path = "search") => {
  const r = await h.client("web_hospital").get(`/v1/public/${path}?q=${encodeURIComponent(q)}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json<{ hits: { type: string; slug: string | null; titleEn: string; via: string }[]; tookMs: number }>();
};

describe("search", () => {
  it('"heart doctor" finds Cardiology first (synonym)', async () => {
    const r = await search("heart doctor");
    expect(r.hits[0]).toMatchObject({ type: "department", slug: "cardiology", via: "synonym" });
  });

  it("Telugu and transliterated queries find it too", async () => {
    for (const q of ["గుండె డాక్టర్", "gunde doctor", "కార్డియాలజీ"]) {
      const r = await search(q);
      expect(r.hits.map((x) => x.slug), q).toContain("cardiology");
    }
  });

  it("typos and partial words match (trigram), in English and Telugu", async () => {
    expect((await search("cardiolgy")).hits.map((x) => x.slug)).toContain("cardiology");
    expect((await search("thyroid")).hits.some((x) => x.type === "labtest" && /Thyroid/.test(x.titleEn))).toBe(true);
    expect((await search("మోకాలి")).hits.some((x) => x.type === "service" && /Knee/.test(x.titleEn))).toBe(true);
    expect((await search("aarogyasri")).hits.some((x) => x.type === "faq")).toBe(true);
  });

  it("only published items are found", async () => {
    await h.db.labTest.updateMany({ where: { slug: `stest-${h.tag}-0` }, data: { status: "draft" } });
    const r = await search(`Complete Blood Count 0 ${h.tag}`);
    expect(r.hits.some((x) => x.slug === `stest-${h.tag}-0`)).toBe(false);
  });

  it("type-ahead stays under 150 ms on seed-volume data (cold queries; timings printed)", async () => {
    const queries = ["car", "card", "neu", "neur", "ort", "kne", "cat", "dia", "end", "phy", "thy", "lip", "vit", "ecg", "mri", "ult", "dr r", "dr l", "red", "nai", "ao", "kid", "liv", "urin", "che", "కార్", "గుండె", "మోకా", "కంటి", "పిల్ల", "థైరా", "రక్త", "డా. ర", "ఎక్స్", "ఫిజి", "హార్ట్", "opd", "boo", "pha", "rep"];
    const wall: number[] = [];
    const db: number[] = [];
    for (const q of queries) {
      const t0 = performance.now();
      const r = await h.client("web_hospital").get(`/v1/public/search/suggest?q=${encodeURIComponent(`${q}`)}`);
      wall.push(performance.now() - t0);
      expect(r.statusCode).toBe(200);
      expect(r.headers["x-cache"]).toBe("miss");
      db.push(r.json<{ tookMs: number }>().tookMs);
    }
    const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)]!;
    const warm: number[] = [];
    for (const q of queries.slice(0, 10)) {
      const t0 = performance.now();
      const r = await h.client("web_hospital").get(`/v1/public/search/suggest?q=${encodeURIComponent(q)}`);
      warm.push(performance.now() - t0);
      expect(r.headers["x-cache"]).toBe("hit");
    }
    console.warn(
      `[evidence] type-ahead on ${await h.db.department.count({ where: { status: "published" } })} depts / ${await h.db.doctor.count({ where: { status: "published" } })} doctors / ${await h.db.service.count({ where: { status: "published" } })} services / ${await h.db.labTest.count({ where: { status: "published" } })} tests: ` +
        `cold p50 ${pct(wall, 50).toFixed(1)} ms, p95 ${pct(wall, 95).toFixed(1)} ms, max ${Math.max(...wall).toFixed(1)} ms (n=${wall.length}); ` +
        `server search time p95 ${pct(db, 95).toFixed(1)} ms; cached p95 ${pct(warm, 95).toFixed(1)} ms`,
    );
    expect(pct(wall, 95)).toBeLessThan(150);
  });
});
