import { recommendWpm, targetDifficulty } from "@rlytype/core";
import { progressBand } from "../ui/src/HeatmapRenderer";
import { expect, it, vi, afterEach } from "vitest";
import { TypingEngine } from "./src";
import { storage } from "@rlytype/storage";
import { practicePriority, updatePatternStat, isPatternMastered } from "@rlytype/core";
import type { PatternStat } from "@rlytype/types";

afterEach(() => {
  vi.restoreAllMocks();
});
const now = 1_000_000_000;
const clean = {
  id: "a",
  attempts: 20,
  ewmaLatency: 120,
  accuracySamples: 20,
  ewmaAccuracy: 1,
  lastPracticedAt: now,
};

it("preserves legacy timing without assuming past accuracy", () => {
  const old = { id: "z", attempts: 50, ewmaLatency: 100 };
  const next = updatePatternStat(old, false, 500, now);
  expect(next).toMatchObject({
    accuracySamples: 1,
    latencySamples: 50,
    ewmaLatency: 100,
    ewmaAccuracy: 0.9,
  });
  expect(isPatternMastered(next, 150)).toBe(false);
  expect(updatePatternStat(next, true, 2000, now).ewmaLatency).toBe(100);
});

it("prioritises errors, slow transitions, review and mastered prerequisites", () => {
  const stats = new Map<string, PatternStat>([["a", clean]]);
  const priority = (id = "a") => practicePriority(id, stats, 150, now);
  const baseline = priority();
  const unready = priority("ab");
  stats.set("b", { ...clean, id: "b" });
  expect(priority("ab")).toBeGreaterThan(unready);
  stats.set("a", { ...clean, lastPracticedAt: 0 });
  expect(priority()).toBeGreaterThan(baseline);
  stats.set("a", { ...clean, ewmaLatency: 300 });
  const slow = priority();
  expect(slow).toBeGreaterThan(baseline);
  stats.set("a", { ...clean, ewmaAccuracy: 0.9 });
  expect(priority()).toBeGreaterThan(slow);
  expect(isPatternMastered(stats.get("a")!, 150)).toBe(false);
});

it("records each position once, including initial letters, errors and retyping", async () => {
  const saved = vi.spyOn(storage, "savePatternStats").mockResolvedValue();
  const engine = new TypingEngine();
  await engine.init(["the"]);
  let time = now;
  vi.spyOn(Date, "now").mockImplementation(() => (time += 100));
  for (const key of ["x", "y", "Backspace", "Backspace", "t", "h", "Backspace", "h", "e"])
    engine.handleKey(key);
  const rows = saved.mock.calls.flatMap(([batch]) => batch);
  expect(rows).toHaveLength(6);
  for (const row of rows) {
    expect(row.ewmaAccuracy).toBe(row.id.includes("t") ? 0.9 : 1);
    expect(row.latencySamples).toBe(row.id.includes("t") ? 0 : 1);
  }
});

it("uses the combined priority to generate sequential batches", async () => {
  vi.spyOn(storage, "loadAllPatternStats").mockResolvedValue([
    clean,
    { ...clean, id: "b", ewmaAccuracy: 0.8 },
  ]);
  const engine = new TypingEngine();
  await engine.init(["aaa", "bbb"]);
  engine.setPatternsPerBatch(1);
  engine.setLearningMode("sequential");
  engine.subscribe((state) => expect(state.words).toEqual(Array(10).fill("bbb")));
});

it("reserves reinforced batches for unseen patterns without drowning out known ones", async () => {
  vi.spyOn(storage, "loadAllPatternStats").mockResolvedValue([clean]);
  const random = vi.spyOn(Math, "random").mockReturnValue(0.1);
  const engine = new TypingEngine();
  await engine.init(["aaa", "bbb"]);
  let target = "";
  engine.subscribe((state) => {
    target = state.stats.currentPatterns[0];
  });
  expect(target).toBe("b");
  random.mockReturnValue(0.9);
  engine.setLearningMode("reinforced");
  expect(target).toBe("a");
});

const letters = Array.from("abcdefgh", (id) => ({ ...clean, id, latencySamples: 15 }));
it("calibrates from familiar letters and reduces pace for errors", () => {
  expect(recommendWpm(letters.slice(1))).toBeNull();
  expect(recommendWpm(letters)).toBe(100);
  expect(recommendWpm(letters.map((s) => ({ ...s, ewmaAccuracy: 0.88 })))).toBe(70);
  expect([80, 90, 110, 120].map((n) => targetDifficulty(n, 100))).toEqual([
    "easy",
    "balanced",
    "balanced",
    "hard",
  ]);
});

