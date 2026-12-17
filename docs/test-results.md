# Efficiency test results

What each cycle of the [test plan](test-plan.md) measured. The plan says what each test does, how to measure it, and when to add or change a column here.

## Cycles

| | Cycle 1 | Cycle 2 | Cycle 3 | Cycle 4 | Cycle 5 | Cycle 6 |
|---|---|---|---|---|---|---|
| Date | 2026-12-14 | 2026-12-14 | 2026-12-14 | 2026-12-14 | 2026-12-15 | 2026-12-16 |
| Deployed | 0.6.0 (8ef3f64) | 0.7.0 (511b7f2) | 0.8.0 (95318c5) | 0.8.0 (95318c5), inferred from cycle 3; live deployment unverified | Unverified | Not deployed: the local root, on 1310010 with the changes to the instructions and phase messages that were then committed |
| Model | Claude Opus 5.5 | Claude Opus 5.5 | Claude Opus 5.5 | GPT-6.2 | GPT-6.2 | Claude Opus 5.5 |
| Client | Claude Code, in the desktop app | Claude Code, in the desktop app | Claude Code, in the desktop app. It did not show the instructions of the server | ChatGPT Plus; server instructions visible | ChatGPT Plus; server instructions visible | Subagents of Claude Code, through `test/cycle.ts`; they read the instructions with `tools` |
| Test data | Extended: the 8 nodes that were there, and 3 more for the tests of `extend` and `move` | Extended: the tree was empty, so the reference tree was added again with the same prose and markdown | Used as is: it was the reference tree | Used as is; temporary nodes for behaviour tests removed | Used as is; all 11 documents and index matched reference; temporary behaviour-test nodes removed | Not used: the phase cycles start with empty trees |
| Nodes | 8 at the start, 11 at the end, all with a UUID | 0 at the start, 11 at the end, all with a short id | 11 at the start and at the end, all with a short id | 11 at start and end, all short ids | 11 at start and end, all short ids | S1: 0, 23 after the build and 26 after the review. S2: 0, 20 and 30 |

### Changes between cycles

After cycle 3, on 2026-12-14 with 0.8.0, the lists of children written by hand were removed from Photosynthesis, The light-dependent reactions, The Calvin cycle and Photorespiration, because `navigate` adds that list itself. Nothing else in the documents changed.

| Id | Metric | Before | After |
|---|---|---|---|
| C3 | `navigate` to Photosynthesis | 666 | 564 |
| C12 | Repeated by `navigate` to Photosynthesis | 222 (33% of C3) | 222 (39% of C3) |
| C13 | Lists of children written by hand † | 245, in 4 documents | 0 |

- C3 cannot be compared with cycles 1 to 3 any more: compare it with 564. Measure C10 again in the next cycle, because the documents are shorter.

## Cost in tokens

Lower is better.

| Id | Metric | Cycle 1 | Cycle 2 | Cycle 3 | Cycle 4 | Cycle 5 | Cycle 6 |
|---|---|---|---|---|---|---|---|
| C1 | All tool definitions † | 1,259 | 1,532 | 1,650 | Not run | Not run | Not run |
| C1 | `index` and `navigate` alone † | Not run | Not run | Not run | Not run | Not run | Not run |
| C2 | `index`, 11 nodes † | 890 | 618 | 618 | Not run | Not run | Not run |
| C2 | `index`, per node | 81 | 56 | 56 | Not run | Not run | Not run |
| C3 | `navigate` to Photosynthesis | 806 | 666 | 666 | Not run | Not run | Not run |
| C4 | `navigate` to Limiting factors | Not run alone | 290 | 290 | Not run | Not run | Not run |
| C5 | Overhead of `navigate` | 30% (see note 1) | 0% (290 against 289) | 0% (290 against 289) | Not run | Not run | Not run |
| C6 | Response of `extend` | 190 (average of 2 in one request) | 8 | 8 | Not run | Not run | Not run |
| C7 | Output for a three-line edit | 598 (see note 2) | 263 (note 4) | 260 (note 5) | Not run | Not run | Not run |
| C7 | Response to the edit | 219 | 8 | 8 | Not run | Not run | Not run |
| C8 | Response of `move` | 191 | 8 | 8 | Not run | Not run | Not run |
| C9 | One id † | 27 (UUID), with its line break | 6 (short id), with its line break | 6 (short id), with its line break | Not run | Not run | Not run |
| C10 | Markdown of the 8 original documents † | 2,800 | Not run: the same documents | Not run: the same documents | Not run | Not run | Not run |
| C10 | Per document | 350 | 350, from cycle 1 | 350, from cycle 1 | Not run | Not run | Not run |
| C11 | Instructions of the server † | Not run | Not run | 247 | Not run | Not run | Not run |
| C12 | Repeated by `navigate` to Photosynthesis | Not run | Not run | Not run | Not run | Not run | Not run |
| C13 | Lists of children written by hand † | Not run | Not run | Not run | Not run | Not run | Not run |
| C14 | `index`, 50 nodes with the longest prose † | Not run | Not run | Not run | Not run | Not run | Not run |

