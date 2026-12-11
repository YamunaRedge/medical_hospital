import type { Metadata } from "next";
import { AuditPage } from "@/admin/pages/audit";

export const metadata: Metadata = { title: "Audit log" };

export default function Audit() {
  return <AuditPage />;
}
