import "server-only";
import { getMessages } from "next-intl/server";

/** The listed message namespaces only (what a client component needs). Kept apart from the
 *  client provider so importing it does not pull next-intl's client runtime into a page. */
export async function messagesFor(ns: string[]) {
  const all = await getMessages();
  return Object.fromEntries(ns.map((k) => [k, all[k]]));
}
