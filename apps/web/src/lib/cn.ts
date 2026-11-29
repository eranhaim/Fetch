import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge our custom theme names, so "shadow-card" and "text-muted" merge correctly.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [{ shadow: ["card", "float", "pop"] }],
    },
  },
});

/** Joins class names; when two classes conflict, the later one wins. */
export function cn(...values: ClassValue[]): string {
  return twMerge(clsx(values));
}
