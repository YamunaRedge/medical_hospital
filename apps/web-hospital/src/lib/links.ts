/** Arogya Sri has its own page (with the eligibility check); other schemes share one template. */
export const schemeHref = (locale: string, slug: string) => (slug === "dr-ysr-aarogyasri" ? `/${locale}/arogya-sri` : `/${locale}/schemes/${slug}`);

