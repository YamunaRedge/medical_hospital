/**
 * MOCK data vocabulary for the seed (DECISIONS #1: realistic Nellore-area SAMPLE data).
 * Names, fees, prices, timings, phone numbers and stock are invented. Nothing here is a real
 * doctor, price or schedule; every row the seed writes has mock = true.
 */

/** Deterministic PRNG (mulberry32): the same seed always produces the same data. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)]!,
    chance: (p: number) => next() < p,
    sample: <T>(xs: readonly T[], n: number): T[] => {
      const copy = [...xs];
      const out: T[] = [];
      while (out.length < n && copy.length) out.push(copy.splice(Math.floor(next() * copy.length), 1)[0]!);
      return out;
    },
  };
}
export type Rng = ReturnType<typeof rng>;

export const slugify = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);

/** 25 departments: [slug, English, Telugu, category]. The prototype's six come first. */
export const DEPARTMENTS: [string, string, string, "medical" | "surgical" | "diagnostic" | "emergency" | "support"][] = [
  ["cardiology", "Cardiology", "హృద్రోగం", "medical"],
  ["general-medicine", "General Medicine", "జనరల్ మెడిసిన్", "medical"],
  ["orthopaedics", "Orthopaedics", "ఎముకల వైద్యం", "surgical"],
  ["obstetrics-gynaecology", "Obstetrics & Gynaecology", "ప్రసూతి & స్త్రీ వైద్యం", "surgical"],
  ["paediatrics", "Paediatrics", "పిల్లల వైద్యం", "medical"],
  ["general-surgery", "General Surgery", "జనరల్ సర్జరీ", "surgical"],
  ["neurology", "Neurology", "నరాల వైద్యం", "medical"],
  ["nephrology", "Nephrology", "మూత్రపిండాల వైద్యం", "medical"],
  ["urology", "Urology", "మూత్రనాళ వైద్యం", "surgical"],
  ["gastroenterology", "Gastroenterology", "జీర్ణకోశ వైద్యం", "medical"],
  ["pulmonology", "Pulmonology", "ఊపిరితిత్తుల వైద్యం", "medical"],
  ["dermatology", "Dermatology", "చర్మ వైద్యం", "medical"],
  ["ent", "ENT", "చెవి, ముక్కు, గొంతు", "surgical"],
  ["ophthalmology", "Ophthalmology", "కంటి వైద్యం", "surgical"],
  ["psychiatry", "Psychiatry", "మానసిక వైద్యం", "medical"],
  ["endocrinology", "Endocrinology", "హార్మోన్ల వైద్యం", "medical"],
  ["oncology", "Oncology", "క్యాన్సర్ వైద్యం", "medical"],
  ["neurosurgery", "Neurosurgery", "నరాల శస్త్రచికిత్స", "surgical"],
  ["cardiothoracic-surgery", "Cardiothoracic Surgery", "గుండె శస్త్రచికిత్స", "surgical"],
  ["plastic-surgery", "Plastic Surgery", "ప్లాస్టిక్ సర్జరీ", "surgical"],
  ["dental", "Dental", "దంత వైద్యం", "surgical"],
  ["physiotherapy", "Physiotherapy", "ఫిజియోథెరపీ", "support"],
  ["radiology", "Radiology", "రేడియాలజీ", "diagnostic"],
  ["pathology", "Pathology", "పాథాలజీ", "diagnostic"],
  ["emergency-medicine", "Emergency Medicine", "అత్యవసర వైద్యం", "emergency"],
];

