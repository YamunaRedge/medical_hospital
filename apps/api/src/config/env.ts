import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_HOST: z.string().default("127.0.0.1"),
  API_PUBLIC_URL: z.string().url().default("http://localhost:4000"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().optional(),
  DB_HOST: z.string().optional(),
  DB_PORT: z.coerce.number().int().optional(),
  DB_NAME: z.string().optional(),
  DB_USER: z.string().optional(),
  DB_PASSWORD: z.string().optional(),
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
export type ExpressEnv = z.infer<typeof envSchema>;

export function readExpressEnv(source: NodeJS.ProcessEnv = process.env): ExpressEnv {
  return envSchema.parse({ ...source, PORT: source.PORT ?? source.API_PORT });
}