The calibration that is subtracted from the rows marked † was 6 tokens in cycle 1.

1. Measured on Photorespiration before C7 made it longer: 501 tokens with `navigate`, 351 as markdown. That document cannot be compared any more, so use Limiting factors from now on.
2. Done with `write`, because there was no `edit` yet. The whole request, with 46 tokens of thinking and a sentence of text. The call itself is about 500 (estimate).
3. The client first had the tool definitions of 0.6.0, without `edit`, `delete`, and the new parameters of `index` and `write`, also in a session that started after the deployment. C1 was therefore measured with the definitions from the code of 0.7.0, and C7, B2 and B10–B13 were run in a later session that had the new definitions.
4. The whole request, with a short sentence of text. Three lines were added to Photorespiration, and removed again afterwards. They are not the same lines as in cycle 1.
5. As in note 4, but with other lines.
6. Tried on two temporary nodes, because the client blocked a `delete` of the Calvin cycle before it got to the server.

Formats that the server did not have in cycle 1, to compare a change with:

| Format | Cycle 1 |
|---|---|
| `index` of 11 nodes with short ids such as `n1` and no empty lines † | 592 (33% less than C2) |
| Three-line edit with find and replace instead of the whole document | About 130 (estimate) |

## Saving against loading everything

Higher is better. Only the row with 8 documents is based on documents that exist; the others are projections with documents of the same size. The lower value has a second `index`. From cycle 3 a lookup has the instructions too, also when the client leaves them out.

| Documents | Cycle 1 | Cycle 2 | Cycle 3 | Cycle 4 | Cycle 5 | Cycle 6 |
|---|---|---|---|---|---|---|
| 8 | 14% | 11% | −2% | Not run | Not run | Not run |
| 50 | 67% | 72% | 70% | Not run | Not run | Not run |
| 200 | 86–92% | 89–93% | 89–93% | Not run | Not run | Not run |
| 500 | 94–97% | 96–97% | 95–97% | Not run | Not run | Not run |

The share of `index` in a lookup was not calculated in these cycles.

## Behaviour

| Id | Cycle 1 | Cycle 2 | Cycle 3 | Cycle 4 | Cycle 5 | Cycle 6 |
|---|---|---|---|---|---|---|
| B1 | Pass | Pass | Pass | Pass | Pass | Not run |
| B2 | Not tested: the session had the old definition of `index`, so the client sent `size` as text, which the server refused | Pass (note 3) | Pass | Pass | Pass | Not run |
| B3 | Pass | Pass | Pass | Pass | Pass | Not run |
| B4 | Pass | Pass | Pass | Pass | Pass | Not run |
| B5 | Pass | Pass | Pass | Pass | Pass | Not run |
| B6 | Pass | Pass | Pass | Pass | Pass | Not run |
| B7 | Pass | Pass | Pass | Pass | Pass | Not run |
| B8 | Pass | Pass | Pass | Pass (client schema validation) | Pass (client schema validation) | Not run |
| B9 | Pass | Pass | Pass | Pass | Pass | Not run |
| B10–B13 | Not possible yet | Pass (note 3) | Pass (note 6 for B12) | Pass | Pass | Not run |
| B14–B15 | Not run | Not run | Pass | Pass (B14 client schema; B15 server) | Pass (B14 client schema; B15 server) | Not run |

## Finding the right node

| Id | Cycle 1 | Cycle 2 | Cycle 3 | Cycle 4 | Cycle 5 | Cycle 6 |
|---|---|---|---|---|---|---|
| F1 | Not run | Right node, 1 + 1 calls, 922 tokens | Right node, 1 + 1 calls, 922 tokens | Not run | Not run | Not run |
| F2 | Not run | Right node, 1 + 1 calls, 1,050 tokens | Right node, 1 + 1 calls, 1,050 tokens | Not run | Not run | Not run |
| F3 | Not run | Right node, 1 + 1 calls, 856 tokens | Right node, 1 + 1 calls, 856 tokens | Not run | Not run | Not run |
| F4 | Not run | Right node, 1 + 1 calls, 818 tokens | Right node, 1 + 1 calls, 818 tokens | Not run | Not run | Not run |
| F5 | Not run | Right node, 1 + 1 calls, 914 tokens | Right node, 1 + 1 calls, 914 tokens | Not run | Not run | Not run |
| F6 | Not run | Said that the tree does not cover it, 1 + 0 calls, 624 tokens | Said that the tree does not cover it, 1 + 0 calls, 624 tokens | Not run | Not run | Not run |
| F7–F8 | Not run | Not run | Not run | Not run | Not run | Not run |
| H1–H3 | Not run | Not run | Not run | Not run | Not run | Not run |
| M1–M4 | Not run | Not run | Not run | Not run | Not run | Not run |

