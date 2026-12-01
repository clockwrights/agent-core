// ---------------------------------------------------------------------------
// Tests: structured final output (`output`) — the run ends on a valid
// final-answer call, reminders on text-only replies and invalid calls, the
// retry limit, prepareStep narrowing, state round trip.
// ---------------------------------------------------------------------------

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { Type, type ToolResultMessage } from "@earendil-works/pi-ai";
import {
  DEFAULT_OUTPUT_MAX_RETRIES,
  DEFAULT_OUTPUT_TOOL_NAME,
  outputReminder,
  parseRunState,
  runAgent,
  type AgentTool,
} from "../src/index.js";
import { collectEvents, createReplayModel, replyText, replyToolCalls, type ReplayModel, type ReplayStep } from "../src/testing.js";

const models: ReplayModel[] = [];
afterEach(() => {
  while (models.length) models.pop()!.dispose();
});

function script(...steps: ReplayStep[]): ReplayModel {
  const replay = createReplayModel(steps);
  models.push(replay);
  return replay;
}

const Answer = Type.Object({ city: Type.String(), population: Type.Number() });
const answer = (args: Record<string, unknown>, id = "f1") => replyToolCalls([{ name: "final_answer", id, arguments: args }]);

const lookupCalls: string[] = [];
const lookup: AgentTool = {
  name: "lookup",
  label: "lookup",
  description: "Look something up.",
  parameters: Type.Object({}),
  execute: async (id) => {
    lookupCalls.push(id);
    return { content: [{ type: "text", text: "Paris, 2.1 million" }], details: {} };
  },
};

const userTexts = (messages: { role: string; content: unknown }[]) =>
  messages
    .filter((m) => m.role === "user")
    .map((m) => (m.content as Array<{ type: string; text?: string }>).map((c) => c.text ?? "").join(""));

test("defaults", () => {
  assert.equal(DEFAULT_OUTPUT_TOOL_NAME, "final_answer");
  assert.equal(DEFAULT_OUTPUT_MAX_RETRIES, 2);
});

test("a valid final answer ends the run with the typed output; other tools of the batch still run", async () => {
  lookupCalls.length = 0;
  const replay = script(
    replyToolCalls([
      { name: "lookup", id: "l1" },
      { name: "final_answer", id: "f1", arguments: { city: "Paris", population: 2.1 } },
    ]),
  );
  const events = collectEvents();
  const result = await runAgent({ systemPrompt: "s", model: replay.model, tools: [lookup], prompt: "go", output: { schema: Answer } }, events.emit);
  assert.equal(result.reason, "completed");
  assert.deepEqual(result.output, { city: "Paris", population: 2.1 });
  assert.deepEqual(result.state.output, result.output);
  assert.deepEqual(events.ofType("agent_end")[0]!.output, result.output);
  assert.deepEqual(lookupCalls, ["l1"]);
  assert.equal(replay.calls.length, 1, "no further model call after the final answer");
  const offered = replay.calls[0]!.tools!;
  assert.deepEqual(offered.map((t) => t.name), ["lookup", "final_answer"]);
  assert.deepEqual(offered[1]!.parameters, Answer);
});

test("a text-only reply gets a reminder, then the final answer ends the run", async () => {
  const replay = script(replyText("It is Paris."), answer({ city: "Paris", population: 2.1 }));
  const result = await runAgent({ systemPrompt: "s", model: replay.model, tools: [], prompt: "go", output: { schema: Answer } });
  assert.equal(result.reason, "completed");
  assert.deepEqual(result.output, { city: "Paris", population: 2.1 });
  assert.deepEqual(userTexts(result.messages), ["go", outputReminder("final_answer")]);
  assert.equal(result.state.turns, 2);
});

