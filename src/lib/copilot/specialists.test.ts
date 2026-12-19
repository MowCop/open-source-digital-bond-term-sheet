import { describe, expect, it } from "vitest";
import { asDeal } from "./deal";
import {
  buildCommunicationXml,
  normalizeSpecialist,
} from "./specialists";

describe("specialist safeguards", () => {
  it("removes unsupported findings and leaves saved terms unchanged", () => {
    const deal = asDeal({ currency: "USD" });
    const report = normalizeSpecialist(
      "compliance",
      {
        summary: "Review",
        terms: [],
        warnings: [],
        missingEvidence: ["Current sanctions check"],
        findings: [
          { topic: "PRIIPs", message: "Review restriction", quote: "No retail sales" },
          { topic: "LEI", message: "Verified", quote: "Invented" },
        ],
        bulletin: "",
        announcement: "",
      },
      "No retail sales",
      deal,
    );
    expect(report.findings).toHaveLength(1);
    expect(report.missingEvidence).toEqual(["Current sanctions check"]);
    expect(deal.currency).toBe("USD");
  });
  it("produces escaped unvalidated XML drafts without source text", () => {
    const xml = buildCommunicationXml(
      asDeal({ issuer: 'A & <B> "C"', sourceText: "private evidence" }),
    );
    expect(xml).toContain("A &amp; &lt;B&gt; &quot;C&quot;");
    expect(xml).toContain('validation="not-BDT-validated"');
    expect(xml).not.toContain("private evidence");
  });
});
