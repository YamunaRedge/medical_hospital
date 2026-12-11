import type { Readable } from "node:stream";

/**
 * Content sniffing from magic bytes. The declared Content-Type is client-controlled, so an
 * upload is accepted only when its first bytes match the declared type.
 */
export function sniffMime(head: Buffer): string | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => head[at + i] === b);
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf"; // %PDF-
  return null;
}

/**
 * Antivirus hook. Production plugs in a real scanner (ClamAV clamd, a cloud scanning API)
 * behind this interface. The dev scanner only knows the EICAR test signature, so it reports
 * "infected" for EICAR and "not_scanned" for everything else: it never claims "clean".
 */
export interface AntivirusScanner {
  readonly name: string;
  /**
   * Called with the start of the file (first 1 KiB), its length, and open() for the whole object
   * (a real scanner such as clamd INSTREAM reads the full stream; the dev scanner only needs the head).
   */
  scan(head: Buffer, sizeBytes: number, open: () => Promise<Readable>): Promise<"clean" | "infected" | "not_scanned">;
}

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export class EicarTestScanner implements AntivirusScanner {
  readonly name = "eicar-test-signature";
  async scan(head: Buffer): Promise<"infected" | "not_scanned"> {
    return head.subarray(0, 1024).toString("latin1").includes(EICAR) ? "infected" : "not_scanned";
  }
}
