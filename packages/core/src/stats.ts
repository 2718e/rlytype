import { PatternStat } from "@rlytype/types";

const DAY = 86_400_000;

export function createInitialStat(id: string): PatternStat {
  return { id, attempts: 0, ewmaLatency: 300 };
}

export function updatePatternStat(
  stat: PatternStat,
  correct: boolean,
  latency: number | undefined,
  now: number
): PatternStat {
  const accuracy = stat.ewmaAccuracy ?? 1;
  const timed = stat.latencySamples ?? stat.attempts;
  const next = {
    ...stat,
    attempts: stat.attempts + 1,
    accuracySamples: (stat.accuracySamples ?? 0) + 1,
    ewmaAccuracy: accuracy + 0.1 * (Number(correct) - accuracy),
    lastPracticedAt: now,
    latencySamples: timed,
  };
  if (correct && latency !== undefined && latency > 0 && latency < 2000) {
    next.ewmaLatency = timed ? stat.ewmaLatency + 0.15 * (latency - stat.ewmaLatency) : latency;
    next.latencySamples++;
  }
  return next;
}

export function speedRatio(stat: PatternStat, targetLatency: number) {
  // Word-initial letters can have accuracy evidence without any timed transitions.
  return (stat.latencySamples ?? stat.attempts) && stat.ewmaLatency > 0
    ? Math.min(1, targetLatency / stat.ewmaLatency)
    : 1;
}

export function calculateMasteryScore(stat: PatternStat, targetLatency: number): number {
  const evidence = Math.min(1, (stat.accuracySamples ?? 0) / 10);
  return Math.floor(
    100 * Math.min(evidence, stat.ewmaAccuracy ?? 1, speedRatio(stat, targetLatency))
  );
}

export function isPatternMastered(stat: PatternStat, targetLatency: number): boolean {
  return calculateMasteryScore(stat, targetLatency) >= 98;
}

export function calculateStageMastery(stats: PatternStat[], targetLatency: number): number {
  if (stats.length === 0) return 0;
  const masteredCount = stats.filter((s) => isPatternMastered(s, targetLatency)).length;
  return Math.round((masteredCount / stats.length) * 100);
}

export function practicePriority(
  id: string,
  stats: ReadonlyMap<string, PatternStat>,
  targetLatency: number,
  now: number
): number {
  const stat = stats.get(id) ?? createInitialStat(id);
  const error = 1 - (stat.ewmaAccuracy ?? 1);
  const age = stat.lastPracticedAt === undefined ? 0 : Math.max(0, now - stat.lastPracticedAt);
  const review = 25 * Math.min(1, age / (7 * DAY));
  const speed = 40 * (1 - speedRatio(stat, targetLatency));
  const acquisition = 20 * Math.max(0, 1 - (stat.accuracySamples ?? 0) / 10);
  const accuracy = 80 * Math.min(1, error / 0.15);
  const ready =
    id.length === 1 ||
    [id.slice(1), id.slice(0, -1)].every((part) => {
      const shorter = stats.get(part);
      return shorter && isPatternMastered(shorter, targetLatency);
    });
  return (
    (5 + acquisition + accuracy + ((stat.ewmaAccuracy ?? 1) < 0.98 ? 0 : speed) + review) *
    (ready ? 1 : 0.5)
  );
}

// Use letters across all stages so switching exercises doesn't move the goalposts.
export function recommendWpm(letters: PatternStat[]): number | null {
  const speeds = letters
    .filter(
      (s) => (s.accuracySamples ?? 0) >= 10 && (s.latencySamples ?? 0) >= 5 && s.ewmaLatency > 0
    )
    .map((s) => {
      const deficit = Math.max(0, 0.98 - (s.ewmaAccuracy ?? 0));
      return (12000 / s.ewmaLatency) * Math.max(0.6, 1 - 3 * deficit);
    })
    .sort((a, b) => a - b);
  if (speeds.length < 8) return null;
  const sustainable = speeds[Math.floor(0.3 * speeds.length)];
  return Math.min(200, Math.max(10, Math.round(sustainable / 5) * 5));
}

export function targetDifficulty(target: number, suggested: number | null) {
  if (suggested === null) return "learning";
  const tolerance = Math.max(5, suggested * 0.1);
  if (target > suggested + tolerance) return "hard";
  if (target < suggested - tolerance) return "easy";
  return "balanced";
}
