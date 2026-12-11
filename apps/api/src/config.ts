/** Tunables in one place. Production values; tests override some (short TTLs, low limits). */
export interface AuthConfig {
  accessTtlSec: number;
  refreshTtlSec: number;
  lockoutThreshold: number;
  lockoutMinutes: number;
  otpTtlSec: number;
  otpMaxAttempts: number;
  otpResendSec: number;
  otpMaxPerWindow: number;
  otpWindowSec: number;
  exchangeTtlSec: number;
}

export interface RateLimitConfig {
  /** Every route, per client IP. */
  globalPerMinute: number;
  /** POST /auth/login and /auth/exchange, per IP. */
  loginPerMinute: number;
  /** POST /auth/otp/request and /verify, per IP (the per-mobile limits are in AuthConfig). */
  otpPerMinute: number;
  /** Public forms (ambulance, feedback, enquiries, applications, blood bank), per IP. */
  publicFormPerMinute: number;
  /**
   * Search and type-ahead, per IP. A route limit of their own means the site-read token never exempts
   * them: a free-text query misses every cache, so each one costs a database search.
   */
  searchPerMinute: number;
}

export interface AppConfig {
  nodeEnv: "development" | "test" | "production";
  apiPublicUrl: string;
  corsOrigins: string[];
  cookieSecure: boolean;
  cookieDomain?: string;
  auth: AuthConfig;
  rateLimit: RateLimitConfig;
  /** Presigned upload / download lifetimes. */
  files: { uploadTtlSec: number; downloadTtlSec: number };
  /** Redis key prefix (rate limits, OTP counters). Tests use a per-run prefix. */
  redisPrefix: string;
  /** Environment default for feature flags (a FeatureFlag row overrides it). */
  features: { onlinePharmacy: boolean };
  /** Public sites: told to revalidate their caches after a publish (best effort). */
  publicUrls: { hospital: string | null; college: string | null };
  /** Signed lab-report download links live this long. */
  reportUrlTtlSec: number;
  /** Unpaid online orders and payment intents expire after this long. */
  intentTtlSec: number;
  /** DEMO build: fixed mock sign-in code in development only (DEMO_OTP, default 123456). Null = real random codes. */
  demoOtp: string | null;
}

export function defaultConfig(env: {
  NODE_ENV: AppConfig["nodeEnv"];
  API_PUBLIC_URL: string;
  CORS_ORIGINS: string[];
  COOKIE_DOMAIN?: string;
  ENABLE_ONLINE_PHARMACY?: boolean;
  PUBLIC_HOSPITAL_URL?: string;
  PUBLIC_COLLEGE_URL?: string;
}): AppConfig {
  return {
    nodeEnv: env.NODE_ENV,
    demoOtp: env.NODE_ENV === "development" ? (/^\d{6}$/.test(process.env.DEMO_OTP ?? "") ? process.env.DEMO_OTP! : "123456") : null,
    apiPublicUrl: env.API_PUBLIC_URL,
    corsOrigins: env.CORS_ORIGINS,
    // Browsers drop Secure cookies on plain http://localhost; production is https only (env schema enforces it).
    cookieSecure: env.NODE_ENV === "production",
    cookieDomain: env.COOKIE_DOMAIN,
    auth: {
      accessTtlSec: 15 * 60,
      refreshTtlSec: 30 * 24 * 3600,
      lockoutThreshold: 5,
      lockoutMinutes: 15,
      otpTtlSec: 5 * 60,
      otpMaxAttempts: 5,
      otpResendSec: 30,
      otpMaxPerWindow: 3,
      otpWindowSec: 10 * 60,
      exchangeTtlSec: 60,
    },
    rateLimit: { globalPerMinute: 300, loginPerMinute: 10, otpPerMinute: 10, publicFormPerMinute: 10, searchPerMinute: 300 },
    files: { uploadTtlSec: 10 * 60, downloadTtlSec: 5 * 60 },
    redisPrefix: "nmh:",
    features: { onlinePharmacy: env.ENABLE_ONLINE_PHARMACY ?? false },
    publicUrls: { hospital: env.PUBLIC_HOSPITAL_URL ?? null, college: env.PUBLIC_COLLEGE_URL ?? null },
    reportUrlTtlSec: 5 * 60,
    intentTtlSec: 30 * 60,
  };
}
