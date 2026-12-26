import { WordIndexer } from "./indexer";

export class WordGenerator {
  constructor(private indexer: WordIndexer) {}

  generateBatch(patterns: string[], batchSize = 10): string[] {
    const pools = patterns.map((p) => this.indexer.getWordsForPattern(p));
    const batch: string[] = [];
    const used = new Set<string>();

    // Take turns across targets, borrowing another pool's turn if one runs out.
    while (batch.length < batchSize) {
      const before = batch.length;
      for (const pool of pools) {
        const start = Math.floor(Math.random() * pool.length);
        for (let i = 0; i < pool.length; i++) {
          const word = pool[(start + i) % pool.length];
          if (used.has(word)) continue;
          batch.push(word);
          used.add(word);
          break;
        }
        if (batch.length === batchSize) break;
      }
      if (batch.length === before) {
        if (!used.size) break;
        used.clear();
      }
    }
    return batch;
  }
}
