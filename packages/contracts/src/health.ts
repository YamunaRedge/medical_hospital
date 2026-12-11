import { z } from "zod";

export const Liveness = z.object({
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
  uptimeSeconds: z.number().nonnegative(),
  time: z.string().datetime(),
});
export type Liveness = z.infer<typeof Liveness>;

export const DependencyCheck = z.object({
  ok: z.boolean(),
  latencyMs: z.number().nonnegative(),
  error: z.string().optional(),
});

export const Readiness = z.object({
  status: z.enum(["ready", "not_ready"]),
  checks: z.object({
    database: DependencyCheck,
    redis: DependencyCheck,
  }),
  requestId: z.string(),
});
export type Readiness = z.infer<typeof Readiness>;
