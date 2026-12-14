# Efficiency test plan

Tests how much context and money the MCP costs an AI agent, and whether the tools behave. Each cycle runs the same tests through a real AI client, and adds one column to the [results](#results). Never change the column of an earlier cycle. If the last column has cells that say "Not run yet", finish that cycle first: run only those tests, and replace those cells.

Work that follows from a result goes in a GitHub issue, not in this file.

## Before a cycle

1. Get the current tool definitions. After a version that changes the tools, the operator refreshes the tools of the MCP in the connector settings of Claude, or disconnects and connects it again, and then starts a new session. A new session alone was not enough in cycle 2. Check that the session has all seven tools (`index`, `navigate`, `extend`, `edit`, `write`, `move`, `delete`), and that `index` has the parameters `id` and `size`. If not, stop and tell the operator.
2. Note the date, the version and commit that are deployed (publishing a version does not deploy it), the model and the client.
3. Settle the [test data](#test-data). Do not test or measure anything before that is done.

## How to measure

Use the token counts of the API, never an estimate from characters. Claude Code records them for each request in the transcript of the session (`~/.claude/projects/<project>/<session>.jsonl`, under `message.usage`).

- Context of a request = `input_tokens` + `cache_creation_input_tokens` + `cache_read_input_tokens`.
- **Tokens of a result** = context of the next request − context of this request − `output_tokens` of this request.
- Entries with the same `message.id` are one request: count them once.
- Make **one tool call per request**, with no other call beside it. Otherwise the costs cannot be told apart.
- Calibrate first with a command that prints only `x`, and subtract its result. In cycle 1 that was 6 tokens, and only the rows marked † have it subtracted.
- To measure another format of the same data, such as plain markdown, print it with a command, also one per request.
- Keep helper scripts outside the repository.

Mark a value that is not measured as *estimate* or *projection*. Write "not run" for a test that was skipped.

## Test data

The MCP keeps its tree between cycles, so first see what is there, and then decide what to do with it.

1. **Look.** Call `index`, and again for every node that says there are more below it, until you have seen all nodes. Compare them with the [reference tree](#reference-tree). Note the number of nodes, and how many have a UUID as id: those are from before version 0.7.0, and cost more than short ids.
2. **Decide**, for the tree as a whole or for a part of it:

   | Choice | When |
   |---|---|
   | Use as is | It has the nodes that the tests name, and nothing in it changes what you want to measure. This is the first choice, because the results are then the easiest to compare. |
   | Extend | The tree is empty, or it is right but a test needs more: a larger tree, a deeper one, or a subject that is missing. Add nodes that truly belong there, and no filler. |
   | Delete | It is wrong, is left over from an earlier test, or gets in the way of a measurement, such as UUIDs when you measure short ids. Delete only test data, from the leaves up. Ask the operator first about any node that is not in the reference tree, because deleting is for good. |

3. **Prepare.** Make the changes. After deleting a node that a test names, add it again with the same prose and markdown, which you read with `navigate` before deleting it.
   If the tree is empty, tell the operator, because it may mean that data was lost. Then add the reference tree again, with the same prose and markdown. They are in the calls of `extend` in the transcript of the session that added them last, which was cycle 2.
4. **Record.** Call `index` again. Write the choice, the reason and the number of nodes in the [results](#cycles), and update the reference tree. This is the tree that the cycle measures.

Making the test data ready is not part of any measurement. Nodes that a test adds, such as those of C6, come after this and stay in the tree, unless the test deletes them. Add them to the reference tree at the end of the cycle. Put back any prose or text that a test changes, such as in B10 and C7, so that the next cycle starts with the same documents.

### Reference tree

The tree after cycle 2, with 11 nodes:

```
Photosynthesis (root)
  The chloroplast
    Chlorophyll
  The light-dependent reactions
    Splitting water
    ATP synthase
  The Calvin cycle
    Photorespiration
      The C4 pathway
      CAM photosynthesis
  Limiting factors
```

The tests of reading use **Photosynthesis** and **Limiting factors**. Do not change the document of these two, so that their size stays the same.

## Tests

### Cost

| Id | Do | Measure |
|---|---|---|
| C1 | Print the tool definitions as the server sends them (name, title, description, input schema) | Tokens of all tools together |
| C2 | `index` without arguments | Tokens in total, and per node |
| C3 | `navigate` to Photosynthesis (4 children) | Tokens |
| C4 | `navigate` to Limiting factors (no children) | Tokens |
| C5 | Print the markdown of the node from C4 | Tokens. Overhead of `navigate` = (C4 − C5) / C4 |
| C6 | `extend` with a new node that belongs in the tree | Tokens of the response |
| C7 | Add about three lines to a document, not one of the two above, with `edit` (with `write` in cycle 1, which had no `edit`) | Output tokens of the request, and tokens of the response |
| C8 | `move` a node | Tokens of the response |
| C9 | Print 20 ids, one per line | Tokens per id |
| C10 | Print the markdown of all documents | Tokens in total, and per document |

### Saving

Compare one lookup with loading every document, where *n* is the number of documents:

- Load everything = *n* × C10 per document
- Lookup = C1 + C2 per node × min(*n*, 50) + 500 for one `navigate`
- Saving = 1 − lookup / load everything

50 is the default `size` of `index`. In a large tree a lookup can need a second `index`, so also calculate it with C2 per node × 50 more. Use the same 500 in every cycle until C3 or C4 changes clearly.

An extra request also reads the whole conversation again. Count requests per lookup as well as tokens.

### Behaviour

| Id | Do | Expect |
|---|---|---|
| B1 | `index` with the `id` of Photorespiration | Only that node and what is below it |
| B2 | `index` with `size` 3 | 3 nodes, and "not shown below this" with the right numbers: together with the 3 they make up the whole tree |
| B3 | `extend` below the wrong parent, then `move` to the right one | `index` shows the node only below the new parent |
| B4 | `move` the root | Refused |
| B5 | `move` a node below one of its own descendants | Refused |
| B6 | `navigate` to an id that does not exist | Refused, and points to `index` |
| B7 | `extend` without a parent | Refused, because there is a root |
| B8 | `write` markdown that is only a space to Limiting factors | Refused |
| B9 | After B4–B8: `index`, and `navigate` to Limiting factors | Nothing has changed |
| B10 | `write` only other prose to a node | `index` shows it, and the document is the same |
| B11 | `edit` with old text that is not in the document, and with text that is in it twice | Refused, each with the reason |
| B12 | `delete` a node with children | Refused |
| B13 | `extend` with a temporary node, then `delete` it | `index` and `navigate` to its parent no longer show it |

### Finding the right node

Cost means little if the AI picks the wrong node. Ask each question in a new session, or a new subagent without the conversation, that has the MCP but has not seen the tree. This costs extra usage, so ask the operator first. Tell it to answer from the tree only.

| Id | Question | Node with the answer |
|---|---|---|
| F1 | Which experiment showed that the oxygen comes from water? | Splitting water |
| F2 | How many ATP does it cost to make one G3P? | The Calvin cycle |
| F3 | What is the difference between chlorophyll a and b in their side group? | Chlorophyll |
| F4 | Why do CAM plants grow slowly? | CAM photosynthesis |
| F5 | Why do growers raise light, temperature and CO₂ together? | Limiting factors |
| F6 | Who discovered the structure of DNA? | None: it has to say that the tree does not cover this |

Measure for each question: right node or not, the number of `index` and `navigate` calls, and the tokens of their results together. The ideal is one `index` and one `navigate`.

## Results

### Cycles

| | Cycle 1 | Cycle 2 |
|---|---|---|
| Date | 2026-12-14 | 2026-12-14 |
| Deployed | 0.6.0 (8ef3f64) | 0.7.0 (511b7f2) |
| Model | Claude Opus 5.5 | Claude Opus 5.5 |
| Client | Claude Code, in the desktop app | Claude Code, in the desktop app |
| Test data | Extended: the 8 nodes that were there, and 3 more for the tests of `extend` and `move` | Extended: the tree was empty, so the reference tree was added again with the same prose and markdown |
| Nodes | 8 at the start, 11 at the end, all with a UUID | 0 at the start, 11 at the end, all with a short id |

### Cost in tokens

Lower is better.

| Id | Metric | Cycle 1 | Cycle 2 |
|---|---|---|---|
| C1 | All tool definitions † | 1,259 | 1,532 |
| C2 | `index`, 11 nodes † | 890 | 618 |
| C2 | `index`, per node | 81 | 56 |
| C3 | `navigate` to Photosynthesis | 806 | 666 |
| C4 | `navigate` to Limiting factors | Not run alone | 290 |
| C5 | Overhead of `navigate` | 30% (see note 1) | 0% (290 against 289) |
| C6 | Response of `extend` | 190 (average of 2 in one request) | 8 |
| C7 | Output for a three-line edit | 598 (see note 2) | 263 (note 4) |
| C7 | Response to the edit | 219 | 8 |
| C8 | Response of `move` | 191 | 8 |
| C9 | One id † | 27 (UUID), with its line break | 6 (short id), with its line break |
| C10 | Markdown of the 8 original documents † | 2,800 | Not run: the same documents |
| C10 | Per document | 350 | 350, from cycle 1 |

1. Measured on Photorespiration before C7 made it longer: 501 tokens with `navigate`, 351 as markdown. That document cannot be compared any more, so use Limiting factors from now on.
2. The whole request, with 46 tokens of thinking and a sentence of text. The call itself is about 500 (estimate).
3. The client first had the tool definitions of 0.6.0, without `edit`, `delete`, and the new parameters of `index` and `write`, also in a session that started after the deployment. C1 was therefore measured with the definitions from the code of 0.7.0, and C7, B2 and B10–B13 were run in a later session that had the new definitions.
4. The whole request, with a short sentence of text. Three lines were added to Photorespiration, and removed again afterwards. They are not the same lines as in cycle 1.

Formats that the server did not have in cycle 1, to compare a change with:

| Format | Cycle 1 |
|---|---|
| `index` of 11 nodes with short ids such as `n1` and no empty lines † | 592 (33% less than C2) |
| Three-line edit with find and replace instead of the whole document | About 130 (estimate) |

### Saving against loading everything

Higher is better. Only the row with 8 documents is based on documents that exist; the others are projections with documents of the same size. The lower value has a second `index`.

| Documents | Cycle 1 | Cycle 2 |
|---|---|---|
| 8 | 14% | 11% |
| 50 | 67% | 72% |
| 200 | 86–92% | 89–93% |
| 500 | 94–97% | 96–97% |

### Behaviour

| Id | Cycle 1 | Cycle 2 |
|---|---|---|
| B1 | Pass | Pass |
| B2 | Not tested: the session had the old definition of `index`, so the client sent `size` as text, which the server refused | Pass (note 3) |
| B3 | Pass | Pass |
| B4 | Pass | Pass |
| B5 | Pass | Pass |
| B6 | Pass | Pass |
| B7 | Pass | Pass |
| B8 | Pass | Pass |
| B9 | Pass | Pass |
| B10–B13 | Not possible yet | Pass (note 3) |

### Finding the right node

| Id | Cycle 1 | Cycle 2 |
|---|---|---|
| F1 | Not run | Right node, 1 + 1 calls, 922 tokens |
| F2 | Not run | Right node, 1 + 1 calls, 1,050 tokens |
| F3 | Not run | Right node, 1 + 1 calls, 856 tokens |
| F4 | Not run | Right node, 1 + 1 calls, 818 tokens |
| F5 | Not run | Right node, 1 + 1 calls, 914 tokens |
| F6 | Not run | Said that the tree does not cover it, 1 + 0 calls, 624 tokens |

Calls are `index` + `navigate`, and the tokens are those of their results together. In cycle 2 each question went to a new subagent of the same model, which was told to use only these two tools, one call per request.
