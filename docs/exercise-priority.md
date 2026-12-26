# How RlyType chooses exercises

Each ten-word batch targets up to three distinct patterns in the selected stage by default. Choose one to five in the sidebar. The generator takes turns across targets and uses each matching word once before repeating any. A small dictionary or a rare pattern can still require repeats. The dimmed batch is already selected, so results from the active batch first affect the batch after it.

Every word trains all three stages. For example, typing `the` with a mistake on `h` counts as a miss for `h`, `th`, `he` and `the`. Corrections, extra keys while an error is pending and retyping after backspace never count as new attempts at that position. The batch accuracy display still counts keystrokes separately.

## Stored data

IndexedDB stores one record per pattern in `rlytype_db.patterns`. SQLite snapshots retain the same records.

| Field | Meaning |
| --- | --- |
| `id` | Lowercase character, pair or triple within a word |
| `attempts` | Total observations, including legacy attempts |
| `accuracySamples` | Occurrences with first-attempt evidence |
| `ewmaAccuracy` | Smoothed first-attempt success, starting at 1. Each new result contributes 10% |
| `latencySamples` | Number of usable timings, including legacy timings |
| `ewmaLatency` | Milliseconds between the final two keystrokes, or from the preceding letter for a unigram. First timing sets the average, later timings contribute 15% |
| `lastPracticedAt` | Unix milliseconds of the latest observation, including incidental practice and misses |

Only clean occurrences with a positive interval under two seconds contribute timing. Word-initial letters get accuracy only. Older records keep their timing and attempt count. Missing accuracy and review history start with zero samples and no review bonus.

## Priority

Add the following points, then halve the result for a pair or triple unless both its one-character-shorter prefix and suffix are mastered.

- **Baseline** adds 5 points.
- **New patterns** get 20 extra points, falling by 2 per accuracy sample to zero.
- **Errors** add up to 80 points, rising linearly to a 15% smoothed error rate.
- **Speed** adds up to 40 points only at 98% accuracy or higher. The bonus is 40 times the shortfall in speed relative to target WPM. Target interval is `12000 / WPM` milliseconds. Missing timing adds nothing.
- **Review** adds up to 25 points, rising linearly over seven days since last practice.

Sequential mode picks the highest-scoring patterns. Reinforced mode draws without replacement, choosing the unseen pool with 20% probability per draw when both pools have candidates. Within a pool, selection is proportional to priority. All applies an additional adjustment for pattern length.

Mastery requires ten accuracy samples, at least 98% smoothed accuracy and at least 98% of target speed when timing exists. Age affects practice priority only. These weights and thresholds are initial heuristics.

## Automatic target WPM

The stage selector determines the exercise pool and mastery queue. The drawer shows all three stages. Grey means no accuracy data. Red means below 98% accuracy, yellow means accurate but below 98% speed or awaiting timing, and green means both thresholds are met. The mastery percentage also requires ten observations.

Config stores the manual `targetWpm` and optional `autoWpm` flag (off by default). Auto recalculates on load and after each batch using letters in the current dictionary with at least ten accuracy samples and five timings. Until eight letters qualify, it uses the manual setting and shows a grey dot.

For each eligible letter, estimate WPM as `12000 / ewmaLatency`. Reduce that estimate by 3% per percentage point of accuracy below 98%, capped at a 40% reduction. Take the 30th percentile of these estimates, rounded to 5 WPM and bounded to 10–200. This aims for a pace roughly 70% of familiar letters can sustain. It is a practice target, not a prediction of prose WPM.

In manual mode the slider dot is yellow within 10% of the recommendation (at least ±5 WPM), green below that range and red above it. Switching Auto off restores the saved manual target.

## All stages

Unigram, Bigram and Trigram restrict the targets to one length. **All** can mix lengths in a single batch. Sequential picks the highest raw priorities across all lengths. Reinforced first chooses familiar or unseen as usual, then divides each pattern's points by the number of candidates of its length in that pool. With equal average points, letters, pairs and triples each get a third of the draws, regardless of dictionary size.

The queue shows raw priority order in Reinforced and the active targets in Sequential. The percentages on its bars measure mastery. All's overall mastery counts each eligible pattern once, so larger groups contribute more to that percentage.
