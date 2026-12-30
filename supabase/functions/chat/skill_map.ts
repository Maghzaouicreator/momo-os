// "I want to learn…" → a skill map to look over. Nothing is saved here: the app shows the
// map first, and saves it once they say it looks right.

import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
// @ts-types="../_shared/skill_map.d.mts"
import { cleanSkillMap, LIMITS, type MapTopic } from "../_shared/skill_map.mjs";

const SCHEMA = {
  type: "object",
  properties: {
    goal: { type: "string", description: "Their goal in under 8 words, starting with a verb" },
    topics: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          area: { type: "string" },
          summary: { type: "string", description: "One line: what being able to do this gives them" },
          subtopics: { type: "array", items: { type: "string" } },
          requires: { type: "array", items: { type: "string" }, description: "Names of topics in this map that come first" },
          target: { type: "integer", description: "How deep to go for this goal, 1 to 5" },
        },
        required: ["name", "area", "summary", "subtopics", "requires", "target"],
        additionalProperties: false,
      },
    },
  },
  required: ["goal", "topics"],
  additionalProperties: false,
};

const SYSTEM =
  "You turn what someone wants to learn into a skill map they could follow for months. " +
  `Write ${LIMITS.minTopics} to ${LIMITS.maxTopics} topics in learning order, in 2 to ${LIMITS.maxAreas} areas. ` +
  "Size it to their goal and to what they already know: a hobby needs fewer topics than a career change. " +
  "Topic names are short and concrete, something a person can practise, never a course title. " +
  "Most topics build on one or two others; the first ones build on none. Use their words where you can.";

export async function draftSkillMap(
  client: Anthropic, model: string, learn: string, level: string,
): Promise<{ goal: string; topics: MapTopic[] }> {
  const messages: Anthropic.MessageParam[] = [{
    role: "user",
    content: `What I want to learn, and why: ${learn.slice(0, 2000)}\n\nWhat I can already do: ${level.slice(0, 1000) || "not much yet"}`,
  }];
  for (let attempt = 0; ; attempt++) {
    const reply = await client.messages.stream({
      model, max_tokens: 16_000, system: SYSTEM, messages,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    }).finalMessage();
    if (reply.stop_reason !== "end_turn") {
      if (attempt < 1 && reply.stop_reason !== "refusal") continue;
      throw new Error(`No skill map: ${reply.stop_reason}`);
    }
    const text = reply.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    try {
      const draft = JSON.parse(text);
      return { goal: String(draft.goal), topics: cleanSkillMap(draft.topics) };
    } catch (err) {
      // The schema can't say "prerequisites must exist"; the checker can, so Claude gets its reasons.
      if (attempt >= 1) throw err;
      messages.push({ role: "assistant", content: reply.content }, { role: "user", content: (err as Error).message });
    }
  }
}
