export type Stage = "all" | "unigram" | "bigram" | "trigram";
export type LearningMode = "reinforced" | "sequential";

export const BATCH_SIZE = 10;

export interface PatternStat {
  id: string;
  attempts: number;
  ewmaLatency: number;
  accuracySamples?: number;
  ewmaAccuracy?: number;
  latencySamples?: number;
  lastPracticedAt?: number;
}

export interface PracticeBatch {
  words: string[];
  patterns: string[];
}

export interface EngineState {
  nextBatch: PracticeBatch | null;
  words: string[];
  activeWordIndex: number;
  activeCharIndex: number;
  typedSoFar: string;
  errorBuffer: string;
  isError: boolean;
  stats: {
    wpm: number;
    accuracy: number;
    sessionTime: number;
    topBottleneck: string;
    currentPatterns: string[];
    stageMastery: Record<Stage, number>; // 0-100 percentage
  };
  meta: {
    targetWpm: number;
    patternsPerBatch: number;
    autoWpm: boolean;
    recommendedWpm: number | null;
    learningMode: LearningMode;
    currentStage: Stage;
    language: string;
  };
  isLoaded: boolean;
}

export interface UserConfig {
  targetWpm: number;
  patternsPerBatch?: number;
  autoWpm?: boolean;
  learningMode: LearningMode;
  currentStage: Stage;
  language: string;
}
