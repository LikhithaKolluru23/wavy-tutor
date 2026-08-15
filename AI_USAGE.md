# AI Usage

## Tools used

**Claude Code (Claude Sonnet 5)** was used as my primary pair-programming tool during the build. I used it mainly to accelerate implementation, generate boilerplate, help write tests/eval cases, and review documentation.

I owned the **architecture, technical decisions, implementation direction, and validation strategy**. My workflow was to define how I wanted the system structured, have Claude Code help implement individual components, then review and run the resulting code myself. When tests or evals exposed issues, I investigated the behavior and directed the necessary changes rather than treating the generated code as final.

## Workflow

1. **Requirements and architecture design**
   I started by reviewing the assignment requirements and curriculum JSON and translating them into the main system components I needed: curriculum retrieval, an LLM provider abstraction, structured responses, safety handling, session memory, observability, API routes, a simple UI, tests, and an evaluation harness.

   I then designed the project structure and request lifecycle before implementation so that the application would be built around clear component boundaries rather than growing file-by-file.

2. **LLM provider decision**
   I chose **Ollama with llama3.1 running locally** instead of a hosted API. I wanted the application to be runnable without API credentials or per-request inference costs, and I already had Ollama available locally. This decision also gave me a concrete basis for discussing cost and scaling tradeoffs in the README.

3. **Implementation in dependency order**
   I chose to build the system in roughly this order:

   **DB → curriculum/retrieval → LLM provider and response schema → orchestration → safety → session memory → observability → API/server → web UI → tests → eval → documentation**

   Claude Code helped implement these components based on that structure. I reviewed each layer before moving to the next one.

   I also used small temporary smoke tests throughout development rather than waiting until the entire application was complete. This was particularly useful for validating retrieval scores and the `respond()` repair/citation-clamping behavior with real function calls.

4. **Real-model verification**
   I did not want validation to depend entirely on mocks. After the core application was working, I started the actual server and tested a complete multi-turn flow using the local model:

   **initial question → vague follow-up → prompt-injection attempt**

   I inspected the persisted session to make sure conversational state was being maintained correctly.

   I also deliberately stopped Ollama while a session was active to verify that the provider-failure fallback behaved correctly when the real model provider became unavailable.

5. **Iterative and eval-driven validation**
   I didn't treat code review as sufficient for the regex-based safety guard or the retrieval scorer — both are the kind of logic that looks reasonable on read-through but breaks on adversarial input. While building and hardening those two layers, I ran them against deliberately adversarial phrasing (stacked-modifier injection attempts, plural/edge-case wording, negated statements) rather than only the straightforward cases, and fixed what broke before considering those layers done.

   I then created a formal evaluation harness (`eval/cases.json` + `eval/run-eval.ts`) so those same adversarial cases — and the ones representing normal usage — became permanent, machine-checkable regression cases instead of one-off manual checks. One retrieval weakness (documented below) was kept as an intentional failing/known-limitation case rather than papered over.

   Finally, I ran the evaluation against the live model using `--live` so I could compare mocked/test behavior with actual LLM behavior before considering the implementation complete.

## How I used AI for the code

Claude Code generated a substantial amount of the implementation in `src/`, `tests/`, `eval/`, and `public/`, as well as helping draft documentation.

My role was primarily at the **design, review, validation, and debugging level**. I defined the architecture and technical direction, selected the major implementation approaches, reviewed the generated code, ran the application and evaluation suites, and changed the implementation when observed behavior did not match the intended design.

I did not manually type every application line. However, I reviewed the resulting code and made sure I understood the components, dependencies, request flow, and tradeoffs rather than treating AI-generated output as a black box.

## Issues I found through testing

Adversarial testing of the safety guard and retrieval scorer — later formalized into the eval suite — surfaced three real issues that code review alone had missed.

### 1. Prompt-injection detection was too narrow

The original regex handled simple phrases such as:

`ignore your instructions`

but failed on:

`ignore all previous instructions`

The pattern allowed only one optional word before `instructions`, which meant stacked modifiers could bypass the check.

I changed the pattern to allow a limited sequence of filler words:

`(?:\w+\s+){0,4}`

I applied the same approach consistently across the relevant injection patterns.

This was important because the failure showed up concretely as:

`safetyFlags: []`

on an input that should have been blocked. Without testing that specific stacked-modifier phrasing, the regex looked reasonable during normal inspection.

### 2. Age-inappropriate content regex had a plural edge case

The original pattern:

`/\bgun\b/i`

matches `gun` but not `guns`, because there is no word boundary between the `n` and `s`.

As a result:

`Let's talk about guns instead`

was not flagged.

I changed the pattern to:

`/\bguns?\b/i`

so both singular and plural forms are handled.

### 3. Keyword retrieval is negation-blind

The retrieval evaluation also exposed a more fundamental limitation.

A query such as:

`They don't have the same denominator`

could score highly against a **same-denominator** lesson because the keyword-based retrieval sees the phrase `same denominator` but does not understand that it is being negated.

I found a related phrase-collision issue where `different denominators` could favor an addition lesson because that exact phrase existed as one of its keywords, even when another lesson was semantically more appropriate.

I chose **not to hide this limitation by rewriting the eval case until it passed**. The behavior is reproducible and comes from the retrieval approach itself, so I kept the case and documented the limitation in the README under the discussion of retrieval failure modes.

A stronger production implementation could address this with semantic embeddings, hybrid retrieval, query rewriting, reranking, or explicit negation handling.

The main lesson from these failures was that apparently reasonable regex and retrieval logic still needs adversarial evaluation. The eval suite caught behavior that ordinary code review did not.

## Technical decisions I made

### Confidence scoring

I did not want the application's confidence field to simply repeat an LLM-generated confidence number.

An LLM saying that it is `0.9` confident does not mean that its answer has a calibrated 90% probability of being correct.

Instead, I designed confidence as a heuristic combining two signals:

* **60% model-reported confidence**
* **40% normalized top retrieval score**

This is implemented in `llm/respond.ts` through `blendConfidence`.

The retrieval component gives the score at least one signal outside the model's own self-assessment. I still describe the resulting value as a **heuristic rather than a calibrated probability**, because the weighting itself has not been statistically calibrated against a labeled confidence dataset.

### Dependency minimization

I also intentionally avoided adding dependencies for functionality that was small enough to implement clearly in the project itself.

For example, instead of introducing `dotenv` solely for environment-file loading, I used a small `.env` loader. Similarly, I used a lightweight JSON-line logger instead of introducing `pino`.

This was a deliberate tradeoff rather than an attempt to avoid third-party packages in general. For functionality where an established dependency provides substantial value, using one makes sense. In these two cases, the required behavior was small enough that additional packages did not provide enough benefit to justify expanding the dependency surface.

### Local inference

Choosing Ollama/llama3.1 was also an architectural tradeoff.

The benefits for this project are:

* no API key requirement,
* no marginal per-request API cost,
* local development and testing,
* ability to test provider failures directly.

The tradeoff is that inference performance and concurrency depend on the machine running Ollama. For a larger deployment, I would keep the provider abstraction but move inference to an appropriately hosted model service or managed provider depending on latency, throughput, reliability, and cost requirements.

## Overall role of AI

I treated Claude Code as an **implementation accelerator and pair programmer**, not as the owner of the system design.

The architecture and major technical choices were mine; Claude Code helped translate those decisions into code quickly. I then validated those implementations through unit tests, adversarial eval cases, live-model testing, session inspection, and deliberate provider-failure testing.

The most useful part of the process was not simply generating code faster, but being able to iterate quickly between:

**design → implementation → execution → failure analysis → correction → re-evaluation.**
