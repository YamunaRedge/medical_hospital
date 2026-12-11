import type { Metadata } from "next";
import { UsersPage } from "@/admin/pages/users";

export const metadata: Metadata = { title: "Users & roles" };

export default function Users() {
  return <UsersPage />;
}
