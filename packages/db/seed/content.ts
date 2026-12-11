/**
 * MOCK page content for the seed: doctor profiles, department pages, service and package detail.
 * Every text is SAMPLE text (marked "(sample)" / "(నమూనా)" where a reader could mistake it for a
 * medical claim). Real content replaces it through the admin portal; the purge removes all of it.
 * Telugu is written for everyday Nellore readers (DECISIONS #3: no native review for the demo).
 */

export type Lt = { te: string; en: string };

export const DESIGNATION: Record<string, string> = {
  Consultant: "కన్సల్టెంట్",
  "Senior Consultant": "సీనియర్ కన్సల్టెంట్",
  "Associate Consultant": "అసోసియేట్ కన్సల్టెంట్",
};

export const QUALIFICATION_TE: Record<string, string> = {
  "MBBS, MD": "ఎంబీబీఎస్, ఎండీ",
  "MBBS, MS": "ఎంబీబీఎస్, ఎంఎస్",
  "MBBS, DNB": "ఎంబీబీఎస్, డీఎన్‌బీ",
  "MBBS, MD, DM": "ఎంబీబీఎస్, ఎండీ, డీఎం",
  "MBBS, MS, MCh": "ఎంబీబీఎస్, ఎంఎస్, ఎంసీహెచ్",
};

/** Per department category: what the department treats, in plain words. */
const CONDITIONS: Record<string, Lt[]> = {
  medical: [
    { te: "జ్వరం, ఇన్ఫెక్షన్లు", en: "Fever and infections" },
    { te: "షుగర్, బీపీ", en: "Diabetes and blood pressure" },
    { te: "ఆయాసం, దగ్గు", en: "Breathlessness and cough" },
    { te: "కడుపు నొప్పి, అజీర్ణం", en: "Stomach pain and indigestion" },
    { te: "నీరసం, రక్తహీనత", en: "Tiredness and anaemia" },
  ],
  surgical: [
    { te: "హెర్నియా", en: "Hernia" },
    { te: "పిత్తాశయ రాళ్లు", en: "Gall bladder stones" },
    { te: "అపెండిసైటిస్", en: "Appendicitis" },
    { te: "గాయాలు, ప్రమాదాలు", en: "Injuries and accidents" },
    { te: "గడ్డలు, కణితులు", en: "Lumps and swellings" },
  ],
  diagnostic: [
    { te: "రక్త, మూత్ర పరీక్షలు", en: "Blood and urine tests" },
    { te: "ఎక్స్‌రే, స్కానింగ్", en: "X-ray and scans" },
    { te: "ఆరోగ్య తనిఖీలు", en: "Health check-ups" },
  ],
  support: [
    { te: "అత్యవసర సంరక్షణ", en: "Emergency care" },
    { te: "ఆపరేషన్ తర్వాత కోలుకోవడం", en: "Recovery after surgery" },
    { te: "దీర్ఘకాల వ్యాధుల సంరక్షణ", en: "Long-term illness care" },
  ],
};

const TECHNOLOGY: Lt[] = [
  { te: "ఆధునిక ఆపరేషన్ థియేటర్లు", en: "Modern operation theatres" },
  { te: "24 గంటల ల్యాబ్", en: "24-hour laboratory" },
  { te: "డిజిటల్ ఎక్స్‌రే, అల్ట్రాసౌండ్", en: "Digital X-ray and ultrasound" },
  { te: "ఐసీయూ పడకలు", en: "ICU beds" },
  { te: "ఎలక్ట్రానిక్ మెడికల్ రికార్డులు", en: "Electronic medical records" },
];

export function departmentContent(en: string, te: string, category: string): { overviewEn: string; overviewTe: string; conditions: Lt[]; technology: Lt[] } {
  return {
    overviewEn: `The ${en} department sees patients every OPD day, with consultants, nurses and trained technicians under one roof. Tests, scans, admission and follow-up are arranged here, so you do not have to go elsewhere. Bring your old reports and the list of medicines you take. (Sample text: the hospital will replace it.)`,
    overviewTe: `${te} విభాగంలో ప్రతి ఓపీడీ రోజు డాక్టర్లు, నర్సులు, శిక్షణ పొందిన టెక్నీషియన్లు ఒకే చోట అందుబాటులో ఉంటారు. పరీక్షలు, స్కానింగ్, అడ్మిషన్, తదుపరి సందర్శన అన్నీ ఇక్కడే ఏర్పాటు చేస్తాం, బయటకు వెళ్లాల్సిన అవసరం లేదు. పాత రిపోర్టులు, మీరు వాడే మందుల జాబితా తీసుకురండి. (నమూనా వివరణ: ఆసుపత్రి మార్చుతుంది.)`,
    conditions: CONDITIONS[category] ?? CONDITIONS.medical!,
    technology: TECHNOLOGY.slice(0, category === "diagnostic" ? 3 : 4),
  };
}