it("loads auto mode and retains the manual setting across stage changes", async () => {
  vi.spyOn(storage, "loadAllPatternStats").mockResolvedValue(letters);
  vi.spyOn(storage, "loadConfig").mockResolvedValue({
    targetWpm: 65,
    autoWpm: true,
    currentStage: "unigram",
    learningMode: "reinforced",
    language: "english",
  });
  const engine = new TypingEngine();
  await engine.init(["abcdefgh", "abcdefgha", "abcdefghb"]);
  let target = 0;
  engine.subscribe((s) => {
    target = s.meta.targetWpm;
  });
  expect(target).toBe(100);
  engine.setStage("bigram");
  expect(target).toBe(100);
  engine.setAutoWpm(false);
  expect(target).toBe(65);
});

it("requires both accuracy and measured speed for green", () => {
  expect(progressBand({ id: "ab", accuracy: 0.97, speed: 1 })).toBe(0);
  expect(progressBand({ id: "ab", accuracy: 1 })).toBe(1);
  expect(progressBand({ id: "ab", accuracy: 0.98, speed: 0.97 })).toBe(1);
  expect(progressBand({ id: "ab", accuracy: 0.98, speed: 0.98 })).toBe(2);
});

it.each(["a", "ab", "abc"])("All selects the highest priority across lengths: %s", async (id) => {
  vi.spyOn(storage, "loadAllPatternStats").mockResolvedValue([{ ...clean, id, ewmaAccuracy: 0.6 }]);
  const save = vi.spyOn(storage, "saveConfig").mockResolvedValue();
  const engine = new TypingEngine();
  await engine.init(["abc", "abcd", "abce"]);
  engine.setPatternsPerBatch(1);
  engine.setLearningMode("sequential");
  engine.setStage("all");
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ currentStage: "all" }));
  expect(engine.getPracticeQueue().map((p) => p.id)).toEqual([id]);
  engine.subscribe((s) => expect(s.words.every((word) => word.includes(id))).toBe(true));
});

it("balances reinforced All by length even with many more letters than triples", async () => {
  const engine = new TypingEngine();
  await engine.init(["abcde", "abcfgh", "abcijk"]);
  // All unseen: letters have twice the points of pairs and triples lacking prerequisites.
  // The index interleaves lengths. Sweep uniform draws and count the selected lengths.
  const random = vi.spyOn(Math, "random");
  const counts = [0, 0, 0, 0];
  let length = 0;
  engine.subscribe((s) => {
    length = s.stats.currentPatterns[0].length;
  });
  for (let i = 0; i < 400; i++) {
    random.mockReturnValue((i + 0.5) / 400);
    engine.setStage("all");
    counts[length]++;
  }
  expect(counts.slice(1)).toEqual([200, 100, 100]);
});

it("rotates distinct targets and exhausts overlapping word pools before repeating", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  const engine = new TypingEngine();
  await engine.init(["ab", "aa", "bb", "ba", "ab"]);
  engine.setLearningMode("sequential");
  engine.subscribe(({ words, stats, meta }) => {
    expect(meta.patternsPerBatch).toBe(3);
    expect(stats.currentPatterns).toEqual(["a", "b"]);
    expect(words).toHaveLength(10);
    expect(new Set(words.slice(0, 4)).size).toBe(4);
    expect(words.slice(0, 2)).toEqual(["ab", "bb"]);
  });
});

it("loads the pattern count and replaces both batches when it changes", async () => {
  vi.spyOn(storage, "loadConfig").mockResolvedValue({
    patternsPerBatch: 2,
    targetWpm: 80,
    currentStage: "unigram",
    learningMode: "reinforced",
    language: "english",
  });
  const save = vi.spyOn(storage, "saveConfig").mockResolvedValue();
  const engine = new TypingEngine();
  await engine.init(["a", "b", "c", "d", "e"]);
  let count = 2;
  engine.subscribe(({ stats, nextBatch }) => {
    expect(new Set(stats.currentPatterns).size).toBe(count);
    expect(new Set(nextBatch?.patterns).size).toBe(count);
  });
  count = 5;
  engine.setPatternsPerBatch(count);
  expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ patternsPerBatch: 5 }));
});

it("promotes the exact preview and accepts more input before the refill", async () => {
  vi.useFakeTimers();
  try {
    const engine = new TypingEngine();
    await engine.init(Array.from("abcdefghijk"));
    let state!: import("@rlytype/types").EngineState;
    engine.subscribe((s) => {
      state = s;
    });
    const preview = state.nextBatch!;
    engine.handleKey(state.words.join(" ") + " " + preview.words[0]);
    expect(state.words).toBe(preview.words);
    expect(state.stats.currentPatterns).toBe(preview.patterns);
    expect(state.typedSoFar).toBe(preview.words[0]);
    expect(state.nextBatch).toBeNull();
    vi.runAllTimers();
    expect(state.nextBatch?.words).toHaveLength(10);
    expect(state.typedSoFar).toBe(preview.words[0]);
  } finally {
    vi.useRealTimers();
  }
});
