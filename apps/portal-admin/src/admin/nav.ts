/**
 * The admin's sections: one list drives the sidebar, the Ctrl+K palette, role landing pages and
 * the access check on every page. A section shows when the user holds ANY of its permissions
 * (the API enforces the same permissions on its data). Left out by the owner (2026-11-16): News &
 * blog (DECISIONS #8), Careers (deferred), Chatbot and HIS integration (nothing behind them yet).
 */
import {
  Ambulance,
  BookOpen,
  Building2,
  CalendarCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  HelpCircle,
  Image as ImageIcon,
  LayoutDashboard,
  ListOrdered,
  MessageSquareHeart,
  PhoneCall,
  ScrollText,
  Settings,
  ShieldCheck,
  Stethoscope,
  UserCog,
  UserRoundCheck,
  View,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey, RoleKey } from "@nmh/contracts";

export type BadgeKey = "appointments" | "testOrders" | "reports" | "callbacks" | "ambulance" | "feedback";

export interface NavItem {
  key: string;
  label: string;
  href: string; // without the /admin base path (next/link adds it)
  icon: LucideIcon;
  perms: PermissionKey[] | "any";
  badge?: BadgeKey;
  /** What the section is for (page hero and placeholder text). */
  summary: string;
  /** What staff will do there (shown until the section is built). */
  plans?: string[];
}

export interface NavGroup {
  key: string;
  label: string | null; // null: no heading (the top group)
  items: NavItem[];
}

const CONTENT: PermissionKey[] = ["content.edit", "catalog.edit", "content.read"];

export const NAV: NavGroup[] = [
  {
    key: "work",
    label: null,
    items: [
      { key: "overview", label: "Overview", href: "/", icon: LayoutDashboard, perms: "any", summary: "Today at a glance: what needs action and where to go next." },
      { key: "appointments", label: "Appointments", href: "/appointments", icon: CalendarCheck, perms: ["appointment.read"], badge: "appointments", summary: "Bookings made on the website and at the desk.", plans: ["See today's and upcoming bookings by doctor and department", "Check patients in, reschedule or cancel", "Book on behalf of a caller"] },
      { key: "test-orders", label: "Test orders & payments", href: "/test-orders", icon: FlaskConical, perms: ["bill.read", "lab.sample.collect"], badge: "testOrders", summary: "Book Test store orders and their payments.", plans: ["Follow each order from payment to sample to report", "Take counter payments and see online ones", "Find an order by number, mobile or name"] },
      { key: "reports", label: "Reports access", href: "/reports", icon: FileText, perms: ["labreport.read"], badge: "reports", summary: "Lab reports waiting to be checked and released to patients.", plans: ["Reports waiting for a doctor's check", "Release reports to the patient's phone", "See who opened a report and when"] },
      { key: "enquiries", label: "Enquiries & callbacks", href: "/enquiries", icon: PhoneCall, perms: ["callback.manage", "callback.read"], badge: "callbacks", summary: "Call-back requests from the website (estimates, outstation help, contact).", plans: ["Call back in order of request", "Mark called or closed with a note", "See the treatment or topic the visitor asked about"] },
      { key: "ambulance", label: "Ambulance requests", href: "/ambulance", icon: Ambulance, perms: ["ambulance.manage", "ambulance.read"], badge: "ambulance", summary: "Ambulance requests from the website with their location pin.", plans: ["New requests with a sound alert", "Dispatch, arrived, completed", "Call the requester"] },
      { key: "feedback", label: "Feedback", href: "/feedback", icon: MessageSquareHeart, perms: ["feedback.read", "complaint.manage"], badge: "feedback", summary: "Ratings from the feedback QR and the complaints they open.", plans: ["Ratings by department and week", "Complaints with a reply deadline", "Close a complaint with what was done"] },
    ],
  },
  {
    key: "content",
    label: "Content",
    items: [
      { key: "doctors", label: "Doctors", href: "/content/doctors", icon: Stethoscope, perms: CONTENT, summary: "Doctor profiles, photos and OPD timetables shown on the website.", plans: ["Edit a profile in Telugu and English", "Set the weekly timetable and leave", "Draft, publish and undo"] },
      { key: "departments", label: "Departments", href: "/content/departments", icon: Building2, perms: CONTENT, summary: "Department pages: overview, treatments, phones and heads.", plans: ["Edit the overview in Telugu and English", "Choose the head of department and the hero photo", "Order departments on the home page"] },
      { key: "hod-banners", label: "HOD banners", href: "/content/hod-banners", icon: UserRoundCheck, perms: CONTENT, summary: "The Heads of Department carousel on the home page.", plans: ["Choose and order the five heads shown", "Upload a cut-out portrait"] },
      { key: "packages", label: "Health packages", href: "/content/packages", icon: ClipboardList, perms: CONTENT, summary: "Health check packages, their tests and prices.", plans: ["Edit tests in a package", "Change prices (needs price permission)", "Feature packages on the home page"] },
      { key: "pages", label: "Pages", href: "/content/pages", icon: ScrollText, perms: CONTENT, summary: "Information pages: insurance, visitors, privacy, terms and more.", plans: ["Edit each section in Telugu and English", "Preview before publishing", "Roll back to an earlier version"] },
      { key: "patient-guide", label: "Patient guide", href: "/content/patient-guide", icon: BookOpen, perms: CONTENT, summary: "The step-by-step patient guide.", plans: ["Edit steps and their order", "Add photos to steps"] },
      { key: "a-z", label: "A to Z entries", href: "/content/a-z", icon: ListOrdered, perms: CONTENT, summary: "Departments, diseases and treatments in the A to Z finder.", plans: ["Add and edit entries", "Link each entry to a department"] },
      { key: "faqs", label: "FAQs", href: "/content/faqs", icon: HelpCircle, perms: CONTENT, summary: "Frequently asked questions by topic.", plans: ["Edit questions and answers in Telugu and English", "Group and order them"] },
      { key: "banners", label: "Banners & pop-up posters", href: "/content/banners", icon: ImageIcon, perms: CONTENT, summary: "Home banners and the marketing pop-up poster.", plans: ["Upload and crop images", "Schedule start and end dates", "Set how often the poster appears"] },
      { key: "insurance", label: "Insurance & schemes", href: "/content/insurance", icon: ShieldCheck, perms: CONTENT, summary: "Insurers, Arogya Sri and other schemes accepted.", plans: ["Add insurers and their logos", "Edit scheme pages and eligibility questions"] },
      { key: "virtual-tour", label: "Virtual tour", href: "/content/virtual-tour", icon: View, perms: CONTENT, summary: "The stops of the virtual tour.", plans: ["Add stops with photos or 360° views", "Order the stops"] },
    ],
  },
  {
    key: "system",
    label: "System",
    items: [
      { key: "users", label: "Users & roles", href: "/system/users", icon: UserCog, perms: ["user.read"], summary: "Staff accounts and what each role may do." },
      { key: "audit", label: "Audit log", href: "/system/audit", icon: ScrollText, perms: ["audit.read"], summary: "Every sign-in, change and refused action, newest first." },
      { key: "settings", label: "Settings", href: "/system/settings", icon: Settings, perms: ["setting.read"], summary: "Hospital settings and feature switches.", plans: ["Phones, timings and addresses", "Feature switches (online pharmacy)", "Message templates"] },
    ],
  },
];