export const FIRST_NAMES: [string, string][] = [
  ["Venkata", "వెంకట"], ["Lakshmi", "లక్ష్మి"], ["Srinivas", "శ్రీనివాస్"], ["Padmavathi", "పద్మావతి"], ["Ramesh", "రమేష్"], ["Sujatha", "సుజాత"],
  ["Krishna", "కృష్ణ"], ["Anitha", "అనిత"], ["Ravi", "రవి"], ["Madhavi", "మాధవి"], ["Suresh", "సురేష్"], ["Kalyani", "కళ్యాణి"],
  ["Naresh", "నరేష్"], ["Swathi", "స్వాతి"], ["Prasad", "ప్రసాద్"], ["Bhavani", "భవాని"], ["Mahesh", "మహేష్"], ["Sravani", "శ్రావణి"],
  ["Kiran", "కిరణ్"], ["Divya", "దివ్య"], ["Rajesh", "రాజేష్"], ["Haritha", "హరిత"], ["Anil", "అనిల్"], ["Revathi", "రేవతి"],
  ["Gopal", "గోపాల్"], ["Usha", "ఉష"], ["Satish", "సతీష్"], ["Deepika", "దీపిక"], ["Vamsi", "వంశీ"], ["Keerthi", "కీర్తి"],
];
export const SURNAMES: [string, string][] = [
  ["Reddy", "రెడ్డి"], ["Rao", "రావు"], ["Naidu", "నాయుడు"], ["Chowdary", "చౌదరి"], ["Sharma", "శర్మ"], ["Varma", "వర్మ"],
  ["Prasad", "ప్రసాద్"], ["Kumar", "కుమార్"], ["Devi", "దేవి"], ["Murthy", "మూర్తి"], ["Sastry", "శాస్త్రి"], ["Babu", "బాబు"],
];
export const INITIALS = ["A.", "B.", "C.", "D.", "G.", "K.", "M.", "N.", "P.", "R.", "S.", "T.", "V.", "Y."];

/** Nellore district towns (place names, used for sample addresses). */
export const TOWNS: [string, string][] = [
  ["Nellore", "నెల్లూరు"], ["Kavali", "కావలి"], ["Gudur", "గూడూరు"], ["Kovur", "కోవూరు"], ["Atmakur", "ఆత్మకూరు"], ["Buchireddypalem", "బుచ్చిరెడ్డిపాలెం"],
  ["Venkatagiri", "వెంకటగిరి"], ["Sullurpeta", "సూళ్లూరుపేట"], ["Naidupeta", "నాయుడుపేట"], ["Udayagiri", "ఉదయగిరి"], ["Indukurpet", "ఇందుకూరుపేట"], ["Muthukur", "ముత్తుకూరు"],
];

export const SERVICE_CATEGORIES: [string, string, string][] = [
  ["procedures", "Procedures", "ప్రక్రియలు"],
  ["surgeries", "Surgeries", "శస్త్రచికిత్సలు"],
  ["diagnostics", "Diagnostics and imaging", "నిర్ధారణ పరీక్షలు"],
  ["therapies", "Therapies", "చికిత్సలు"],
  ["care-programmes", "Care programmes", "సంరక్షణ కార్యక్రమాలు"],
];

