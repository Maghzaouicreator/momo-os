// What Momo is made of: the instructions, the tools, and guides it opens when needed.

import { tools } from "../mcp/tools.ts";
import type { AgentTool } from "./agent.ts";
import { GUIDES, INSTRUCTIONS } from "./prompts.mjs";

// The session guides are 46 KB and most messages need none of them, so they stay out of the
// instructions. Momo opens the one it needs, the way a Skill loads.
const openGuide: AgentTool = {
  name: "open_guide",
  description:
    "Open one of the session guides the instructions mention, before running that session (the check-in, the " +
    "Sunday review, first setup...). Not needed for a quick note or a question.",
  inputSchema: {
    type: "object",
    properties: { name: { type: "string", enum: Object.keys(GUIDES) } },
    required: ["name"],
    additionalProperties: false,
  },
  handler: (args) => {
    const guide = (GUIDES as Record<string, string>)[String(args.name)];
    if (!guide) throw new Error(`No guide called ${args.name}. There are: ${Object.keys(GUIDES).join(", ")}`);
    return Promise.resolve({ guide });
  },
};

export const momoTools: AgentTool[] = [openGuide, ...tools];

export const MOMO_SYSTEM = `${INSTRUCTIONS}

## Where you are

You are talking to them inside the Momo OS app. "Project knowledge" and the session guides are opened with \`open_guide\`. You can't search the web or see other apps here: when a guide asks for a web search, skip that step and say so in a few words. Write plain short text, with no headings or tables.`;

/** Changes when the instructions or tools do. A conversation started on another build is
 *  closed, because Claude's reasoning in it is tied to the exact text it was written under. */
export async function buildId(): Promise<string> {
  const text = MOMO_SYSTEM + JSON.stringify(momoTools.map((t) => [t.name, t.description, t.inputSchema]));
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].slice(0, 6).map((b) => b.toString(16).padStart(2, "0")).join("");
}
