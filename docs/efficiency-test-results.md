# Efficiency test results

What each cycle of the [efficiency test plan](efficiency-test-plan.md) measured. The plan says what each test does, how to measure it, and when to add or change a column here.

## Cycles

| | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| Date | 2026-12-14 | 2026-12-14 | 2026-12-14 |
| Deployed | 0.6.0 (8ef3f64) | 0.7.0 (511b7f2) | 0.8.0 (95318c5) |
| Model | Claude Opus 5.5 | Claude Opus 5.5 | Claude Opus 5.5 |
| Client | Claude Code, in the desktop app | Claude Code, in the desktop app | Claude Code, in the desktop app. It did not show the instructions of the server |
| Test data | Extended: the 8 nodes that were there, and 3 more for the tests of `extend` and `move` | Extended: the tree was empty, so the reference tree was added again with the same prose and markdown | Used as is: it was the reference tree |
| Nodes | 8 at the start, 11 at the end, all with a UUID | 0 at the start, 11 at the end, all with a short id | 11 at the start and at the end, all with a short id |

### Changes between cycles

After cycle 3, on 2026-12-14 with 0.8.0, the lists of children written by hand were removed from Photosynthesis, The light-dependent reactions, The Calvin cycle and Photorespiration, because `navigate` adds that list itself. Nothing else in the documents changed.

| Id | Metric | Before | After |
|---|---|---|---|
| C3 | `navigate` to Photosynthesis | 666 | 564 |
| C12 | Repeated by `navigate` to Photosynthesis | 222 (33% of C3) | 222 (39% of C3) |
| C13 | Lists of children written by hand † | 245, in 4 documents | 0 |

- C3 cannot be compared with cycles 1 to 3 any more: compare it with 564. Measure C10 again in the next cycle, because the documents are shorter.
- To add the reference tree again, use the documents from cycle 2 without these lists, which are the last section of each of the four documents ("Where to go from here" or "Going deeper").

## Cost in tokens

Lower is better.

| Id | Metric | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|---|
| C1 | All tool definitions † | 1,259 | 1,532 | 1,650 |
| C1 | `index` and `navigate` alone † | Not run | Not run | Not run |
| C2 | `index`, 11 nodes † | 890 | 618 | 618 |
| C2 | `index`, per node | 81 | 56 | 56 |
| C3 | `navigate` to Photosynthesis | 806 | 666 | 666 |
| C4 | `navigate` to Limiting factors | Not run alone | 290 | 290 |
| C5 | Overhead of `navigate` | 30% (see note 1) | 0% (290 against 289) | 0% (290 against 289) |
| C6 | Response of `extend` | 190 (average of 2 in one request) | 8 | 8 |
| C7 | Output for a three-line edit | 598 (see note 2) | 263 (note 4) | 260 (note 5) |
| C7 | Response to the edit | 219 | 8 | 8 |
| C8 | Response of `move` | 191 | 8 | 8 |
| C9 | One id † | 27 (UUID), with its line break | 6 (short id), with its line break | 6 (short id), with its line break |
| C10 | Markdown of the 8 original documents † | 2,800 | Not run: the same documents | Not run: the same documents |
| C10 | Per document | 350 | 350, from cycle 1 | 350, from cycle 1 |
| C11 | Instructions of the server † | Not run | Not run | 247 |
| C12 | Repeated by `navigate` to Photosynthesis | Not run | Not run | Not run |
| C13 | Lists of children written by hand † | Not run | Not run | Not run |
| C14 | `index`, 50 nodes with the longest prose † | Not run | Not run | Not run |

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

| Documents | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| 8 | 14% | 11% | −2% |
| 50 | 67% | 72% | 70% |
| 200 | 86–92% | 89–93% | 89–93% |
| 500 | 94–97% | 96–97% | 95–97% |

The share of `index` in a lookup was not calculated in these cycles.

## Behaviour

| Id | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| B1 | Pass | Pass | Pass |
| B2 | Not tested: the session had the old definition of `index`, so the client sent `size` as text, which the server refused | Pass (note 3) | Pass |
| B3 | Pass | Pass | Pass |
| B4 | Pass | Pass | Pass |
| B5 | Pass | Pass | Pass |
| B6 | Pass | Pass | Pass |
| B7 | Pass | Pass | Pass |
| B8 | Pass | Pass | Pass |
| B9 | Pass | Pass | Pass |
| B10–B13 | Not possible yet | Pass (note 3) | Pass (note 6 for B12) |
| B14–B15 | Not run | Not run | Pass |

## Finding the right node

| Id | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| F1 | Not run | Right node, 1 + 1 calls, 922 tokens | Right node, 1 + 1 calls, 922 tokens |
| F2 | Not run | Right node, 1 + 1 calls, 1,050 tokens | Right node, 1 + 1 calls, 1,050 tokens |
| F3 | Not run | Right node, 1 + 1 calls, 856 tokens | Right node, 1 + 1 calls, 856 tokens |
| F4 | Not run | Right node, 1 + 1 calls, 818 tokens | Right node, 1 + 1 calls, 818 tokens |
| F5 | Not run | Right node, 1 + 1 calls, 914 tokens | Right node, 1 + 1 calls, 914 tokens |
| F6 | Not run | Said that the tree does not cover it, 1 + 0 calls, 624 tokens | Said that the tree does not cover it, 1 + 0 calls, 624 tokens |
| F7–F8 | Not run | Not run | Not run |
| H1–H3 | Not run | Not run | Not run |
| M1–M4 | Not run | Not run | Not run |

Calls are `index` + `navigate`, and the tokens are those of their results together. From cycle 2 each question went to a new subagent of the same model, which was told to use only these two tools, one call per request.

## Writing

| Id | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| W1 | Not run | Not run | 1,219, 1,206 and 1,234 characters; 305, 302 and 309 per fact |
| W2 | Not run | Not run | 4 of 4, by each writer |
| W3 | Not run | Not run | 0 of 3, by each writer |
| W4 | Not run | Not run | 1, with each writer |
| W5 | Not run | Not run | No, by each writer. Each also reported the error |
| W6 | Not run | Not run | 6 of 6: five with 1 + 1 calls and 932, 932, 932, 913 and 1,045 tokens, and the last with 1 + 0 calls and 747 tokens |
| W7 | Not run | Not run | 0% |
| W8 | Not run | Not run | 2 of 2. The judges differ on 0 of 15 answers, and both found the sentence about the exam |
| W9 | Not run | Not run | Pass: a new node below Chlorophyll, with prose about how chlorophyll is made |
| W10 | Not run | Not run | Not run |

The three values of W1 to W5 are those of the three writers. W6 to W8 are about the tree of the third. In cycle 3 each writer added the same two nodes below The chloroplast, about carotenoids and phycobilins, and changed no other node. They did not see the instructions of the server, so this is the result of the descriptions and limits of the tools alone.
