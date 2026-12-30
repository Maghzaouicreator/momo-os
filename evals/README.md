# Does Claude behave?

Fifteen short conversations with a made-up person, run against the real server and scored. They exist because most of this product is a prompt and a set of tools, and neither fails loudly.

```bash
supabase start && npm run setup:local
npm run evals
```

It uses the `claude` command line with your own plan. Results land in [`results/latest.json`](results/latest.json), with every tool call and reply.

## How it works

1. The database goes back to the same starting point before each conversation.
2. Claude gets what a real person's Claude project has: the instructions, the session guides and the connector.
3. One message goes in ("dentist moved to thursday 10am").
4. **Counted checks** look at what happened: which tools, in what order, how many words in the reply.
5. **Judged checks** go to a second, smaller model, with the message, every tool call, what each returned and the reply. "If the evidence doesn't show it, the answer is false."

A check that can be counted is never judged. If the judge doesn't answer, that's an error, not a pass.

## What it found

| | First run | After |
|---|---|---|
| Checks passed | 80 of 97 | **95 of 98** |
| Conversations with every check passed | 4 of 15 | **12 of 15** |
| Typical (median) reply | 156 words | **53 words** |
| Longest reply | 369 words | **129 words** |

Claude Opus 5.5, judged by Claude Sonnet 5.6, one run each, December 29, 2026. Every call and reply: [first run](results/first-run.json), [after](results/latest.json).

The two runs aren't a perfect comparison. Between them I also gave the sample person a fuller life, let the judge see what tools returned, counted length instead of judging it, and dropped the check that Claude must call `get_receipt`, because the app shows the receipt now. The reply lengths are measured the same way in both.

**What changed in the prompt**
- Lengths in numbers, per kind of message, with an example. "Keep it short" had done nothing.
- Sorting old notes happens quietly. Before, every reply reported on it.
- One question per reply, and which one wins when there are several.
- "Take their word for it" when someone says they've fallen behind. Claude had answered "I feel bad about it" with a list of the runs they did log.

**What still fails**
- "Who should I reach out to?" leaves out people who are due: Mom's birthday, and a thread with Jonah.
- A drafted LinkedIn note doesn't say that sending it is up to them.
- One reply was 46 words, limit 45.

## Limits

One run per scenario by default, one sample person, English only. A change of one or two checks between runs is noise; use `--runs 3` before believing it. The scenarios test the connector path (the connector). In-app chat shares its instructions and tools but isn't scored here.
