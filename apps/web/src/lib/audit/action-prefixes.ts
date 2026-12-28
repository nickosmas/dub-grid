import { z } from "zod";

/** The categories a log is narrowed to, as "billing.,gdpr." in an address. */
export const actionPrefixesSchema = z
  .string()
  .min(1)
  .max(500)
  .optional()
  .transform((value) =>
    value
      ? value
          .split(",")
          .map((part) => part.trim())
          .filter((part) => /^[a-z0-9_]+\.$/.test(part))
      : undefined,
  );
