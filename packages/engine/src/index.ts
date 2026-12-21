import { PatternStat, EngineState, LearningMode, Stage } from "@rlytype/types";
import { WordIndexer, WordGenerator } from "@rlytype/generator";
import { storage } from "@rlytype/storage";
import {
  createInitialStat,
  updatePatternStat,
  calculateMasteryScore,
  calculateStageMastery,
  practicePriority,
  recommendWpm,
  speedRatio,
  targetDifficulty,
} from "@rlytype/core";

const BATCH_SIZE = 10;

type Listener = (state: EngineState) => void;

export class TypingEngine {
  // ------------------------
  // Engine State
  // ------------------------

  private state: EngineState = {
    words: [],
    activeWordIndex: 0,
    activeCharIndex: 0,
    typedSoFar: "",
    errorBuffer: "",
    isError: false,
    stats: {
      wpm: 0,
      accuracy: 100,
      sessionTime: 0,
      currentPattern: "",
      topBottleneck: "",
      stageMastery: { all: 0, unigram: 0, bigram: 0, trigram: 0 },
    },
    meta: {
      targetWpm: 80,
      autoWpm: false,
      recommendedWpm: null,
      learningMode: "reinforced",
      currentStage: "unigram",
      language: "english_10k.json",
    },
    isLoaded: false,
  };

  private listeners: Listener[] = [];

  // ------------------------
  // Core components
  // ------------------------

  private patternStats = new Map<string, PatternStat>();
  private indexer!: WordIndexer;
  private generator!: WordGenerator;

  // ------------------------
  // Timing
  // ------------------------

  private firstAttempts: boolean[] = [];
  private manualWpm = 80;
  private lastKeyTime = 0;
  private batchKeystrokes = 0;
  private batchErrors = 0;
  private batchStartTime = 0;
  private isBatchStarted = false;

  // ------------------------
  // Initialization
  // ------------------------

  // Dependency Injection: Pass the word list (or indexer) here
  async init(words: string[]) {
    this.indexer = new WordIndexer(words);
    this.generator = new WordGenerator(this.indexer);

    await storage.init();
    const loadedStats = await storage.loadAllPatternStats();
    loadedStats.forEach((s) => this.patternStats.set(s.id, s));

    const config = await storage.loadConfig();
    if (config) {
      this.manualWpm = config.targetWpm;
      this.state.meta.autoWpm = config.autoWpm ?? false;
      this.state.meta.learningMode = config.learningMode;
      this.state.meta.currentStage = config.currentStage;
      this.state.meta.language = config.language || "english_10k.json";
    }

    this.resetTypingState();
    this.refreshTarget();
    this.updateStageMastery();
    this.generateMoreWords();
    this.state.isLoaded = true;
    this.notify();
  }

  // ------------------------
  // Public API
  // ------------------------

  setLearningMode(mode: LearningMode) {
    this.state.meta.learningMode = mode;
    this.saveConfig();
    if (this.state.isLoaded) {
      this.resetWords();
    }
  }

  private refreshTarget() {
    const letters = this.indexer
      .getAllPatterns("unigram")
      .flatMap((id) => this.patternStats.get(id) ?? []);
    this.state.meta.recommendedWpm = recommendWpm(letters);
    this.applyTarget();
  }

  private applyTarget() {
    const meta = this.state.meta;
    meta.targetWpm = meta.autoWpm ? (meta.recommendedWpm ?? this.manualWpm) : this.manualWpm;
  }

  getTargetDifficulty() {
    return targetDifficulty(this.state.meta.targetWpm, this.state.meta.recommendedWpm);
  }

  setAutoWpm(enabled: boolean) {
    this.state.meta.autoWpm = enabled;
    this.applyTarget();
    this.saveConfig();
    this.updateStageMastery();
    this.notify();
  }

  setTargetWpm(wpm: number) {
    this.manualWpm = wpm;
    this.applyTarget();
    this.saveConfig();
    if (this.state.isLoaded) {
      this.updateStageMastery(); // Target changed, mastery changes
      this.notify();
    }
  }

  setLanguage(language: string) {
    const languageChanged = this.state.meta.language !== language;
    this.state.meta.language = language;
    this.saveConfig();

    if (this.state.isLoaded && languageChanged) {
      this.resetWords();
      return;
    }

    this.notify();
  }

  setStage(stage: Stage) {
    this.state.meta.currentStage = stage;
    this.saveConfig();
    if (this.state.isLoaded) {
      this.resetWords();
    }
  }

