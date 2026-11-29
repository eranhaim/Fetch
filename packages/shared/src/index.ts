import { z } from "zod";

// Hebrew default messages for validation errors that have no custom message.
z.config(z.locales.he());

export * from "./constants.ts";
export * from "./money.ts";
export * from "./phone.ts";
export * from "./dates.ts";
export * from "./schemas.ts";
export * from "./types.ts";
export * from "./message.ts";
