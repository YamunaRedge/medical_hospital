import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge must know the design tokens: without this it reads `text-body` as a text COLOUR
 * and drops a real colour class next to it (shadcn buttons lost text-primary-foreground and
 * showed dark text on navy). Font sizes and the fixed widths are declared here.
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      "font-size": [{ text: ["display", "h1", "h2", "h3", "body", "small"] }],
      w: [{ w: ["chip", "btn", "avatar", "price", "time"] }],
      "min-w": [{ "min-w": ["btn"] }],
    },
  },
});

/** shadcn/ui class merge helper. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
