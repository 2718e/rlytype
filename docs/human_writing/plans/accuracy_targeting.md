## Idea

Is trying to target speed first the right model for purposeful practice.

Based on agent assisted research 4 phases

Acquisition, Fluency, Speed, Integration.

As this relates to purposes of building, maybe:

- introduce the "first-attempt accuracy" as a signal for all types (unigram, bigram, trigram)

- some signal for *when* a particular thing was practiced (so we can test retention or automatically tune when to repeat.)

Might need a schema for how to store this?

Then theres the question of how to change the exercise

Currently assuming the "Target WPM" is what determines what needs to be practiced.

One idea would be to dynamically change the target WPM based on first attempt accuracy but really not sure if "Target WPM" even makes sense as a concept? 

Do we currently have inferred speed per n-gram? how does that work? Thinking that we might want to say 

I guess the end use of these signals is determining where to focus practice effort, what exercises to generate, and then we want to base that decision on both accuracy and speed and timing of when the relevant things practiced last (for consolidation).

Also wondering if we need to separate out unigram, bigram, trigram practice or just do something like - we deprioritise trigrams without the bigrams mastered and bigrams without the unigrams mastered.

Well, as I feel the end goal of a purposeful practice tool is that users can just practice (maybe at the same time as listening to podcasts or watching TV especially since the idea is to be able to use things without full attention) - without the need to actively think about the metacognitive side. So probably won't worry about a UI to tune parameters of how things work.