export const ALL_ITEMS = NAV.flatMap((g) => g.items);

/** Pages reachable from the Ctrl+K palette but not the sidebar. */
export const EXTRA_PAGES: NavItem[] = [
  { key: "ui-kit", label: "UI kit (components)", href: "/ui-kit", icon: LayoutDashboard, perms: ["user.manage"], summary: "Every admin building block in one place, for checking the look and behaviour." },
];

export const canSee = (item: NavItem, perms: ReadonlySet<string>) => item.perms === "any" || item.perms.some((p) => perms.has(p));

export function visibleNav(perms: ReadonlySet<string>): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => canSee(i, perms)) })).filter((g) => g.items.length);
}

/** Where each role lands after signing in (its main work), else Overview. */
const LANDING: Partial<Record<RoleKey, string>> = { reception: "/appointments", lab: "/test-orders", content_editor: "/content/doctors" };
const ROLE_ORDER: RoleKey[] = ["super_admin", "admin", "viewer", "content_editor", "reception", "lab"];
export function landingFor(roles: readonly string[]): string {
  const main = ROLE_ORDER.find((r) => roles.includes(r));
  return (main && LANDING[main]) ?? "/";
}

/** The section a path belongs to: its own item, or the deepest section above it (/content/doctors/<id>). */
export function itemForPath(path: string): NavItem | undefined {
  const p = path.replace(/\/+$/, "") || "/";
  const all = [...ALL_ITEMS, ...EXTRA_PAGES];
  return all.find((i) => i.href === p) ?? all.filter((i) => i.href !== "/" && p.startsWith(`${i.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
}

/** Display names for the roles the admin portal serves (owner's names). */
export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  content_editor: "Content Editor",
  reception: "Front Desk",
  lab: "Lab Admin",
  viewer: "Viewer",
};
