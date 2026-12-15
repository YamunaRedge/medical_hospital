import { z } from "zod";

const emptyToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;
const optionalText = z.preprocess(emptyToUndefined, z.string().trim().min(1).optional());
const optionalSecret = z.preprocess(emptyToUndefined, z.string().optional());
const optionalPort = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().min(1).max(65535).optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: optionalText,
  API_PUBLIC_URL: z.string().url().default("http://localhost:4000"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  DATABASE_URL: optionalText,
  DB_HOST: optionalText,
  DB_PORT: optionalPort,
  DB_NAME: optionalText,
  DB_USER: optionalText,
  DB_PASSWORD: optionalSecret,
  STORAGE_TYPE: z.enum(["local"]).default("local"),
  LOCAL_STORAGE_PATH: z.string().default("./nmh_uploads"),
  MAX_FILE_SIZE: z.coerce.number().int().positive().default(52428800),
  JWT_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("30d"),
  FIELD_ENCRYPTION_KEY: z.string().optional(),
  FIELD_ENCRYPTION_KEY_ID: z.string().optional(),
  DEMO_OTP: z.string().optional(),
  S3_ENDPOINT: z.string().url().optional(),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export const EXPRESS_ENV_KEYS = Object.keys(envSchema.shape);
type ParsedExpressEnv = z.infer<typeof envSchema>;
export type ExpressEnv = Omit<ParsedExpressEnv, "API_HOST"> & { API_HOST: string };

export function mergeExpressEnvSources(rootEnv: NodeJS.ProcessEnv, processEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...rootEnv, ...processEnv };
}

export function readExpressEnv(source: NodeJS.ProcessEnv = process.env): ExpressEnv {
  const parsed = envSchema.parse({ ...source, PORT: source.PORT ?? source.API_PORT });
  const host = parsed.API_HOST ?? (parsed.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
  return {
    ...parsed,
    API_HOST: source.RENDER === "true" ? "0.0.0.0" : host,
  };
}
