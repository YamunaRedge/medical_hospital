import type { ExpressEnv } from "./env.ts";

export interface JwtFoundationConfig {
  accessSecretConfigured: boolean;
  refreshSecretConfigured: boolean;
  accessExpiresIn: string;
  refreshExpiresIn: string;
}

export function jwtConfig(env: ExpressEnv): JwtFoundationConfig {
  return {
    accessSecretConfigured: Boolean(env.JWT_SECRET),
    refreshSecretConfigured: Boolean(env.JWT_REFRESH_SECRET),
    accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
    refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
  };
}