const LANG_SETS = [["te", "en"], ["te", "en", "hi"], ["te", "en", "ta"], ["te", "en", "hi", "ta"]];

export function doctorContent(o: { nameEn: string; nameTe: string; deptEn: string; deptTe: string; years: number; pick: <T>(a: readonly T[]) => T; n: number }) {
  const since = 2026 - o.years;
  return {
    languages: o.pick(LANG_SETS),
    registrationNo: `APMC/SAMPLE/${String(10000 + o.n * 37).padStart(5, "0")}`,
    registrationCouncilEn: "Andhra Pradesh Medical Council (sample number)",
    registrationCouncilTe: "ఆంధ్రప్రదేశ్ మెడికల్ కౌన్సిల్ (నమూనా నంబర్)",
    aboutEn: `${o.nameEn} has treated patients in ${o.deptEn.toLowerCase()} for ${o.years} years. Patients from Nellore, Kavali and nearby villages come for clear advice and careful treatment. Speaks in simple words and explains every test before it is done. (Sample profile.)`,
    aboutTe: `${o.nameTe} గారు ${o.years} సంవత్సరాలుగా ${o.deptTe} రోగులకు చికిత్స చేస్తున్నారు. నెల్లూరు, కావలి, చుట్టుపక్కల గ్రామాల నుంచి రోగులు స్పష్టమైన సలహా, జాగ్రత్తైన చికిత్స కోసం వస్తారు. ప్రతి పరీక్ష ముందు సులభమైన మాటల్లో వివరిస్తారు. (నమూనా ప్రొఫైల్.)`,
    expertise: [
      { te: `${o.deptTe} సంప్రదింపులు`, en: `${o.deptEn} consultations` },
      { te: "దీర్ఘకాల వ్యాధుల నిర్వహణ", en: "Long-term illness management" },
      { te: "రెండో అభిప్రాయం", en: "Second opinions" },
    ],
    procedures: [
      { te: "పరీక్షలు, నిర్ధారణ", en: "Diagnosis and tests" },
      { te: "చికిత్స ప్రణాళిక", en: "Treatment planning" },
      { te: "తదుపరి సంరక్షణ", en: "Follow-up care" },
    ],
    education: [
      { te: "ఎంబీబీఎస్: ప్రభుత్వ వైద్య కళాశాల (నమూనా)", en: "MBBS: a government medical college (sample)", year: since - 6 },
      { te: "పీజీ: వైద్య కళాశాల, ఆంధ్రప్రదేశ్ (నమూనా)", en: "Postgraduate: a medical college in Andhra Pradesh (sample)", year: since - 2 },
    ],
  };
}