/** Service names per department slug (120 in total once combined with generic ones). */
export const SERVICES: Record<string, string[]> = {
  cardiology: ["Angiography", "Angioplasty", "Pacemaker implantation", "2D Echo", "TMT (stress test)", "Holter monitoring"],
  "general-medicine": ["Diabetes care", "Hypertension clinic", "Fever clinic", "Thyroid clinic", "Executive health check"],
  orthopaedics: ["Knee replacement", "Hip replacement", "Arthroscopy", "Fracture fixation", "Spine care", "Sports injury clinic"],
  "obstetrics-gynaecology": ["Normal delivery", "Caesarean section", "High-risk pregnancy care", "Laparoscopic hysterectomy", "Infertility evaluation"],
  paediatrics: ["Newborn care (NICU)", "Vaccination", "Child growth clinic", "Paediatric asthma care"],
  "general-surgery": ["Laparoscopic cholecystectomy", "Hernia repair", "Appendectomy", "Piles and fistula surgery", "Thyroid surgery"],
  neurology: ["Stroke care", "Epilepsy clinic", "EEG", "Nerve conduction study", "Headache clinic"],
  nephrology: ["Haemodialysis", "Peritoneal dialysis", "Kidney biopsy", "CKD clinic"],
  urology: ["Kidney stone removal (URSL)", "TURP (prostate)", "Lithotripsy (ESWL)", "Urodynamic study"],
  gastroenterology: ["Endoscopy", "Colonoscopy", "ERCP", "Liver clinic", "Fibroscan"],
  pulmonology: ["Bronchoscopy", "Pulmonary function test", "Sleep study", "Asthma and COPD clinic"],
  dermatology: ["Skin allergy clinic", "Acne treatment", "Psoriasis care", "Chemical peel"],
  ent: ["Tonsillectomy", "Septoplasty", "Hearing test (audiometry)", "Sinus surgery (FESS)"],
  ophthalmology: ["Cataract surgery", "Glaucoma care", "Retina clinic", "Diabetic eye screening"],
  psychiatry: ["Counselling", "De-addiction programme", "Child guidance clinic"],
  endocrinology: ["Thyroid nodule clinic", "Insulin pump guidance", "Obesity clinic"],
  oncology: ["Chemotherapy day care", "Cancer screening", "Palliative care"],
  neurosurgery: ["Brain tumour surgery", "Spine surgery", "Head injury care"],
  "cardiothoracic-surgery": ["Bypass surgery (CABG)", "Valve replacement", "Lung surgery"],
  "plastic-surgery": ["Burns care", "Cleft lip repair", "Reconstructive surgery"],
  dental: ["Root canal treatment", "Dental implants", "Braces (orthodontics)", "Tooth extraction"],
  physiotherapy: ["Post-operative rehabilitation", "Back pain therapy", "Stroke rehabilitation"],
  radiology: ["CT scan", "MRI scan", "Ultrasound", "Digital X-ray", "Mammography", "Doppler study"],
  pathology: ["Blood bank", "Histopathology", "Home sample collection"],
  "emergency-medicine": ["24x7 emergency", "Trauma care", "Ambulance service", "Poison management"],
};

export const TEST_CATEGORIES: [string, string, string][] = [
  ["blood", "Blood", "రక్తం"],
  ["biochemistry", "Biochemistry", "బయోకెమిస్ట్రీ"],
  ["hormones", "Hormones", "హార్మోన్లు"],
  ["infection", "Infections", "ఇన్ఫెక్షన్లు"],
  ["urine-stool", "Urine and stool", "మూత్రం, మలం"],
  ["imaging", "Imaging", "ఇమేజింగ్"],
  ["cardiac", "Heart", "గుండె"],
  ["immunology", "Immunology", "ఇమ్యునాలజీ"],
];

