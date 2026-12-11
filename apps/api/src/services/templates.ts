/**
 * System message templates (Telugu first, English second). These are product text, not mock
 * data. Admins edit them in the admin portal; each edit is a new version and the placeholders
 * must stay the same so a template can never be sent half-filled.
 */
export interface DefaultTemplate {
  key: string;
  channel: "whatsapp" | "sms" | "email" | "push";
  te: string;
  en: string;
}

export const DEFAULT_TEMPLATES: readonly DefaultTemplate[] = [
  {
    key: "auth.otp",
    channel: "sms",
    te: "నారాయణ హాస్పిటల్: మీ లాగిన్ కోడ్ {{code}}. ఇది {{minutes}} నిమిషాల్లో ముగుస్తుంది. ఈ కోడ్‌ను ఎవరితోనూ పంచుకోవద్దు.",
    en: "Narayana Hospital: your sign-in code is {{code}}. It expires in {{minutes}} minutes. Do not share it with anyone.",
  },
  {
    key: "auth.otp",
    channel: "whatsapp",
    te: "నారాయణ హాస్పిటల్: మీ లాగిన్ కోడ్ {{code}}. ఇది {{minutes}} నిమిషాల్లో ముగుస్తుంది. ఈ కోడ్‌ను ఎవరితోనూ పంచుకోవద్దు.",
    en: "Narayana Hospital: your sign-in code is {{code}}. It expires in {{minutes}} minutes. Do not share it with anyone.",
  },
  {
    key: "auth.locked",
    channel: "email",
    te: "{{name}} గారూ, అనేకసార్లు తప్పు పాస్‌వర్డ్ ఇచ్చినందున మీ ఖాతా {{until}} వరకు తాత్కాలికంగా లాక్ చేయబడింది. ఇది మీరు కాకపోతే వెంటనే నిర్వాహకులకు తెలియజేయండి.",
    en: "Dear {{name}}, your account is locked until {{until}} after several wrong passwords. If this was not you, tell the administrator at once.",
  },
  {
    key: "user.welcome",
    channel: "email",
    te: "{{name}} గారూ, నారాయణ పోర్టల్‌లో మీ ఖాతా సిద్ధంగా ఉంది. మీ లాగిన్ పేరు: {{login}}. మొదటిసారి లాగిన్ అయిన తర్వాత పాస్‌వర్డ్ మార్చండి.",
    en: "Dear {{name}}, your Narayana portal account is ready. Your sign-in name: {{login}}. Please change your password after your first sign-in.",
  },
  {
    key: "auth.password.changed",
    channel: "email",
    te: "{{name}} గారూ, మీ పాస్‌వర్డ్ మార్చబడింది. ఇది మీరు చేయకపోతే వెంటనే నిర్వాహకులకు తెలియజేయండి.",
    en: "Dear {{name}}, your password was changed. If you did not do this, tell the administrator at once.",
  },
  // M4: patient and staff messages for the linkage flows (WhatsApp for patients; SMS where no WhatsApp is expected).
  {
    key: "appointment.confirmed",
    channel: "whatsapp",
    te: "{{name}} గారూ, నారాయణ హాస్పిటల్‌లో మీ అపాయింట్‌మెంట్ ఖరారైంది. డాక్టర్: {{doctor}}. సమయం: {{time}}. సూచన సంఖ్య: {{ref}}. 15 నిమిషాలు ముందుగా రండి.",
    en: "Dear {{name}}, your appointment at Narayana Hospital is confirmed. Doctor: {{doctor}}. Time: {{time}}. Reference: {{ref}}. Please come 15 minutes early.",
  },
  {
    key: "appointment.reschedule_needed",
    channel: "whatsapp",
    te: "{{name}} గారూ, క్షమించండి: {{doctor}} గారు {{date}} న అందుబాటులో ఉండరు. దయచేసి మీ అపాయింట్‌మెంట్ (సూచన {{ref}}) ను మరో సమయానికి మార్చుకోండి లేదా ఆసుపత్రికి కాల్ చేయండి.",
    en: "Dear {{name}}, sorry: {{doctor}} is not available on {{date}}. Please move your appointment (reference {{ref}}) to another time or call the hospital.",
  },
  {
    key: "queue.alert",
    channel: "whatsapp",
    te: "మీ టోకెన్ {{number}} కి ముందు ఇంకా {{ahead}} మంది మాత్రమే ఉన్నారు. దయచేసి OPD వద్దకు రండి.",
    en: "Only {{ahead}} people are ahead of your token {{number}}. Please come to the OPD.",
  },
  {
    key: "lab.report.ready",
    channel: "whatsapp",
    te: "{{name}} గారూ, మీ ల్యాబ్ రిపోర్ట్ (ఆర్డర్ {{orderNo}}) సిద్ధంగా ఉంది. పేషెంట్ పోర్టల్‌లో చూడండి లేదా ల్యాబ్ కౌంటర్ వద్ద తీసుకోండి.",
    en: "Dear {{name}}, your lab report (order {{orderNo}}) is ready. View it in the patient portal or collect it at the lab counter.",
  },
  {
    key: "pharmacy.pickup",
    channel: "whatsapp",
    te: "{{name}} గారూ, మీ మందులు (ఆర్డర్ {{orderNo}}) సిద్ధంగా ఉన్నాయి. ఫార్మసీ కౌంటర్ వద్ద ఈ కోడ్ చూపించండి: {{code}}",
    en: "Dear {{name}}, your medicines (order {{orderNo}}) are ready. Show this code at the pharmacy counter: {{code}}",
  },
  {
    key: "payment.receipt",
    channel: "whatsapp",
    te: "{{name}} గారూ, {{amount}} చెల్లింపు అందింది. రసీదు సంఖ్య: {{receiptNo}}. ధన్యవాదాలు, నారాయణ హాస్పిటల్.",
    en: "Dear {{name}}, we received your payment of {{amount}}. Receipt number: {{receiptNo}}. Thank you, Narayana Hospital.",
  },
  {
    key: "payment.refund",
    channel: "whatsapp",
    te: "{{name}} గారూ, బిల్లు {{billNo}} పై {{amount}} తిరిగి చెల్లించబడింది. ఆన్‌లైన్ చెల్లింపులకు ఇది 5-7 పని దినాల్లో మీ ఖాతాలో జమ అవుతుంది.",
    en: "Dear {{name}}, {{amount}} has been refunded on bill {{billNo}}. For online payments it reaches your account in 5-7 working days.",
  },
  {
    key: "ambulance.duty",
    channel: "sms",
    te: "అంబులెన్స్ అభ్యర్థన {{ref}}: {{location}}. కాల్ చేసినవారు: {{mobile}}. వెంటనే స్పందించండి.",
    en: "Ambulance request {{ref}}: {{location}}. Caller: {{mobile}}. Respond now.",
  },
  {
    key: "ambulance.ack",
    channel: "sms",
    te: "నారాయణ హాస్పిటల్: మీ అంబులెన్స్ అభ్యర్థన అందింది. సూచన సంఖ్య {{ref}}. మా బృందం మీకు వెంటనే కాల్ చేస్తుంది.",
    en: "Narayana Hospital: we have your ambulance request. Reference {{ref}}. Our team will call you right away.",
  },
  {
    key: "ambulance.status",
    channel: "sms",
    te: "నారాయణ హాస్పిటల్: అంబులెన్స్ అభ్యర్థన {{ref}} స్థితి: {{status}}.",
    en: "Narayana Hospital: ambulance request {{ref}} status: {{status}}.",
  },
  {
    key: "referral.status",
    channel: "sms",
    te: "నారాయణ హాస్పిటల్: మీరు రిఫర్ చేసిన {{ref}} స్థితి: {{status}}.",
    en: "Narayana Hospital: your referral {{ref}} is now: {{status}}.",
  },
  {
    key: "feedback.low",
    channel: "email",
    te: "తక్కువ రేటింగ్ ({{rating}}/5) వచ్చింది: విభాగం {{dept}}. ఫిర్యాదు {{ref}} 48 గంటల్లో పరిష్కరించాలి.",
    en: "A low rating ({{rating}}/5) was received for {{dept}}. Complaint {{ref}} must be resolved within 48 hours.",
  },
  {
    key: "admissions.enquiry.ack",
    channel: "sms",
    te: "{{name}} గారూ, నారాయణ మెడికల్ కాలేజీ: మీ ప్రశ్న అందింది (సూచన {{ref}}). అడ్మిషన్స్ కార్యాలయం త్వరలో మిమ్మల్ని సంప్రదిస్తుంది.",
    en: "Dear {{name}}, Narayana Medical College: we have your enquiry (reference {{ref}}). The admissions office will contact you soon.",
  },
];

export const EMAIL_SUBJECTS: Record<string, { te: string; en: string }> = {
  "auth.locked": { te: "మీ ఖాతా తాత్కాలికంగా లాక్ అయింది", en: "Your account is temporarily locked" },
  "user.welcome": { te: "నారాయణ పోర్టల్ ఖాతా", en: "Your Narayana portal account" },
  "auth.password.changed": { te: "పాస్‌వర్డ్ మార్చబడింది", en: "Password changed" },
  "feedback.low": { te: "తక్కువ రేటింగ్ హెచ్చరిక", en: "Low rating alert" },
};