  subscribe(listener: Listener) {
    this.listeners.push(listener);
    listener(this.state);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  getPatternHeatmapData(stage = this.state.meta.currentStage) {
    // Return data for all patterns in current stage, even if not yet practiced
    if (!this.indexer) return [];

    const allPatterns = this.indexer.getAllPatterns(stage);
    const targetLatency = this.getTargetLatency();

    return allPatterns.map((id) => {
      const stat = this.patternStats.get(id) || createInitialStat(id);
      const mastery = calculateMasteryScore(stat, targetLatency);
      return {
        id,
        stat,
        mastery,
        accuracy: stat.ewmaAccuracy,
        speed: stat.latencySamples ? speedRatio(stat, targetLatency) : undefined,
      };
    });
  }

  getPracticeQueue() {
    const patterns = this.getPatternHeatmapData();
    if (this.state.meta.learningMode === "sequential") {
      return patterns.filter((item) => item.id === this.state.stats.currentPattern);
    }
    const now = Date.now();
    const target = this.getTargetLatency();
    return patterns
      .map((item) => ({
        ...item,
        priority: practicePriority(item.id, this.patternStats, target, now),
      }))
      .sort((a, b) => b.priority - a.priority);
  }

  private notify() {
    this.listeners.forEach((l) => l(this.state));
  }

  // ------------------------
  // Word generation
  // ------------------------

  private resetWords() {
    this.state.words = [];
    this.state.activeWordIndex = 0;
    this.resetTypingState();

    // We do NOT reset session stats here, only batch stats
    if (this.state.isLoaded) {
      this.generateMoreWords();
    }
    this.notify();
  }

  private resetTypingState() {
    this.firstAttempts = [];
    this.lastKeyTime = 0;
    this.state.activeCharIndex = 0;
    this.state.typedSoFar = "";
    this.state.errorBuffer = "";
    this.state.isError = false;
  }

  private generateMoreWords() {
    this.batchKeystrokes = 0;
    this.batchErrors = 0;
    this.isBatchStarted = false;
    this.batchStartTime = 0;

    const targetPattern = this.selectTargetPattern();
    this.state.stats.currentPattern = targetPattern;

    const batch = this.generator.generateBatch(targetPattern, BATCH_SIZE);
    this.state.words = batch;
    this.state.activeWordIndex = 0;
  }

  private selectTargetPattern(): string {
    const stage = this.state.meta.currentStage;
    if (!this.indexer) return "th";

    const allPatterns = this.indexer.getAllPatterns(stage);
    const targetLatency = this.getTargetLatency();

    const now = Date.now();
    const weighted = allPatterns.map((pattern) => ({
      pattern,
      weight: practicePriority(pattern, this.patternStats, targetLatency, now),
    }));
    if (!weighted.length) return "th";
    if (this.state.meta.learningMode === "sequential") {
      return weighted.reduce((best, item) => (item.weight > best.weight ? item : best)).pattern;
    }

    // Large trigram dictionaries would otherwise swamp observed weaknesses.
    const observed = weighted.filter((item) => this.patternStats.has(item.pattern));
    const unseen = weighted.filter((item) => !this.patternStats.has(item.pattern));
    const pool = !observed.length || (unseen.length && Math.random() < 0.2) ? unseen : observed;
    if (stage === "all") {
      // Equal average priority gives each length equal total probability.
      const counts = [0, 0, 0, 0];
      for (const item of pool) counts[item.pattern.length]++;
      for (const item of pool) item.weight /= counts[item.pattern.length];
    }
    return weightedRandom(pool) || pool[0].pattern;
  }

  // ------------------------
  // Input handling
  // ------------------------

  handleKey(keys: string) {
    if (!this.state.isLoaded) return;
    console.log(`[Engine] handleKey received: "${keys}" (length: ${keys.length})`);

    if (keys === "Backspace") {
      this.lastKeyTime = 0;
      if (this.state.errorBuffer.length > 0) {
        this.state.errorBuffer = this.state.errorBuffer.slice(0, -1);
      } else if (this.state.activeCharIndex > 0) {
        this.state.activeCharIndex--;
        this.state.typedSoFar = this.state.typedSoFar.slice(0, -1);
      }
      this.state.isError = this.state.errorBuffer.length > 0;
      this.notify();
      return;
    }

    for (const key of keys) {
      // Ignore leading space at the start of a batch (often from previous batch auto-advance)
      if (!this.isBatchStarted && key === " ") continue;

      if (!this.isBatchStarted) {
        this.isBatchStarted = true;
        this.batchStartTime = Date.now();
      }

      const word = this.state.words[this.state.activeWordIndex];
      if (!word) continue; // Should not happen

      const now = Date.now();

      // End of word → expect space
      if (this.state.activeCharIndex === word.length) {
        this.batchKeystrokes++;
        if (this.state.errorBuffer.length === 0 && key === " ") {
          this.advanceWord();
        } else {
          this.batchErrors++;
          this.state.isError = true;
          this.state.errorBuffer += key;
        }
        this.notify();
        continue;
      }

      const expected = word[this.state.activeCharIndex];
      this.batchKeystrokes++;

      const idx = this.state.activeCharIndex;
      const accepted = this.state.errorBuffer.length === 0 && key === expected;
      if (!this.state.errorBuffer && idx === this.firstAttempts.length) {
        this.firstAttempts.push(accepted);
        this.attributeStats(word, idx, now);
      }
      if (accepted) {
        this.state.isError = false;
        this.state.typedSoFar += key;
        this.state.activeCharIndex++;
        this.lastKeyTime = now;

        // Auto-advance if last word of batch is completed
        if (
          this.state.activeCharIndex === word.length &&
          this.state.activeWordIndex === this.state.words.length - 1
        ) {
          this.advanceWord();
        }
      } else {
        this.batchErrors++;
        this.state.isError = true;
        this.state.errorBuffer += key;
      }

      this.notify();
    }
  }

  private finalizeBatchStats() {
    if (!this.isBatchStarted || this.batchKeystrokes === 0) {
      return;
    }

    // Accuracy
    const rawAcc = ((this.batchKeystrokes - this.batchErrors) / this.batchKeystrokes) * 100;
    this.state.stats.accuracy = Math.max(0, Math.round(rawAcc));

    // WPM
    const durationMinutes = (Date.now() - this.batchStartTime) / 60000;
    if (durationMinutes > 0) {
      this.state.stats.wpm = Math.round(this.batchKeystrokes / 5 / durationMinutes);
    }

    this.isBatchStarted = false;
    this.batchStartTime = 0;
  }

  private advanceWord() {
    this.state.activeWordIndex++;
    this.resetTypingState();

    if (this.state.activeWordIndex >= this.state.words.length) {
      this.finalizeBatchStats();
      this.refreshTarget();
      this.generateMoreWords();
      this.updateStageMastery();
    }
  }

  // ------------------------
  // Stats attribution
  // ------------------------

  private attributeStats(word: string, idx: number, now: number) {
    const latency = this.lastKeyTime ? now - this.lastKeyTime : undefined;
    const updates: PatternStat[] = [];
    for (let start = idx; start >= Math.max(0, idx - 2); start--) {
      const id = word.slice(start, idx + 1).toLowerCase();
      const correct = this.firstAttempts.slice(start).every(Boolean);
      const stat = this.patternStats.get(id) ?? createInitialStat(id);
      const updated = updatePatternStat(stat, correct, latency, now);
      this.patternStats.set(id, updated);
      updates.push(updated);
    }
    storage.savePatternStats(updates);
  }

  private saveConfig() {
    storage.saveConfig({
      targetWpm: this.manualWpm,
      autoWpm: this.state.meta.autoWpm,
      learningMode: this.state.meta.learningMode,
      currentStage: this.state.meta.currentStage,
      language: this.state.meta.language,
    });
  }

  private updateStageMastery() {
    if (!this.indexer) return;

    const targetLatency = this.getTargetLatency();
    const stages: Stage[] = ["all", "unigram", "bigram", "trigram"];

    for (const stage of stages) {
      const patterns = this.indexer.getAllPatterns(stage);
      const stats = patterns.map((p) => this.patternStats.get(p) || createInitialStat(p));
      this.state.stats.stageMastery[stage] = calculateStageMastery(stats, targetLatency);
    }
  }

  private getTargetLatency() {
    // 5 chars per word standard. WPM = (Chars / 5) / Min
    // CPC (Chars per minute) = WPM * 5
    // MS per Char = 60000 / (WPM * 5)
    return 60000 / (this.state.meta.targetWpm * 5);
  }
}

// ------------------------
// Weighted random helper
// ------------------------

function weightedRandom(items: { pattern: string; weight: number }[]): string | null {
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (total <= 0) return null;

  let r = Math.random() * total;
  for (const item of items) {
    r -= item.weight;
    if (r <= 0) return item.pattern;
  }
  return items[items.length - 1].pattern;
}
