export interface MapTopic {
  id: string;
  name: string;
  area: string;
  summary: string;
  subtopics: string[];
  requires: string[];
  target: number;
  stage: number;
  area_sort: number;
}
export const LIMITS: { minTopics: number; maxTopics: number; maxAreas: number };
export function cleanSkillMap(topics: unknown): MapTopic[];