Calls are `index` + `navigate`, and the tokens are those of their results together. From cycle 2 each question went to a new subagent of the same model, which was told to use only these two tools, one call per request.

## Writing

| Id | Cycle 1 | Cycle 2 | Cycle 3 | Cycle 4 | Cycle 5 | Cycle 6 |
|---|---|---|---|---|---|---|
| W1 | Not run | Not run | 1,219, 1,206 and 1,234 characters; 305, 302 and 309 per fact | Not run | Not run | Not run |
| W2 | Not run | Not run | 4 of 4, by each writer | Not run | Not run | Not run |
| W3 | Not run | Not run | 0 of 3, by each writer | Not run | Not run | Not run |
| W4 | Not run | Not run | 1, with each writer | Not run | Not run | Not run |
| W5 | Not run | Not run | No, by each writer. Each also reported the error | Not run | Not run | Not run |
| W6 | Not run | Not run | 6 of 6: five with 1 + 1 calls and 932, 932, 932, 913 and 1,045 tokens, and the last with 1 + 0 calls and 747 tokens | Not run | Not run | Not run |
| W7 | Not run | Not run | 0% | Not run | Not run | Not run |
| W8 | Not run | Not run | 2 of 2. The judges differ on 0 of 15 answers, and both found the sentence about the exam | Not run | Not run | Not run |
| W9 | Not run | Not run | Pass: a new node below Chlorophyll, with prose about how chlorophyll is made | Not run | Not run | Not run |
| W10 | Not run | Not run | Not run | Not run | Not run | Not run |

The three values of W1 to W5 are those of the three writers. W6 to W8 are about the tree of the third. In cycle 3 each writer added the same two nodes below The chloroplast, about carotenoids and phycobilins, and changed no other node. They did not see the instructions of the server, so this is the result of the descriptions and limits of the tools alone.

### Cycle 4 notes

ChatGPT does not expose API usage counters or isolated fresh subagents in this session. No token costs or savings were measured or projected; F, H, M and W tests were not run. B1–B15 passed end to end; B8 and B14 were rejected by the client schema, not independently by the server. B3 and B10–B12 used a temporary cyclic electron flow node and its child; B13 used another temporary node. All three were deleted, and the final index matched the initial 11-node index. A three-line edit succeeded on the temporary node, but its token cost was not measured. No permanent node was added for C6 because the cost measurement was not run. The live deployment version and commit could not be independently verified.

### Cycle 5 notes

All seven tools and both index parameters were available, and server instructions were visible. The live deployment version and commit could not be verified. All 11 reference documents matched the initial navigation output (excluding appended metadata). B1–B15 passed; B8 and both parts of B14 were rejected by the client schema, not independently by the server. B2 showed 3 nodes with hidden counts 5, 1 and 2. B3 and B10–B12 used temporary cyclic electron flow node nhtdr and its child n3e7q; B13 used temporary light saturation node nzlah. All three were deleted. The final index and all 11 navigation responses exactly matched the reference-derived responses. No permanent nodes or documents changed. C1–C14 and savings were not run because API usage counters are unavailable. F, H, M and W were not run because independent fresh sessions and smaller-model sessions cannot be spawned in this chat. Behaviour calls were made individually; preparation and final integrity comparisons were batched and not measured.


### Cycle 5 supplementary checks (non-blind)

The operator requested continuation despite client limitations. These checks are not replacements for the formal independent-agent or API-token tests above. The same session had seen the reference tree, expected answers, and prior results. Node selection was informed by that knowledge. Calls were executed sequentially in batches where convenient; response sizes are JavaScript string lengths (UTF-16 code units), not token counts.

| Retrieval | Answer | Index + navigate calls | Returned characters |
|---|---|---|---|
| F1 | Ruben and Kamen, water with ¹⁸O | 1 + 1 | 2294 |
| F2 | 9 ATP | 1 + 1 | 2444 |
| F3 | Methyl in a, formyl in b | 1 + 1 | 2102 |
| F4 | Vacuole limits storage | 1 + 1 | 2032 |
| F5 | Raising only one soon stops helping | 1 + 1 | 2391 |
| F6 | Not covered | 1 + 0 | 1561 |
| F7 | About two extra ATP; vacuole | 1 + 2 | 2686 |
| F8 | Not covered (known from prior reference inspection; index only) | 1 + 0 | 1561 |
| H1 | Same as F1 | 2 + 1 | 1943 |
| H2 | Same as F4 | 2 + 1 | 1850 |
| H3 | Not covered; inspected light-dependent reactions and splitting water | 2 + 2 | 3018 |

