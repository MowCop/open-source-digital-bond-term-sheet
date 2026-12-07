// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
const { stream } = vi.hoisted(() => ({ stream: vi.fn() }));
vi.mock("npm:@lovable.dev/ai-gateway@0.1.22", () => ({ streamMessage: stream, GatewayError: class extends Error {} }));
const modulePath = "../../../supabase/functions/deal-copilot/specialist-model.ts";
const { specialistMessage } = await import(modulePath);
async function* events() {
  yield { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } };
  yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: '{"summary":"Reviewed"}' } };
  yield { type: "message_stop" };
}
afterEach(() => vi.resetAllMocks());
it("disables tools for final synthesis while retaining the model and output budget", async () => {
  stream.mockResolvedValue(events());
  const tools = [{ name: "readLiveChecks", input_schema: { type: "object" } }];
  const result = await specialistMessage("anthropic/claude-sonnet-5", "Review", [{ role: "user", content: "Saved terms" }], tools, true);
  expect(stream.mock.calls[0][0]).toMatchObject({ model: "anthropic/claude-sonnet-5", max_tokens: 16000, tool_choice: { type: "none" } });
  expect(result).toEqual([{ type: "text", text: '{"summary":"Reviewed"}' }]);
});
it("preserves normal research tool use and assembles streamed JSON arguments", async () => {
  stream.mockResolvedValue((async function* () {
    yield { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "c1", name: "lookupLei", input: {} } };
    yield { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '{"lei":' } };
    yield { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: '"test"}' } };
  })());
  const result = await specialistMessage("anthropic/claude-opus-5", "Review", [], [{ name: "lookupLei", input_schema: { type: "object" } }], false);
  expect(stream.mock.calls[0][0]).toMatchObject({ model: "anthropic/claude-opus-5", tool_choice: { type: "auto" } });
  expect(result).toEqual([{ type: "tool_use", id: "c1", name: "lookupLei", input: { lei: "test" } }]);
});