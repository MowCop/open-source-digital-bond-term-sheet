import { z } from "npm:zod@3";
import { extractionSchema } from "./documents.ts";
import type { Deal } from "./deal.ts";

export const specialistIds = [
  "compliance",
  "pricing",
  "esg",
  "communications",
] as const;
export type SpecialistId = (typeof specialistIds)[number];
export const specialistNames: Record<SpecialistId, string> = {
  compliance: "Compliance & Regulatory",
  pricing: "Pricing & Benchmark",
  esg: "ESG & Sustainable Finance",
  communications: "Syndicate Communications",
};
export const specialistSchema = extractionSchema
  .extend({
    findings: z.array(
      z
        .object({ topic: z.string(), message: z.string(), quote: z.string() })
        .strict(),
    ),
    missingEvidence: z.array(z.string()),
    bulletin: z.string(),
    announcement: z.string(),
  })
  .strict();
export type SpecialistOutput = z.infer<typeof specialistSchema>;
export type SpecialistReport = SpecialistOutput & {
  id: SpecialistId;
  reviewedAt: string;
  xmlDraft: string;
};

export function normalizeSpecialist(
  id: SpecialistId,
  output: SpecialistOutput,
  evidence: string,
  deal: Deal,
): SpecialistReport {
  if (!output.summary.trim())
    throw new Error(`${specialistNames[id]} returned no usable review.`);
  return {
    ...output,
    summary: output.summary.slice(0, 4000),
    terms: output.terms
      .slice(0, 30)
      .filter((t) => t.quote.trim() && evidence.includes(t.quote)),
    findings: output.findings
      .filter((f) => f.quote.trim() && evidence.includes(f.quote))
      .slice(0, 20),
    missingEvidence: output.missingEvidence.slice(0, 20),
    warnings: [
      ...output.warnings.slice(0, 20),
      "Evidence review only; no external registry, legal, market or distribution verification.",
    ],
    bulletin: id === "communications" ? output.bulletin.slice(0, 12000) : "",
    announcement:
      id === "communications" ? output.announcement.slice(0, 12000) : "",
    id,
    reviewedAt: new Date().toISOString(),
    xmlDraft: id === "communications" ? buildCommunicationXml(deal) : "",
  };
}

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
/** Portable draft only: never claim BDT conformance without an agreed XSD. */
export function buildCommunicationXml(deal: Deal) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<DealAnnouncement status="draft" validation="not-BDT-validated">\n' +
    Object.entries(deal)
      .filter(([key]) => key !== "sourceText")
      .map(([key, value]) => `  <${key}>${xmlEscape(value)}</${key}>`)
      .join("\n") +
    "\n</DealAnnouncement>"
  );
}