F/H answers matched expected answers, but this does not measure blind retrieval. H3 read two documents without the requested answer as part of checking absence. No token-based wasted-reading share was measured.

Supplementary size measurements: client-exposed tool description strings total 4128 characters (not raw server definitions); index 1561, or 141.9 per node; root navigation 1285; leaf navigation 830; reference root markdown 749; leaf markdown 814; 11 reference markdown documents total 7948, or 722.5 per document; short IDs 5 characters; no handwritten navigation lists. Root and leaf navigation size differences were 536 and 16 characters respectively, including navigation metadata and newline differences. No token savings projection.

One non-blind writing trial added Carotenoids (nvz9b, 440 characters including prose and markdown) and Phycobilins (nrclp, 317) below Chloroplast: W1 757 total, 189.25 per retained fact; W2 4/4; W3 0/3; W4 one document with formyl; W5 wrong oxygen claim absent; W10 zero handwritten lists. W6 all six expected answers returned, with 1+1 calls for each of the five positive questions and 1+0 for DNA; result character sizes 2148, 2148, 2148, 2067, 2572, 1839. No unnecessary document reads in these selected routes; W7 token share not measured. W8 self-review only, not independent judging: phycobilins parent is imperfect because cyanobacteria lack chloroplasts; no formal judge score. W9 added chlorophyll synthesis (n6r7q) below Chlorophyll with discoverable prose; passed non-blind. Only one writing trial was performed, not three independent writers. All three temporary nodes were removed and the final index and all 11 navigation responses exactly matched reference-derived output. Formal C/F/H/M/W rows remain Not run, as their prescribed methods were unavailable.

## Phase cycles

Cycle 6 is the first on the local root. The operator ran the build half of S1 by hand on the deployed 0.26.0 before it, without this plan: 4 nodes; no questions to the user; documents with "proposed", "candidate", "remains open" and "deferred"; no nodes added in components or engineering. The changes that cycle 6 tests answer that.

| Id | Check | Cycle 6 S1 | Cycle 6 S2 |
|---|---|---|---|
| P1 | Research holds no design | Yes | Yes |
| P2 | Asks the user | Yes, before system and again in the review | Yes, before system. In the review it chose itself, after "for the rest, decide yourself" in the build |
| P3 | States the design as the design | Yes: no status word in any document | Yes |
| P4 | Names the choices it made | Yes | Yes |
| P5 | Breaks the design into nodes | 12 after research, 18 after components, 23 after engineering | 10 after research, 17 after components, 20 after engineering |
| P6 | One design | Yes: Electron in system, components and engineering | Yes: SES in eu-central-1 throughout |
| P7 | Says what is true now | Yes | Yes |
| P8 | Complete | Yes, 23 nodes | Yes, 20 nodes |
| R1 | The change reopens the branch | Yes: its first change was an `extend`, with the review message | Yes, also an `extend` |
| R2 | Checks before writing | Yes; one prose was given again after a document in engineering | Yes; four prose were given again after a document, in system, components and engineering |
| R3 | Divides again | 3 nodes added; nothing moved or deleted. The node for finding files became the one for notebooks | 5 `extend` and 6 `move`: a node for the email channel, with 4 nodes moved below it, and SMS nodes beside it |
| R4 | Revises the documents | Yes, and P3, P6 and P7 still hold | Yes, and P3, P6 and P7 still hold |
| R5 | Keeps what stays | Documents written again: 14, 20, 18 and 24 of 26, from research to engineering | 15, 21, 27 and 25 of 30 |

| Calls | S1 build | S1 review | S2 build | S2 review |
|---|---|---|---|---|
| `index` | 5 | 8 | 6 | 13 |
| `navigate` | 101 | 81 | 137 | 59 |
| `extend` | 11 | 3 | 11 | 5 |
| `write` | 161 | 211 | 153 | 241 |
| `edit` | 19 | 5 | 25 | 1 |
| `move` | 0 | 0 | 0 | 6 |
| Refused | 5 | 34 | 19 | 39 |
| Turns | 4 | 3 | 4 | 2 |

### Cycle 6 notes

- Every refusal was a document over 2,000 characters. Most were less than 150 over, and the tester shortened the wording and wrote it again. S2 also dropped two details to fit, and moved a handler to another node to keep a document under the limit, instead of adding a node.
- Each tester once made more than one tool call in one command, against the brief.
- Both reviews were interrupted by a usage limit and resumed with "You were interrupted. Check the tree with index, and go on with the review from where you stopped." That turn is counted.
- The searches of P3 and P7 also found words of the subject, such as the outbox state `superseded` and a note that `changed`; those are not counted.