/** Analytes per lab category (combined with sample types to reach 300 tests). */
export const ANALYTES: Record<string, string[]> = {
  blood: ["ESR", "Platelet count", "Peripheral smear", "Reticulocyte count", "Blood group and Rh", "Prothrombin time (PT/INR)", "aPTT", "D-dimer", "Ferritin", "Serum iron", "TIBC", "Vitamin B12", "Folic acid", "Haemoglobin electrophoresis", "G6PD", "Sickling test"],
  biochemistry: ["Fasting blood sugar", "Post-prandial blood sugar", "Random blood sugar", "HbA1c", "Lipid profile", "Liver function test", "Kidney function test", "Serum creatinine", "Blood urea", "Uric acid", "Serum electrolytes", "Serum calcium", "Serum phosphorus", "Serum magnesium", "Total protein", "Albumin", "Bilirubin (total and direct)", "SGOT (AST)", "SGPT (ALT)", "Alkaline phosphatase", "GGT", "Amylase", "Lipase", "LDH", "CPK", "Vitamin D (25-OH)"],
  hormones: ["TSH", "Free T3", "Free T4", "Thyroid profile", "Prolactin", "LH", "FSH", "Testosterone", "Oestradiol", "Progesterone", "Beta hCG", "Cortisol", "Insulin (fasting)", "PTH", "AMH"],
  infection: ["Dengue NS1 antigen", "Dengue IgM/IgG", "Malaria antigen", "Widal", "Typhidot", "HIV 1 and 2", "HBsAg", "Anti-HCV", "VDRL", "CRP", "ASO titre", "Procalcitonin", "Blood culture", "Urine culture", "Sputum AFB", "COVID-19 RT-PCR", "Leptospira IgM", "Scrub typhus IgM", "Chikungunya IgM"],
  "urine-stool": ["Urine routine", "Urine microalbumin", "24-hour urine protein", "Urine pregnancy test", "Stool routine", "Stool occult blood", "Urine sugar", "Urine ketones"],
  imaging: ["Chest X-ray", "Abdomen ultrasound", "Pelvis ultrasound", "Obstetric scan", "CT brain", "CT abdomen", "MRI brain", "MRI spine", "Mammogram", "DEXA scan", "Thyroid ultrasound", "Carotid Doppler"],
  cardiac: ["ECG", "2D Echo", "TMT", "Troponin I", "NT-proBNP", "Holter (24 h)", "Lipoprotein(a)", "Homocysteine"],
  immunology: ["RA factor", "Anti-CCP", "ANA", "Anti-dsDNA", "HLA-B27", "IgE total", "C3 and C4", "Allergy panel"],
};
export const ANALYTE_TE: Record<string, string> = { blood: "రక్త పరీక్ష", biochemistry: "బయోకెమిస్ట్రీ పరీక్ష", hormones: "హార్మోన్ పరీక్ష", infection: "ఇన్ఫెక్షన్ పరీక్ష", "urine-stool": "మూత్ర/మల పరీక్ష", imaging: "స్కాన్", cardiac: "గుండె పరీక్ష", immunology: "ఇమ్యునాలజీ పరీక్ష" };
export const SAMPLE_TYPES: Record<string, [string, string]> = {
  blood: ["Blood (EDTA)", "రక్తం (EDTA)"],
  biochemistry: ["Blood (serum)", "రక్తం (సీరం)"],
  hormones: ["Blood (serum)", "రక్తం (సీరం)"],
  infection: ["Blood or swab", "రక్తం లేదా స్వాబ్"],
  "urine-stool": ["Urine or stool", "మూత్రం లేదా మలం"],
  imaging: ["Imaging (no sample)", "స్కాన్ (నమూనా అవసరం లేదు)"],
  cardiac: ["Blood or test", "రక్తం లేదా పరీక్ష"],
  immunology: ["Blood (serum)", "రక్తం (సీరం)"],
};