test("invalid final-answer arguments are fed back as an error and count as a retry", async () => {
  const replay = script(answer({ city: "Paris" }, "bad"), answer({ city: "Paris", population: 2.1 }, "good"));
  const result = await runAgent({ systemPrompt: "s", model: replay.model, tools: [], prompt: "go", output: { schema: Answer } });
  assert.equal(result.reason, "completed");
  assert.deepEqual(result.output, { city: "Paris", population: 2.1 });
  const firstResult = replay.calls[1]!.messages.find((m): m is ToolResultMessage => m.role === "toolResult")!;
  assert.equal(firstResult.isError, true);
  assert.match(JSON.stringify(firstResult.content), /population/);
});

test("after maxRetries the run ends with reason output_missing", async () => {
  const replay = script(replyText("a"), replyText("b"), replyText("c"), replyText("never asked"));
  const result = await runAgent({ systemPrompt: "s", model: replay.model, tools: [], prompt: "go", output: { schema: Answer } });
  assert.equal(result.reason, "output_missing");
  assert.equal(result.output, undefined);
  assert.equal(replay.calls.length, 3, "first reply + 2 reminders");
  assert.equal(result.state.endReason, "output_missing");

  const strict = script(replyText("a"));
  const none = await runAgent({ systemPrompt: "s", model: strict.model, tools: [], prompt: "go", output: { schema: Answer, maxRetries: 0 } });
  assert.equal(none.reason, "output_missing");
  assert.equal(strict.calls.length, 1);

  const invalid = script(answer({}, "x1"), answer({}, "x2"));
  const bad = await runAgent({ systemPrompt: "s", model: invalid.model, tools: [], prompt: "go", output: { schema: Answer, maxRetries: 1 } });
  assert.equal(bad.reason, "output_missing");
  assert.equal(invalid.calls.length, 2);
});

test("custom tool name and description; prepareStep narrowing keeps the final-answer tool; input.tools untouched", async () => {
  const tools = [lookup];
  const replay = script(replyToolCalls([{ name: "submit", id: "s1", arguments: { city: "Rome", population: 2.8 } }]));
  const result = await runAgent({
    systemPrompt: "s",
    model: replay.model,
    tools,
    prompt: "go",
    output: { schema: Answer, toolName: "submit", description: "Submit the result." },
    prepareStep: () => ({ activeTools: [] }),
  });
  assert.equal(result.reason, "completed");
  assert.deepEqual(result.output, { city: "Rome", population: 2.8 });
  assert.deepEqual(replay.calls[0]!.tools!.map((t) => [t.name, t.description]), [["submit", "Submit the result."]]);
  assert.deepEqual(tools.map((t) => t.name), ["lookup"], "the caller's tool list is not changed");
});

test("input validation: name clash and maxRetries", async () => {
  const replay = script(replyText("x"));
  await assert.rejects(
    runAgent({ systemPrompt: "s", model: replay.model, tools: [{ ...lookup, name: "final_answer" }], prompt: "go", output: { schema: Answer } }),
    /clashes with a tool/,
  );
  await assert.rejects(
    runAgent({ systemPrompt: "s", model: replay.model, tools: [], prompt: "go", output: { schema: Answer, maxRetries: -1 } }),
    /non-negative integer/,
  );
});

test("the output survives a JSON round trip of the state", async () => {
  const replay = script(answer({ city: "Oslo", population: 0.7 }));
  const result = await runAgent({ systemPrompt: "s", model: replay.model, tools: [], prompt: "go", output: { schema: Answer } });
  const restored = parseRunState(JSON.stringify(result.state));
  assert.deepEqual(restored.output, { city: "Oslo", population: 0.7 });
});

test("without output nothing changes: no extra tool, a text-only reply completes", async () => {
  const replay = script(replyText("done"));
  const result = await runAgent({ systemPrompt: "s", model: replay.model, tools: [lookup], prompt: "go" });
  assert.equal(result.reason, "completed");
  assert.equal(result.output, undefined);
  assert.equal("output" in result.state, false);
  assert.deepEqual(replay.calls[0]!.tools!.map((t) => t.name), ["lookup"]);
});
