/**
 * MOCK marketing posters for the site's poster pop-up (Banner rows, placement "popup.poster"; the admin
 * portal edits them later). Offers and prices are SAMPLES and say so.
 *
 * `cta` is what the button does:
 *   "book_test"                     -> the Book a test store
 *   "book_appointment"              -> the booking dialog
 *   "book_appointment:<dept slug>"  -> the booking dialog with that department (and its head) chosen
 * `photo` is a file already in the media library (seed/photos.ts).
 */
export type PosterSeed = { key: string; photo: string; title: [en: string, te: string]; body: [en: string, te: string]; cta: string; ctaLabel: [en: string, te: string]; days?: number };

export const POSTER_PLACEMENT = "popup.poster";

export const POSTERS: PosterSeed[] = [
  {
    key: "full-body",
    photo: "assets/photos/web/stethoscope.webp",
    title: ["Full Body Check-up ₹1,999", "ఫుల్ బాడీ చెకప్ ₹1,999"],
    body: ["60+ tests with a doctor's review. Reports on WhatsApp (sample offer).", "60కి పైగా పరీక్షలు, డాక్టర్ సమీక్షతో. రిపోర్టులు వాట్సాప్‌లో (నమూనా ఆఫర్)."],
    cta: "book_test",
    ctaLabel: ["Book a test", "పరీక్ష బుక్ చేయండి"],
  },
  {
    key: "heart-camp",
    photo: "assets/photos/web/patient-2.webp",
    title: ["Heart Care Camp this Sunday", "ఈ ఆదివారం గుండె సంరక్షణ శిబిరం"],
    body: ["Free ECG and BP check with our cardiologists, 9 am - 1 pm (sample).", "మా గుండె వైద్యులతో ఉచిత ఈసీజీ, బీపీ పరీక్ష, ఉదయం 9 - మధ్యాహ్నం 1 (నమూనా)."],
    cta: "book_appointment:cardiology",
    ctaLabel: ["Book appointment", "అపాయింట్‌మెంట్ బుక్ చేయండి"],
    days: 30,
  },
  {
    key: "diabetes",
    photo: "assets/photos/web/patient-5.webp",
    title: ["Free Diabetes Screening", "ఉచిత మధుమేహ పరీక్ష"],
    body: ["Sugar and HbA1c check for adults over 30, this month (sample offer).", "30 ఏళ్లు పైబడిన వారికి షుగర్, HbA1c పరీక్ష, ఈ నెల (నమూనా ఆఫర్)."],
    cta: "book_test",
    ctaLabel: ["Book a test", "పరీక్ష బుక్ చేయండి"],
    days: 30,
  },
  {
    key: "ortho-hod",
    photo: "assets/photos/web/x-ray-hand.webp",
    title: ["Meet our Orthopaedics HOD", "మా ఆర్థోపెడిక్స్ విభాగాధిపతిని కలవండి"],
    body: ["Knee, back and joint pain? See the head of department this week (sample).", "మోకాలు, నడుము, కీళ్ల నొప్పులా? ఈ వారం విభాగాధిపతిని కలవండి (నమూనా)."],
    cta: "book_appointment:orthopaedics",
    ctaLabel: ["Book appointment", "అపాయింట్‌మెంట్ బుక్ చేయండి"],
  },
  {
    key: "women-health",
    photo: "assets/photos/web/patient-1.webp",
    title: ["Women's Health Package ₹2,499", "మహిళల ఆరోగ్య ప్యాకేజీ ₹2,499"],
    body: ["Thyroid, iron, vitamin D and more in one visit (sample offer).", "థైరాయిడ్, ఐరన్, విటమిన్ డి ఇంకా మరెన్నో ఒకే సందర్శనలో (నమూనా ఆఫర్)."],
    cta: "book_test",
    ctaLabel: ["Book a test", "పరీక్ష బుక్ చేయండి"],
  },
];
