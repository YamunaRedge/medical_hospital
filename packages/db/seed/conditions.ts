/**
 * MOCK "conditions we treat" per department (Department.conditions), replacing the generic seed lists
 * (which gave e.g. Dental "Appendicitis"). They feed the department pages and the A to Z index
 * (Diseases tab). Common condition names only; the hospital must review the lists before launch.
 * Applied by `pnpm db:seed:pages` to MOCK departments only.
 */
type C = [en: string, te: string];

export const DEPARTMENT_CONDITIONS: Record<string, C[]> = {
  cardiology: [["Heart attack", "గుండెపోటు"], ["High blood pressure", "అధిక రక్తపోటు"], ["Heart failure", "గుండె వైఫల్యం"], ["Irregular heartbeat", "గుండె లయ తప్పడం"], ["Chest pain", "ఛాతీ నొప్పి"]],
  "general-medicine": [["Fever", "జ్వరం"], ["Diabetes", "మధుమేహం (షుగర్)"], ["Typhoid", "టైఫాయిడ్"], ["Dengue", "డెంగ్యూ"], ["Anaemia", "రక్తహీనత"]],
  orthopaedics: [["Knee arthritis", "మోకాలి కీళ్లవాతం"], ["Back pain", "నడుము నొప్పి"], ["Fractures", "ఎముకలు విరగడం"], ["Frozen shoulder", "భుజం బిగుసుకుపోవడం"], ["Osteoporosis", "ఎముకల బలహీనత"]],
  "obstetrics-gynaecology": [["Pregnancy care", "గర్భధారణ సంరక్షణ"], ["PCOS", "పీసీఓఎస్"], ["Irregular periods", "క్రమం తప్పిన నెలసరి"], ["Fibroids", "గర్భాశయ కణితులు (ఫైబ్రాయిడ్స్)"], ["Menopause problems", "మెనోపాజ్ సమస్యలు"]],
  paediatrics: [["Childhood fever", "పిల్లల జ్వరం"], ["Diarrhoea in children", "పిల్లల విరేచనాలు"], ["Asthma in children", "పిల్లల ఆస్తమా"], ["Newborn jaundice", "నవజాత శిశువు కామెర్లు"], ["Vaccination", "టీకాలు"]],
  "general-surgery": [["Appendicitis", "అపెండిసైటిస్"], ["Gall bladder stones", "పిత్తాశయ రాళ్లు"], ["Hernia", "హెర్నియా"], ["Piles", "మొలలు (పైల్స్)"], ["Lumps and swellings", "గడ్డలు, వాపులు"]],
  neurology: [["Stroke", "పక్షవాతం"], ["Epilepsy", "మూర్ఛ"], ["Migraine", "మైగ్రేన్"], ["Parkinson's disease", "పార్కిన్సన్స్ వ్యాధి"]],
  nephrology: [["Kidney stones", "కిడ్నీ రాళ్లు"], ["Chronic kidney disease", "దీర్ఘకాలిక కిడ్నీ వ్యాధి"], ["Kidney failure", "కిడ్నీ వైఫల్యం"], ["Urine infection", "మూత్ర ఇన్ఫెక్షన్"]],
  urology: [["Prostate enlargement", "ప్రోస్టేట్ పెరుగుదల"], ["Urinary stones", "మూత్రనాళ రాళ్లు"], ["Difficulty passing urine", "మూత్ర విసర్జనలో ఇబ్బంది"]],
  gastroenterology: [["Acidity and ulcers", "ఎసిడిటీ, అల్సర్లు"], ["Jaundice", "కామెర్లు"], ["Fatty liver", "ఫ్యాటీ లివర్"], ["Constipation", "మలబద్ధకం"]],
  pulmonology: [["Asthma", "ఆస్తమా"], ["Tuberculosis", "క్షయ (టీబీ)"], ["COPD", "సీఓపీడీ"], ["Pneumonia", "న్యుమోనియా"]],
  dermatology: [["Eczema", "ఎగ్జిమా"], ["Psoriasis", "సోరియాసిస్"], ["Acne", "మొటిమలు"], ["Fungal skin infection", "చర్మ ఫంగల్ ఇన్ఫెక్షన్"]],
  ent: [["Sinusitis", "సైనసైటిస్"], ["Tonsillitis", "టాన్సిల్స్ వాపు"], ["Hearing loss", "వినికిడి లోపం"], ["Ear infection", "చెవి ఇన్ఫెక్షన్"]],
  ophthalmology: [["Cataract", "కంటిశుక్లం"], ["Glaucoma", "గ్లాకోమా"], ["Diabetic eye disease", "షుగర్ వల్ల కంటి సమస్య"], ["Refractive errors", "దృష్టి లోపం"]],
  psychiatry: [["Depression", "డిప్రెషన్"], ["Anxiety", "ఆందోళన"], ["Sleep problems", "నిద్ర సమస్యలు"], ["Alcohol dependence", "మద్యం వ్యసనం"]],
  endocrinology: [["Diabetes", "మధుమేహం (షుగర్)"], ["Thyroid problems", "థైరాయిడ్ సమస్యలు"], ["Obesity", "అధిక బరువు"]],
  oncology: [["Breast cancer", "రొమ్ము క్యాన్సర్"], ["Oral cancer", "నోటి క్యాన్సర్"], ["Cervical cancer", "గర్భాశయ ముఖద్వార క్యాన్సర్"]],
  neurosurgery: [["Head injury", "తల గాయం"], ["Spine disc problems", "వెన్నుపూస డిస్క్ సమస్యలు"], ["Brain tumour", "మెదడు కణితి"]],
  "cardiothoracic-surgery": [["Blocked heart arteries", "గుండె రక్తనాళాల అడ్డంకి"], ["Heart valve disease", "గుండె కవాటాల వ్యాధి"], ["Lung tumour", "ఊపిరితిత్తుల కణితి"]],
  "plastic-surgery": [["Burns", "కాలిన గాయాలు"], ["Cleft lip", "గ్రహణం మొర్రి"], ["Scars", "మచ్చలు"]],
  dental: [["Tooth decay", "పళ్లు పుచ్చిపోవడం"], ["Gum disease", "చిగుళ్ల వ్యాధి"], ["Tooth pain", "పంటి నొప్పి"]],
  physiotherapy: [["Neck pain", "మెడ నొప్పి"], ["Recovery after surgery", "ఆపరేషన్ తర్వాత కోలుకోవడం"], ["Sports injuries", "క్రీడా గాయాలు"]],
  "emergency-medicine": [["Snake bite", "పాము కాటు"], ["Poisoning", "విషప్రయోగం"], ["Road accident injuries", "రోడ్డు ప్రమాద గాయాలు"]],
  radiology: [["X-ray and scans", "ఎక్స్-రే, స్కాన్లు"], ["Ultrasound", "అల్ట్రాసౌండ్"]],
  pathology: [["Blood and urine tests", "రక్త, మూత్ర పరీక్షలు"], ["Health check-ups", "ఆరోగ్య పరీక్షలు"]],
};
