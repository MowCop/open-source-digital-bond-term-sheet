import type {} from "../_shared/ai-gateway/models.d.ts";
import { GatewayError, streamMessage, type MessagesFieldsByModel } from "npm:@lovable.dev/ai-gateway@0.1.22";

type Fields = MessagesFieldsByModel["anthropic/claude-sonnet-5"];
export type SpecialistMessages = Fields["messages"];
export type SpecialistTools = Fields["tools"];
export type SpecialistToolResults = { type: "tool_result"; tool_use_id: string; content: string }[];
type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };

export async function specialistMessage(
  selected: string, system: string, messages: SpecialistMessages,
  tools: SpecialistTools, final: boolean,
): Promise<Block[]> {
  // Match the gateway's existing retired Haiku alias; all other selections stay unchanged.
  const model = selected === "anthropic/claude-haiku-4-5" ? "anthropic/claude-haiku-5-5"
    : selected === "anthropic/claude-opus-5" ? "anthropic/claude-opus-5"
    : selected === "anthropic/claude-opus-5-5" ? "anthropic/claude-opus-5-5"
    : selected === "anthropic/claude-fable-5-1" ? "anthropic/claude-fable-5-1"
    : "anthropic/claude-sonnet-5";
  try {
    const stream = await streamMessage({ model, system, messages, max_tokens: 16000,
      ...(tools?.length ? { tools, tool_choice: { type: final ? "none" as const : "auto" as const } } : {}),
    });
    const blocks = new Map<number, Block>();
    const partial = new Map<number, string>();
    for await (const event of stream) {
      if (event.type === "content_block_start") {
        const block = event.content_block;
        if (block.type === "text") blocks.set(event.index, { type: "text", text: block.text });
        if (block.type === "tool_use") {
          blocks.set(event.index, { type: "tool_use", id: block.id, name: block.name, input: {} });
        }
      }
      if (event.type === "content_block_delta") {
        const block = blocks.get(event.index);
        if (event.delta.type === "text_delta" && block?.type === "text") block.text += event.delta.text;
        if (event.delta.type === "input_json_delta") partial.set(event.index, (partial.get(event.index) ?? "") + event.delta.partial_json);
      }
    }
    for (const [index, block] of blocks) {
      if (block.type === "tool_use") {
        const raw = partial.get(index);
        if (raw) {
          const input: unknown = JSON.parse(raw);
          if (typeof input === "object" && input !== null && !Array.isArray(input)) block.input = input as Record<string, unknown>;
        }
      }
    }
    return [...blocks.entries()].sort(([a], [b]) => a - b).map(([, block]) => block);
  } catch (error) {
    if (error instanceof GatewayError) {
      // Preserve the existing coordinator's credit/policy pause handling.
      const { AiFailure } = await import("./agent.ts");
      throw new AiFailure(error.httpStatus ?? 502, error.message);
    }
    throw error;
  }
}