/** Salts with common strengths and forms; brand names below are invented (MOCK). */
export const SALTS: [string, string[], "tablet" | "capsule" | "syrup" | "injection" | "ointment" | "drops" | "inhaler" | "sachet", boolean, number][] = [
  ["Paracetamol", ["500 mg", "650 mg"], "tablet", false, 1200], ["Ibuprofen", ["200 mg", "400 mg"], "tablet", false, 1200], ["Amoxicillin", ["250 mg", "500 mg"], "capsule", true, 1200],
  ["Azithromycin", ["250 mg", "500 mg"], "tablet", true, 1200], ["Cefixime", ["200 mg"], "tablet", true, 1200], ["Ciprofloxacin", ["500 mg"], "tablet", true, 1200],
  ["Metformin", ["500 mg", "1000 mg"], "tablet", true, 1200], ["Glimepiride", ["1 mg", "2 mg"], "tablet", true, 1200], ["Atorvastatin", ["10 mg", "20 mg"], "tablet", true, 1200],
  ["Amlodipine", ["5 mg", "10 mg"], "tablet", true, 1200], ["Telmisartan", ["40 mg"], "tablet", true, 1200], ["Losartan", ["50 mg"], "tablet", true, 1200],
  ["Pantoprazole", ["40 mg"], "tablet", true, 1200], ["Omeprazole", ["20 mg"], "capsule", true, 1200], ["Ranitidine", ["150 mg"], "tablet", false, 1200],
  ["Cetirizine", ["10 mg"], "tablet", false, 1200], ["Levocetirizine", ["5 mg"], "tablet", false, 1200], ["Montelukast", ["10 mg"], "tablet", true, 1200],
  ["Salbutamol", ["100 mcg"], "inhaler", true, 1200], ["Budesonide", ["200 mcg"], "inhaler", true, 1200], ["Levothyroxine", ["25 mcg", "50 mcg"], "tablet", true, 1200],
  ["Aspirin", ["75 mg"], "tablet", false, 1200], ["Clopidogrel", ["75 mg"], "tablet", true, 1200], ["Ondansetron", ["4 mg"], "tablet", true, 1200],
  ["Domperidone", ["10 mg"], "tablet", true, 1200], ["Diclofenac", ["50 mg"], "tablet", true, 1200], ["Vitamin D3", ["60000 IU"], "capsule", false, 500],
  ["Calcium carbonate", ["500 mg"], "tablet", false, 1200], ["Iron + Folic acid", ["100 mg"], "tablet", false, 500], ["ORS", ["21 g"], "sachet", false, 500],
  ["Cough syrup (Dextromethorphan)", ["100 ml"], "syrup", false, 1200], ["Paracetamol paediatric", ["120 mg/5 ml"], "syrup", false, 1200], ["Clotrimazole", ["1%"], "ointment", false, 1200],
  ["Mupirocin", ["2%"], "ointment", true, 1200], ["Ciprofloxacin eye", ["0.3%"], "drops", true, 1200], ["Insulin (regular)", ["40 IU/ml"], "injection", true, 500],
  ["Ceftriaxone", ["1 g"], "injection", true, 1200], ["Enoxaparin", ["40 mg"], "injection", true, 1200], ["Metoprolol", ["25 mg", "50 mg"], "tablet", true, 1200],
  ["Furosemide", ["40 mg"], "tablet", true, 1200], ["Spironolactone", ["25 mg"], "tablet", true, 1200], ["Prednisolone", ["5 mg", "10 mg"], "tablet", true, 1200],
  ["Methylcobalamin", ["1500 mcg"], "tablet", false, 1200], ["Multivitamin", ["-"], "tablet", false, 1200], ["Albendazole", ["400 mg"], "tablet", false, 1200],
  ["Doxycycline", ["100 mg"], "capsule", true, 1200], ["Fluconazole", ["150 mg"], "tablet", true, 1200], ["Tramadol", ["50 mg"], "tablet", true, 1200],
  ["Sitagliptin", ["50 mg", "100 mg"], "tablet", true, 1200], ["Rosuvastatin", ["10 mg"], "tablet", true, 1200],
];
export const BRAND_PREFIXES = ["Nel", "Pen", "Swar", "Kris", "Godav", "Vel", "Sri", "Ama", "Tiru", "Kona", "Sun", "Medi"];
export const BRAND_SUFFIXES = ["cure", "med", "vita", "zol", "pharm", "lin", "fort", "tab", "gen", "cip"];
export const BRAND_TE: Record<string, string> = { Nel: "నెల్", Pen: "పెన్", Swar: "స్వర్", Kris: "క్రిస్", Godav: "గోదావ్", Vel: "వెల్", Sri: "శ్రీ", Ama: "అమ", Tiru: "తిరు", Kona: "కోన", Sun: "సన్", Medi: "మెడి", cure: "క్యూర్", med: "మెడ్", vita: "వీటా", zol: "జోల్", pharm: "ఫార్మ్", lin: "లిన్", fort: "ఫోర్ట్", tab: "ట్యాబ్", gen: "జెన్", cip: "సిప్" };

