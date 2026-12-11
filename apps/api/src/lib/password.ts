/**
 * Password hashing: argon2id with the OWASP minimum (m=19 MiB, t=2, p=1).
 * @node-rs/argon2 ships prebuilt binaries, so no native build runs on install.
 */
import { hash, verify, type Algorithm } from "@node-rs/argon2";

// Algorithm.Argon2id is an ambient const enum (value 2), which verbatimModuleSyntax cannot import as a value.
const ARGON2ID = 2 as Algorithm;

const PARAMS = { algorithm: ARGON2ID, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string): Promise<string> => hash(password, PARAMS);

export async function verifyPassword(hashed: string, password: string): Promise<boolean> {
  try {
    return await verify(hashed, password);
  } catch {
    return false;
  }
}

/**
 * Hash of a random password, computed once. Verifying against it when the account does not
 * exist keeps the response time the same, so timing does not reveal which usernames exist.
 */
let dummy: Promise<string> | undefined;
export async function verifyAgainstDummy(password: string): Promise<false> {
  dummy ??= hashPassword(`dummy-${Math.random()}-${Date.now()}`);
  await verifyPassword(await dummy, password);
  return false;
}

/** True when a stored hash uses weaker parameters than PARAMS and should be re-hashed on login. */
export function needsRehash(hashed: string): boolean {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/.exec(hashed);
  if (!m) return true;
  return Number(m[1]) < PARAMS.memoryCost || Number(m[2]) < PARAMS.timeCost;
}
