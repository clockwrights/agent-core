/**
 * Structured final output: the run ends when the model calls a
 * schema-validated "final answer" tool, and the validated arguments become
 * the run's typed `output`.
 */

import type { TSchema } from "@earendil-works/pi-ai";
import type { AgentTool } from "./types.js";

/** Default name of the tool the model calls with its final answer. */
export const DEFAULT_OUTPUT_TOOL_NAME = "final_answer";

/** Default number of reminders before the run ends with reason "output_missing". */
export const DEFAULT_OUTPUT_MAX_RETRIES = 2;

/** Opt-in structured final output (`ToolAgentRunInput.output`). */
export interface StructuredOutputOptions<TParameters extends TSchema = TSchema> {
  /** Schema of the final answer (an object schema; it becomes the tool's parameters). */
  schema: TParameters;
  /** Name of the final-answer tool. Default "final_answer". Must not clash with another tool. */
  toolName?: string;
  /** Tool description shown to the model. Default: asks for the final answer in this shape. */
  description?: string;
  /**
   * How often the model is reminded when it stops without a valid final
   * answer (a text-only reply, or a call whose arguments fail the schema).
   * After that, the run ends with reason "output_missing". Default 2.
   */
  maxRetries?: number;
}

/** Text of the reminder sent when the model stops without calling the final-answer tool. */
export function outputReminder(toolName: string): string {
  return `You have not given your final answer yet. Call the \`${toolName}\` tool now with the final answer; do not reply with text only.`;
}

/** The final-answer tool the runtime adds for `output`. Its result ends the run. */
export function createOutputTool(options: StructuredOutputOptions): AgentTool<any, unknown> {
  const name = options.toolName ?? DEFAULT_OUTPUT_TOOL_NAME;
  return {
    name,
    label: "Final answer",
    description:
      options.description ??
      "Give your final answer. Call this exactly once, when you are done, with arguments that match the schema.",
    parameters: options.schema,
    execute: async (_toolCallId, params) => ({
      content: [{ type: "text", text: "Final answer recorded." }],
      details: params,
      terminate: true,
    }),
  };
}