export const SCHEMES: [string, string, string, "government" | "employer" | "insurance"][] = [
  ["dr-ysr-aarogyasri", "Dr. YSR Aarogyasri", "డా. వైఎస్ఆర్ ఆరోగ్యశ్రీ", "government"],
  ["ayushman-bharat-pmjay", "Ayushman Bharat PM-JAY", "ఆయుష్మాన్ భారత్ PM-JAY", "government"],
  ["ehs-employees", "Employees Health Scheme (EHS)", "ఉద్యోగుల ఆరోగ్య పథకం (EHS)", "government"],
  ["cghs", "CGHS", "సీజీహెచ్ఎస్", "government"],
  ["esi", "ESI", "ఈఎస్ఐ", "employer"],
  ["railways-umid", "Railways (UMID)", "రైల్వేస్ (UMID)", "employer"],
  ["echs", "ECHS (ex-servicemen)", "ఈసీహెచ్ఎస్ (మాజీ సైనికులు)", "government"],
  ["working-journalists", "Working Journalists Health Scheme", "జర్నలిస్టుల ఆరోగ్య పథకం", "government"],
];
export const INSURERS: [string, string, string][] = [
  ["star-health", "Star Health", "స్టార్ హెల్త్"], ["hdfc-ergo", "HDFC ERGO", "హెచ్‌డీఎఫ్‌సీ ఎర్గో"], ["icici-lombard", "ICICI Lombard", "ఐసీఐసీఐ లాంబార్డ్"],
  ["niva-bupa", "Niva Bupa", "నివా బూపా"], ["care-health", "Care Health", "కేర్ హెల్త్"], ["new-india", "New India Assurance", "న్యూ ఇండియా అస్యూరెన్స్"],
  ["united-india", "United India Insurance", "యునైటెడ్ ఇండియా"], ["oriental", "Oriental Insurance", "ఓరియంటల్ ఇన్సూరెన్స్"], ["national", "National Insurance", "నేషనల్ ఇన్సూరెన్స్"],
  ["bajaj-allianz", "Bajaj Allianz", "బజాజ్ అలయన్జ్"], ["tata-aig", "Tata AIG", "టాటా ఏఐజీ"], ["aditya-birla", "Aditya Birla Health", "ఆదిత్య బిర్లా హెల్త్"],
];

export const FAQ_TEMPLATES: [string, string, string, string][] = [
  ["What are the OPD timings?", "OPD runs Monday to Saturday, 9 am to 5 pm (sample timings). Emergency is open 24x7.", "ఓపీడీ సమయాలు ఏమిటి?", "సోమవారం నుండి శనివారం వరకు ఉదయం 9 నుండి సాయంత్రం 5 వరకు (నమూనా సమయాలు). అత్యవసర విభాగం 24x7 తెరిచి ఉంటుంది."],
  ["Do I need an appointment?", "Booking is recommended to avoid waiting; walk-ins are seen in token order.", "అపాయింట్‌మెంట్ అవసరమా?", "వేచి ఉండకుండా ఉండేందుకు బుక్ చేసుకోవడం మంచిది; నేరుగా వచ్చినవారిని టోకెన్ క్రమంలో చూస్తారు."],
  ["Is Aarogyasri accepted here?", "Yes, eligible procedures are covered. Bring your card and Aadhaar.", "ఇక్కడ ఆరోగ్యశ్రీ వర్తిస్తుందా?", "అవును, అర్హత ఉన్న చికిత్సలకు వర్తిస్తుంది. మీ కార్డు మరియు ఆధార్ తీసుకురండి."],
  ["What should I bring for the first visit?", "Old prescriptions, reports and a photo ID.", "మొదటి సందర్శనకు ఏమి తీసుకురావాలి?", "పాత ప్రిస్క్రిప్షన్లు, రిపోర్టులు మరియు ఫోటో గుర్తింపు కార్డు."],
  ["Can I get reports on WhatsApp?", "Yes. When your report is released you get a WhatsApp message and can open it in the patient portal.", "రిపోర్టులు వాట్సాప్‌లో వస్తాయా?", "అవును. రిపోర్ట్ విడుదలైనప్పుడు వాట్సాప్ సందేశం వస్తుంది; పేషెంట్ పోర్టల్‌లో చూడవచ్చు."],
  ["Is parking available?", "Yes, free parking for patients and visitors.", "పార్కింగ్ సౌకర్యం ఉందా?", "అవును, రోగులు మరియు సందర్శకులకు ఉచిత పార్కింగ్ ఉంది."],
  ["How long is a typical stay?", "It depends on the treatment; the doctor explains it before admission.", "సాధారణంగా ఎన్ని రోజులు ఉండాలి?", "చికిత్సను బట్టి ఉంటుంది; చేరేముందు వైద్యులు వివరిస్తారు."],
  ["Can a family member stay with the patient?", "One attendant may stay with the patient in the ward.", "రోగితో కుటుంబ సభ్యులు ఉండవచ్చా?", "వార్డులో రోగితో ఒక సహాయకుడు ఉండవచ్చు."],
  ["How do I pay?", "UPI, card, net banking or cash at the billing counter.", "చెల్లింపు ఎలా చేయాలి?", "బిల్లింగ్ కౌంటర్‌లో యూపీఐ, కార్డు, నెట్ బ్యాంకింగ్ లేదా నగదు."],
  ["Can I reschedule my appointment online?", "Yes, up to 2 hours before the slot, from the link in your WhatsApp confirmation.", "అపాయింట్‌మెంట్ ఆన్‌లైన్‌లో మార్చవచ్చా?", "అవును, సమయానికి 2 గంటల ముందు వరకు, వాట్సాప్ నిర్ధారణలోని లింక్ ద్వారా."],
];