export function serviceContent(en: string) {
  return {
    whoNeedsEn: `People whose doctor has advised ${en.toLowerCase()}, or who have symptoms that need it checked. Ask at the OPD if you are not sure. (Sample text.)`,
    whoNeedsTe: `డాక్టర్ ${en} చేయించుకోమని చెప్పినవారు, లేదా పరీక్ష అవసరమైన లక్షణాలు ఉన్నవారు. సందేహం ఉంటే ఓపీడీలో అడగండి. (నమూనా.)`,
    howDoneEn: "The doctor explains the steps and takes your consent. It is done by a trained team, and you are watched closely until you are comfortable. (Sample text.)",
    howDoneTe: "డాక్టర్ ముందుగా అన్ని దశలు వివరించి మీ అనుమతి తీసుకుంటారు. శిక్షణ పొందిన బృందం చేస్తుంది, మీరు సౌకర్యంగా ఉండే వరకు జాగ్రత్తగా చూస్తారు. (నమూనా.)",
    preparationEn: "Bring your old reports and medicine list. Our staff will tell you if you need to come empty stomach.",
    preparationTe: "పాత రిపోర్టులు, మందుల జాబితా తీసుకురండి. ఖాళీ కడుపుతో రావాలా అని మా సిబ్బంది చెబుతారు.",
    aftercareEn: "Follow the written instructions you get at discharge. Call us if you have fever, bleeding or severe pain.",
    aftercareTe: "డిశ్చార్జ్ సమయంలో ఇచ్చిన సూచనలు పాటించండి. జ్వరం, రక్తస్రావం లేదా తీవ్రమైన నొప్పి ఉంటే వెంటనే కాల్ చేయండి.",
    stayEn: "Day care or 1-3 days, depending on your condition (sample)",
    stayTe: "రోజు సంరక్షణ లేదా 1-3 రోజులు, మీ పరిస్థితిని బట్టి (నమూనా)",
    schemeCoverageEn: "Covered under Arogya Sri and most insurance plans (check at the help desk).",
    schemeCoverageTe: "ఆరోగ్యశ్రీ, చాలా బీమా పథకాల్లో కవర్ అవుతుంది (హెల్ప్ డెస్క్‌లో అడగండి).",
  };
}

export function packageContent(en: string, fasting: boolean) {
  return {
    whoForEn: `Adults who want a regular check: ${en.toLowerCase()}. Good once a year after 30, or as your doctor advises.`,
    whoForTe: "క్రమం తప్పకుండా ఆరోగ్య తనిఖీ కావాలనుకునే పెద్దలకు. 30 ఏళ్ల తర్వాత ఏడాదికి ఒకసారి, లేదా డాక్టర్ సలహా ప్రకారం.",
    stepsEn: "1. Book online or at the counter.\n2. Come to the hospital lab at your slot.\n3. Samples are taken in 15 minutes.\n4. Reports on WhatsApp and in the patient portal.",
    stepsTe: "1. ఆన్‌లైన్‌లో లేదా కౌంటర్‌లో బుక్ చేయండి.\n2. మీ సమయానికి ఆసుపత్రి ల్యాబ్‌కు రండి.\n3. 15 నిమిషాల్లో నమూనాలు తీసుకుంటాం.\n4. రిపోర్టులు వాట్సాప్‌లో, పేషెంట్ పోర్టల్‌లో వస్తాయి.",
    fastingHours: fasting ? 10 : null,
  };
}

/** Line-art illustration placeholders for the drawn demo images (assets/demo). */
export const DEMO_SVGS = {
  doctors: ["doctor-1", "doctor-2", "doctor-3", "doctor-4", "doctor-5", "doctor-6"],
  services: ["svc-cardiac", "svc-diagnostics", "svc-emergency", "svc-mother-child", "svc-surgery"],
};

/** Public settings the site shell needs (all MOCK). */
export const PUBLIC_SETTINGS: [string, unknown][] = [
  ["phones.whatsapp", "919000000000"],
  ["address", { te: "నారాయణ హాస్పిటల్, చింతారెడ్డిపాలెం, నెల్లూరు 524003 (నమూనా చిరునామా)", en: "Narayana Hospital, Chinthareddypalem, Nellore 524003 (sample address)" }],
  ["landmarks", [
    { te: "ఆర్టీసీ బస్టాండ్ నుంచి 6 కి.మీ.", en: "6 km from the RTC bus stand" },
    { te: "నెల్లూరు రైల్వే స్టేషన్ నుంచి 8 కి.మీ.", en: "8 km from Nellore railway station" },
    { te: "ముంబై హైవే పక్కన, నారాయణ మెడికల్ కాలేజీ ఎదురుగా", en: "Beside the Mumbai highway, opposite Narayana Medical College" },
  ]],
  ["maps.url", "https://maps.google.com/?q=Narayana+Hospital+Nellore"],
  ["timings.emergency", { te: "24 గంటలు, ప్రతి రోజు", en: "24 hours, every day" }],
  ["timings.lab", { te: "ఉదయం 7 - రాత్రి 9 (నమూనా)", en: "7 am - 9 pm (sample)" }],
  ["figures", { beds: 1000, doctors: 60, departments: 25, years: 25, note: "sample figures" }],
];
