// Ready-made skill maps, for people who set up Momo OS before connecting Claude.
// They pass through the same checks as a map Claude draws.

import { cleanSkillMap, type MapTopic } from "../../../supabase/functions/_shared/skill_map.mjs";

type Line = [name: string, area: string, summary: string, subtopics: string, requires: string, target: number];

const map = (id: string, label: string, goal: string, lines: Line[]) => ({
  id, label, goal,
  topics: cleanSkillMap(lines.map(([name, area, summary, subtopics, requires, target]) => ({
    name, area, summary, subtopics: subtopics.split(", "), requires: requires ? requires.split(", ") : [], target,
  }))),
});

export interface Starter { id: string; label: string; goal: string; topics: MapTopic[] }

export const STARTERS: Starter[] = [
  map("data", "Data analysis", "Learn data analysis", [
    ["Spreadsheets", "Foundations", "Clean and summarise a messy export.", "Pivot tables, Lookups", "", 3],
    ["Statistics", "Foundations", "Tell a real change from noise.", "Distributions, Confidence intervals, A/B tests", "", 3],
    ["SQL", "Working with data", "Answer your own questions from a database.", "Joins, Grouping, Window functions", "Spreadsheets", 4],
    ["Python for analysis", "Working with data", "Repeat an analysis with one command.", "pandas, Notebooks", "SQL", 3],
    ["Charts", "Telling the story", "Pick the chart that makes the point.", "Chart choice, Dashboards", "Spreadsheets", 4],
    ["Metrics", "Telling the story", "Choose the number that matters.", "Activation, Retention", "Statistics", 3],
    ["Presenting findings", "Telling the story", "Turn an analysis into a decision.", "Recommendations, Caveats", "Charts, Metrics", 4],
  ]),
  map("language", "A language", "Hold a conversation in a new language", [
    ["Sounds", "Foundations", "Hear and make every sound.", "Pronunciation, Rhythm", "", 3],
    ["First 500 words", "Foundations", "Follow the outline of everyday talk.", "Spaced repetition, Phrases", "", 4],
    ["Present and past", "Grammar", "Say what you do and what you did.", "Common verbs, Word order", "First 500 words", 3],
    ["Listening", "In real life", "Keep up at normal speed.", "Podcasts, Shows without subtitles", "Sounds, First 500 words", 4],
    ["Small talk", "In real life", "Hold five minutes without switching back.", "Questions, Repair phrases", "Present and past", 4],
    ["Reading", "In real life", "Finish a short story.", "Graded readers, News", "Present and past", 3],
    ["Telling a story", "In real life", "Make someone laugh in the language.", "Connectors, Opinions", "Small talk, Listening", 3],
  ]),
  map("instrument", "An instrument", "Play music with other people", [
    ["Posture and sound", "Foundations", "One clean note, every time.", "Hands, Breathing or bowing", "", 4],
    ["Rhythm", "Foundations", "Stay in time without help.", "Counting, Metronome", "", 4],
    ["Scales", "Technique", "Move around without looking.", "Major, Minor", "Posture and sound", 3],
    ["Reading music", "Technique", "Learn a new piece on your own.", "Notes, Chord charts", "Rhythm", 3],
    ["First three pieces", "Playing", "Three pieces start to finish.", "Slow practice, Memorising", "Scales, Rhythm", 4],
    ["Playing by ear", "Playing", "Find the tune you're humming.", "Intervals, Chord changes", "Scales", 3],
    ["Playing with others", "Playing", "Keep going when someone else doesn't.", "Listening, Following", "First three pieces", 4],
  ]),
];