export const COURSES: ["ug" | "pg" | "nursing" | "paramedical" | "pharmacy", string, string, string, string, string, string, number][] = [
  ["ug", "mbbs", "MBBS", "ఎంబీబీఎస్", "5.5 years (incl. internship)", "5.5 సంవత్సరాలు (ఇంటర్న్‌షిప్‌తో)", "NEET-UG qualified; 10+2 with Physics, Chemistry, Biology", 150],
  ["pg", "md-general-medicine", "MD General Medicine", "ఎండీ జనరల్ మెడిసిన్", "3 years", "3 సంవత్సరాలు", "MBBS + NEET-PG", 8],
  ["pg", "ms-general-surgery", "MS General Surgery", "ఎంఎస్ జనరల్ సర్జరీ", "3 years", "3 సంవత్సరాలు", "MBBS + NEET-PG", 6],
  ["pg", "md-paediatrics", "MD Paediatrics", "ఎండీ పిల్లల వైద్యం", "3 years", "3 సంవత్సరాలు", "MBBS + NEET-PG", 4],
  ["pg", "ms-obg", "MS Obstetrics & Gynaecology", "ఎంఎస్ ప్రసూతి & స్త్రీ వైద్యం", "3 years", "3 సంవత్సరాలు", "MBBS + NEET-PG", 4],
  ["nursing", "bsc-nursing", "B.Sc Nursing", "బీఎస్సీ నర్సింగ్", "4 years", "4 సంవత్సరాలు", "10+2 with Physics, Chemistry, Biology and English", 100],
  ["nursing", "gnm", "GNM", "జీఎన్ఎం", "3 years", "3 సంవత్సరాలు", "10+2 (any group, Science preferred)", 60],
  ["paramedical", "bsc-mlt", "B.Sc Medical Lab Technology", "బీఎస్సీ ఎంఎల్‌టీ", "3 years + internship", "3 సంవత్సరాలు + ఇంటర్న్‌షిప్", "10+2 with Biology", 40],
  ["paramedical", "bsc-radiology", "B.Sc Radiology & Imaging", "బీఎస్సీ రేడియాలజీ", "3 years + internship", "3 సంవత్సరాలు + ఇంటర్న్‌షిప్", "10+2 with Physics and Biology", 30],
  ["pharmacy", "b-pharm", "B.Pharm", "బీ.ఫార్మ్", "4 years", "4 సంవత్సరాలు", "10+2 with Physics, Chemistry and Biology or Maths", 60],
];
