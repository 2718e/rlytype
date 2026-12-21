## 5. How I would redesign the learning model

I'd give each pattern its own progression through four phases.

### Phase 1 — Acquisition

**Objective: establish the correct movement.**

- Remove time pressure.
- Prioritise first-attempt accuracy.
- Provide immediate feedback on errors.
- Revisit troublesome patterns relatively frequently.
- Encourage successful repetitions following mistakes.

For a new keyboard layout or an unfamiliar finger movement, this phase could be quite important.

For an experienced typist who already executes the pattern reliably, it could be very short or skipped entirely.

### Phase 2 — Fluency

**Objective: execute the movement reliably and automatically.**

- Introduce a comfortable speed target.
- Practise the pattern across different words.
- Gradually increase speed while maintaining accuracy.
- Reduce the speed target if accuracy consistently deteriorates.

This would probably constitute most of the training for an existing competent typist.

### Phase 3 — Speed development

**Objective: expand the limits of execution.**

- Introduce short bursts above comfortable speed.
- Allow somewhat more errors during those bursts.
- Return to controlled, accurate execution afterwards.
- Identify which patterns break down under pressure.

This is where I'd deliberately provide opportunities to develop the sequencing skills identified in the motor learning research.

### Phase 4 — Retention and integration

**Objective: establish that the skill persists and transfers.**

- Reintroduce the pattern after a delay.
- Use previously unseen words.
- Mix it into ordinary prose.
- Assess it without highlighting or prompting.
- Return it to active training if performance deteriorates.

Crucially, each pattern could be at a different stage simultaneously.

You might be developing speed on `ing`, establishing accuracy on `ght`, and testing retention of `tion`.

## 6. What the actual adaptive algorithm might look like

I'd separately maintain at least these measurements for every pattern.

| Measurement | Purpose |
| --- | --- |
| First-attempt accuracy | Can you reliably execute it? |
| Correct execution latency | How quickly can you execute it successfully? |
| Error type | What specifically goes wrong? |
| Latency variability | Is performance consistent? |
| Number of observations | How confident are we in the estimate? |
| Last practised | When should it be revisited? |
| Delayed performance | Has the improvement persisted? |

The distinction between first-attempt accuracy and corrected accuracy matters enormously. In the current application, everyone ultimately has to produce the correct text.

I'd then use something approximately like this as a starting policy.

| Observed performance | Training response |
| --- | --- |
| Below 95% accuracy | Reduce pressure and practise correct execution |
| 95–98% accuracy | Consolidate at a comfortable speed |
| Above 98%, below target speed | Gradually increase speed |
| Above 98%, at target speed | Introduce occasional faster challenges |
| Reliable across multiple sessions | Move into maintenance |
| Previously mastered but deteriorating | Reintroduce targeted practice |

**Those thresholds are proposed engineering defaults, not scientifically established optimal values.** They would need testing, sufficient observations and adjustment for pattern length.

I'd also avoid treating ten consecutive correct attempts as proof of mastery. Rare mistakes require substantially more observations to estimate reliably.

### An example

Suppose the user has a target of 80 WPM.

| Pattern | Equivalent speed | Accuracy | Recommended practice |
| --- | ---: | ---: | --- |
| `th` | 95 WPM | 99.5% | Maintenance |
| `er` | 86 WPM | 92% | Accuracy |
| `gh` | 48 WPM | 99% | Speed |
| `qu` | 45 WPM | 87% | Acquisition |
| `ing` | 78 WPM | 99.7% | Speed challenge |

The current algorithm could consider `er` mastered and spend considerable time on `gh`.

I'd be inclined to give `er` considerable attention. It's a movement being performed quickly but unreliably, and the user may already have developed a persistent error pattern.

## 7. A few other findings that should influence the design

### Distributed practice

There's a classic experiment directly relevant to this application.

[Baddeley and Longman (1978)](https://www.tandfonline.com/doi/abs/10.1080/00140137808931764) trained postal workers to type using different session lengths and frequencies. Distributing practice over time improved learning efficiency.

I'd design RlyType around short, regular sessions, with deliberate revisiting of earlier material.

Something like 10–20 minutes daily would be a reasonable product default to experiment with, although that specific duration isn't established by the study.

### Avoid excessive repetition of a single pattern

Repeatedly typing the same sequence can produce very impressive improvements within a session.

Some of that improvement may be temporary familiarity with the immediate task.

I'd use a mixture of:

- Concentrated repetitions when initially acquiring a movement.
- Mixed practice once it becomes reasonably reliable.
- Unpredictable revisiting after a delay.

The existing reinforced mode is closer to what I'd want for established typists than the strictly sequential mode.

### Be careful about what “mindful” means

This is another interesting wrinkle.

[Research on attention and skilled typing](https://pubmed.ncbi.nlm.nih.gov/21915764/) has found that directing skilled typists' attention towards their hands can actually disrupt their performance, increasing errors and slowing them down.

That makes sense given how much expert performance depends on automatic processes.

I'd encourage mindfulness at the level of **practice management**:

- What am I currently trying to improve?
- What mistakes am I repeatedly making?
- Is my current pace appropriate?
- Did that intervention help?
- Can I still do it tomorrow?

During actual execution, particularly for an established typist, I'd generally encourage typing naturally and fluently.

The application should do much of the analytical work on the user's behalf.

### Measure improvement independently of training

This is probably the second most important change I'd make after accuracy-aware mastery.

I'd give the user a regular assessment consisting of unfamiliar, representative text, independent of the adaptive training generator.

Otherwise, the system risks optimising its own exercises without improving the user's actual typing ability.

There's also a measurement problem with adaptive training. As the application becomes better at selecting your weakest patterns, your training statistics might actually deteriorate even while your general typing improves.

A separate benchmark resolves that ambiguity.

##