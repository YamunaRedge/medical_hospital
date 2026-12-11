/** Shell configuration: the app passes localized labels and links (the shell knows no routes). */
export interface NavLink {
  label: string;
  href: string;
  /** Opens in a new tab (Book Test / Pharmacy stores). */
  external?: boolean;
}

export interface MegaPanel {
  title: string;
  blurb: string;
  photo?: { src: string; alt: string };
  groups: { title: string; links: NavLink[] }[];
  cta?: NavLink;
}

export interface NavItem extends NavLink {
  key: string;
  mega?: MegaPanel;
}

export interface Contact {
  emergency: string;
  ambulance: string;
  reception: string;
  whatsapp: string;
  mapsUrl: string;
}

export interface ShellLabels {
  skip: string;
  menu: string;
  close: string;
  textSize: string;
  smaller: string;
  normal: string;
  larger: string;
  emergency: string;
  ambulance: string;
  enquiry: string;
  whatsapp: string;
  college: string;
  patientLogin: string;
  switchTo: string;
  call: string;
  directions: string;
  book: string;
  bookShort: string;
  search: string;
  needHelp: string;
  allPages: string;
}

/** Window event that opens the booking dialog from any "Book" button (optional preselection). */
export const BOOK_EVENT = "nmh:book";
export interface BookDetail {
  departmentId?: string;
  doctorId?: string;
}
export function openBooking(detail: BookDetail = {}): void {
  window.dispatchEvent(new CustomEvent<BookDetail>(BOOK_EVENT, { detail }));
}
