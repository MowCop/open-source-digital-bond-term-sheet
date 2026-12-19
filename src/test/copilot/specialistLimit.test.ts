// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
const { message, knowledge } = vi.hoisted(() => ({ message: vi.fn(), knowledge: vi.fn() }));
vi.mock("../../../supabase/functions/deal-copilot/specialist-model.ts", () => ({ specialistMessage: message }));
vi.mock("../../../supabase/functions/deal-copilot/knowledge/tools.ts", () => ({
  knowledgeSpecs: {}, offeredKnowledge: () => [], runKnowledgeTool: knowledge,
}));
// Dynamic path keeps Deno-only dependencies out of the browser TypeScript graph.
const specialistPath = "../../../supabase/functions/deal-copilot/specialists.ts";
const { runSpecialist, runSpecialistPanel } = await import(specialistPath);

const report = { summary: "Evidence reviewed", terms: [], warnings: [], findings: [], missingEvidence: [], bulletin: "", announcement: "" };
const input = { model: "anthropic/claude-sonnet-5", deal: { issuer: "", currency: "", size: "", coupon: "", maturity: "", isin: "", governingLaw: "", sourceText: "" }, evidence: "" };
const call = [{ type: "tool_use", id: "lookup", name: "readLiveChecks", input: {} }];
afterEach(() => vi.resetAllMocks());
describe("bounded specialist reviews", () => {
  it("synthesizes after eight research rounds and discloses the limit", async () => {
    knowledge.mockResolvedValue({ checks: [] });
    message.mockResolvedValue(call).mockImplementationOnce(() => call);
    message.mockImplementation((...args) => args[4] ? [{ type: "text", text: JSON.stringify(report) }] : call);
    const result = await runSpecialist({ ...input, id: "compliance" });
    expect(message).toHaveBeenCalledTimes(9);
    expect(knowledge).toHaveBeenCalledTimes(8);
    expect(message.mock.calls[8][4]).toBe(true);
    expect(message.mock.calls[8][2]).toHaveLength(17);
    expect(result.warnings.some(w => w.includes("review is incomplete"))).toBe(true);
    expect(result.terms).toEqual([]);
  });
  it("returns an incomplete report, without another retry or tool execution, if synthesis still calls tools", async () => {
    message.mockResolvedValue(call); knowledge.mockResolvedValue({});
    const result = await runSpecialist({ ...input, id: "communications" });
    expect(message).toHaveBeenCalledTimes(9);
    expect(knowledge).toHaveBeenCalledTimes(8);
    expect(result.summary).toContain("incomplete");
    expect(result.findings).toEqual([]);
    expect(result.bulletin).toBe(""); expect(result.announcement).toBe(""); expect(result.xmlDraft).toBe("");
  });
  it("does not disguise malformed final synthesis as a complete review", async () => {
    message.mockImplementation((...args) => args[4] ? [{ type: "text", text: '{"summary":' }] : call);
    knowledge.mockResolvedValue({});
    const result = await runSpecialist({ ...input, id: "pricing" });
    expect(message).toHaveBeenCalledTimes(9);
    expect(result.missingEvidence).toEqual(["The specialist could not finish within the bounded research budget."]);
  });
  it("keeps normal successful reviews unchanged", async () => {
    message.mockResolvedValue([{ type: "text", text: JSON.stringify(report) }]);
    const result = await runSpecialist({ ...input, id: "esg" });
    expect(message).toHaveBeenCalledTimes(1);
    expect(result.summary).toBe("Evidence reviewed");
    expect(result.warnings.some(w => w.includes("limit"))).toBe(false);
  });
  it("keeps the incomplete warning visible even when the report already has twenty warnings", async () => {
    const full = { ...report, warnings: Array.from({ length: 20 }, (_, i) => `Warning ${i}`), missingEvidence: Array.from({ length: 20 }, (_, i) => `Missing ${i}`) };
    message.mockImplementation((...args) => args[4] ? [{ type: "text", text: JSON.stringify(full) }] : call);
    knowledge.mockResolvedValue({});
    const result = await runSpecialist({ ...input, id: "compliance" });
    expect(result.warnings[0]).toContain("review is incomplete");
    expect(result.missingEvidence[0]).toContain("research budget");
  });
  it("allows all four bounded specialists to return incomplete reports", async () => {
    message.mockResolvedValue(call); knowledge.mockResolvedValue({});
    const results = await runSpecialistPanel(input);
    expect(results).toHaveLength(4);
    expect(results.every(r => r.summary.includes("incomplete"))).toBe(true);
  });
  it("does not swallow actual service failures", async () => {
    message.mockRejectedValue(new Error("AI unavailable"));
    await expect(runSpecialistPanel(input)).rejects.toThrow("AI unavailable");
  });
});