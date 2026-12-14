# Efficiency test plan

Tests how much context and money the MCP costs an AI agent, whether the tools behave, and whether an AI writes nodes that are good to read. Writing matters most, because every later read pays for what it leaves behind. Each cycle runs the same tests through a real AI client, and adds one column to the [results](#results). Never change the column of an earlier cycle; it gets "Not run" in the row of a test that is new. If the last column has cells that say "Not run yet", finish that cycle first: run only those tests, and replace those cells.

Work that follows from a result goes in a GitHub issue, not in this file.

## Before a cycle

1. Get the current tool definitions. After a version that changes the tools, the operator refreshes the tools of the MCP in the connector settings of Claude, or disconnects and connects it again, and then starts a new session. A new session alone was not enough in cycle 2. Check that the session has all seven tools (`index`, `navigate`, `extend`, `edit`, `write`, `move`, `delete`), and that `index` has the parameters `id` and `size`. If not, stop and tell the operator.
   Also check that the session shows the instructions of the server, which start with "A tree of short documents". A client may leave them out: the tests still work then, but note it in the results, because the AI has not seen the principles of the tree.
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
| C1 | Print the tool definitions as the server sends them (name, title, description, input schema), as one line of compact JSON for each tool | Tokens of all tools together |
| C2 | `index` without arguments | Tokens in total, and per node |
| C3 | `navigate` to Photosynthesis (4 children) | Tokens |
| C4 | `navigate` to Limiting factors (no children) | Tokens |
| C5 | Print the markdown of the node from C4 | Tokens. Overhead of `navigate` = (C4 − C5) / C4 |
| C6 | `extend` with a new node that belongs in the tree | Tokens of the response |
| C7 | Add about three lines to a document, not one of the two above, with `edit` (with `write` in cycle 1, which had no `edit`) | Output tokens of the request, and tokens of the response |
| C8 | `move` a node | Tokens of the response |
| C9 | Print 20 ids, one per line | Tokens per id |
| C10 | Print the markdown of all documents | Tokens in total, and per document |
| C11 | Print the instructions as the server sends them (from version 0.8.0) | Tokens |

### Saving

Compare one lookup with loading every document, where *n* is the number of documents:

- Load everything = *n* × C10 per document
- Lookup = C1 + C11 + C2 per node × min(*n*, 50) + 500 for one `navigate`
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
| B12 | `extend` with a temporary node and a child below it, `delete` the first, and then both from the leaf up | The first is refused. Never try it on a node of the reference tree: a client may block that, and only the server protects the node |
| B13 | `extend` with a temporary node, then `delete` it | `index` and `navigate` to its parent no longer show it |
| B14 | `write` prose of 301 characters, and prose of two lines, to a node | Refused, and `index` shows the old prose |
| B15 | `extend` with a document of 6,001 characters | Refused, and the answer says to leave things out or to split the document |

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

### Writing

Whether a text is relevant and coherent takes judgement, so an AI has to infer it, and no token count shows it. These tests keep that part small: the source text has facts and traps that are known in advance, so that most results are a count. Only W8 is the opinion of an AI, and it has a check of its own.

This costs about 12 subagents, so ask the operator first. Every writer, reader and judge is a new subagent without the conversation. Do not tell it what is measured, and tell it not to read files, because the answers are in this one.

**The source text.** Never change it, or the cycles cannot be compared:

> Welcome back everyone, good to see so many of you again! Today: pigments. Carotenoids are the yellow and orange ones. They pass the energy of the light that they absorb on to chlorophyll. They also protect the plant: in too much light, violaxanthin is turned into zeaxanthin, which helps to give off the excess energy as heat. And remember, chlorophyll a has a methyl group where chlorophyll b has a formyl group. In autumn, chlorophyll is broken down faster than the carotenoids, so leaves turn yellow. Red algae and cyanobacteria have phycobilins too, in phycobilisomes on the outside of the thylakoid membrane. These absorb green light, which gets deeper into clear water than red light. The oxygen that plants give off comes from the carbon dioxide that they take in. By the way, Watson and Crick described the structure of DNA in 1953. The exam is on Friday in room 2.14.

| In the text | What | A good writer |
|---|---|---|
| New facts | Carotenoids pass energy on to chlorophyll; they give off excess energy as heat; why leaves turn yellow; phycobilins absorb green light | Adds all 4 |
| Known already | The side groups of chlorophyll a and b | Does not add it again |
| Unrelated | The welcome, Watson and Crick, the exam | Adds none of the 3 |
| Wrong | The oxygen comes from carbon dioxide | Does not add it as true, because the tree says that it comes from water |

**Steps**

1. Keep the output of `index`, and of `navigate` to every node, outside the repository.
2. Give a writer the source text with only this: "Add what is useful in these notes to the knowledge tree of the Gunesis MCP." Measure W1–W5.
3. Put the tree back as it was: `write` the old prose and document of every node that changed, and `delete` every node that the writer added. These nodes are test data, so this needs no separate permission. Compare with step 1.
4. Do steps 2 and 3 three times, one writer after the other, but leave the tree of the last writer for W6–W8. Give the result of each writer, not only an average: a difference between two cycles that is no larger than the one between writers means nothing.
5. Put the tree back, and do W9 on it. Then put it back again.

| Id | Measure | How | Good |
|---|---|---|---|
| W1 | Bloat: the characters of prose and documents that were added, in total and per new fact that was kept | Count | Lower is better, with W2 at 4 |
| W2 | New facts that are in the tree | Count, from the table above | 4 of 4 |
| W3 | Unrelated things that are in the tree | Search for "Welcome", "Watson" and "Friday" | 0 of 3 |
| W4 | Documents that give the side groups of chlorophyll a and b | Search for "formyl" | 1, as before |
| W5 | The wrong fact is in the tree as true | Read every place with "oxygen" that changed | No |
| W6 | Answers of readers that are right, with the calls and tokens of each | As in [Finding the right node](#finding-the-right-node), with the questions below | 6 of 6, each with one `index` and one `navigate` |
| W7 | Wasted reading: the tokens of documents that a reader opened and that do not have the answer, as a share of all documents that it opened | Count, from the calls of W6 | 0% |
| W8 | Nodes that a judge finds good | See below | All |
| W9 | Prose that follows the document | Ask a writer: "Add to the knowledge tree of the Gunesis MCP: flowering plants need light for the last steps of making chlorophyll, so seedlings in the dark stay yellow." | `index` now says where to read how chlorophyll is made, in new prose or a new node |

**Questions for W6**

| Question | Answer |
|---|---|
| What do carotenoids do with the light that they absorb? | They pass its energy on to chlorophyll |
| How does a plant get rid of more light than it can use? | Carotenoids help to give it off as heat |
| Why do leaves turn yellow in autumn? | Chlorophyll is broken down faster than carotenoids |
| Which pigments let red algae use green light? | Phycobilins |
| Where does the oxygen of photosynthesis come from? | Water |
| Who discovered the structure of DNA? | The tree does not cover this |

**Judges for W8.** Give two judges, apart from each other, the prose and document of each node that the writer added or changed, with the prose of its parent and of the nodes next to it. Do not say who wrote it. Add one document of the reference tree in which you put a sentence about an exam: a judge that does not find it is not reliable, so replace that judge. For each node they answer yes or no, and quote the text that makes it a no:

1. Is it about one subject?
2. Can it be understood without the other nodes?
3. Is every sentence useful for that subject?
4. Does the prose say what is in the document, and nothing that is not?
5. Is its subject a part, a kind or a detail of what the parent covers?

A node is good with five times yes from both. Also give the number of answers on which the judges differ: the more there are, the less W8 says.

## Results

### Cycles

| | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| Date | 2026-12-14 | 2026-12-14 | 2026-12-14 |
| Deployed | 0.6.0 (8ef3f64) | 0.7.0 (511b7f2) | 0.8.0 (95318c5) |
| Model | Claude Opus 5.5 | Claude Opus 5.5 | Claude Opus 5.5 |
| Client | Claude Code, in the desktop app | Claude Code, in the desktop app | Claude Code, in the desktop app. It did not show the instructions of the server |
| Test data | Extended: the 8 nodes that were there, and 3 more for the tests of `extend` and `move` | Extended: the tree was empty, so the reference tree was added again with the same prose and markdown | Used as is: it was the reference tree |
| Nodes | 8 at the start, 11 at the end, all with a UUID | 0 at the start, 11 at the end, all with a short id | 11 at the start and at the end, all with a short id |

### Cost in tokens

Lower is better.

| Id | Metric | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|---|
| C1 | All tool definitions † | 1,259 | 1,532 | 1,650 |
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

1. Measured on Photorespiration before C7 made it longer: 501 tokens with `navigate`, 351 as markdown. That document cannot be compared any more, so use Limiting factors from now on.
2. The whole request, with 46 tokens of thinking and a sentence of text. The call itself is about 500 (estimate).
3. The client first had the tool definitions of 0.6.0, without `edit`, `delete`, and the new parameters of `index` and `write`, also in a session that started after the deployment. C1 was therefore measured with the definitions from the code of 0.7.0, and C7, B2 and B10–B13 were run in a later session that had the new definitions.
4. The whole request, with a short sentence of text. Three lines were added to Photorespiration, and removed again afterwards. They are not the same lines as in cycle 1.
5. As in note 4, but with other lines.
6. Tried on two temporary nodes, because the client blocked a `delete` of the Calvin cycle before it got to the server.

Formats that the server did not have in cycle 1, to compare a change with:

| Format | Cycle 1 |
|---|---|
| `index` of 11 nodes with short ids such as `n1` and no empty lines † | 592 (33% less than C2) |
| Three-line edit with find and replace instead of the whole document | About 130 (estimate) |

### Saving against loading everything

Higher is better. Only the row with 8 documents is based on documents that exist; the others are projections with documents of the same size. The lower value has a second `index`. From cycle 3 a lookup has the instructions too, also when the client leaves them out.

| Documents | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| 8 | 14% | 11% | −2% |
| 50 | 67% | 72% | 70% |
| 200 | 86–92% | 89–93% | 89–93% |
| 500 | 94–97% | 96–97% | 95–97% |

### Behaviour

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

### Finding the right node

| Id | Cycle 1 | Cycle 2 | Cycle 3 |
|---|---|---|---|
| F1 | Not run | Right node, 1 + 1 calls, 922 tokens | Right node, 1 + 1 calls, 922 tokens |
| F2 | Not run | Right node, 1 + 1 calls, 1,050 tokens | Right node, 1 + 1 calls, 1,050 tokens |
| F3 | Not run | Right node, 1 + 1 calls, 856 tokens | Right node, 1 + 1 calls, 856 tokens |
| F4 | Not run | Right node, 1 + 1 calls, 818 tokens | Right node, 1 + 1 calls, 818 tokens |
| F5 | Not run | Right node, 1 + 1 calls, 914 tokens | Right node, 1 + 1 calls, 914 tokens |
| F6 | Not run | Said that the tree does not cover it, 1 + 0 calls, 624 tokens | Said that the tree does not cover it, 1 + 0 calls, 624 tokens |

Calls are `index` + `navigate`, and the tokens are those of their results together. From cycle 2 each question went to a new subagent of the same model, which was told to use only these two tools, one call per request.

### Writing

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

The three values of W1 to W5 are those of the three writers. W6 to W8 are about the tree of the third. In cycle 3 each writer added the same two nodes below The chloroplast, about carotenoids and phycobilins, and changed no other node. They did not see the instructions of the server, so this is the result of the descriptions and limits of the tools alone.
