/** Feature flags: a FeatureFlag row (admin toggle) wins over the environment default. */
import type { Deps } from "../deps.ts";

const ENV_DEFAULTS = { ENABLE_ONLINE_PHARMACY: (d: Deps) => d.config.features.onlinePharmacy } as const;
export type FlagKey = keyof typeof ENV_DEFAULTS;

export async function flagEnabled(deps: Deps, key: FlagKey): Promise<boolean> {
  const row = await deps.db.featureFlag.findUnique({ where: { key }, select: { enabled: true } });
  return row ? row.enabled : ENV_DEFAULTS[key](deps);
}
