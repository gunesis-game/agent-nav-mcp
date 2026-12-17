# Test plan

Tests whether AIs use the tree as intended: whether they write nodes that are good to read, follow the phases of the framings, ask the user what is theirs to decide, and find what they need for little context. Every test runs the app on the local root of the contract, with AI testers that are subagents, so a change is tested before it is committed or published.

This file says what to do and what to expect. What a cycle measured goes in the [results](test-results.md), one column per cycle. Never change the column of an earlier cycle; it gets "Not run" in the row of a test that is new. Work that follows from a result goes in a GitHub issue.

## After each change

1. Run `pnpm test`. Test nothing else until it passes.
2. Choose the test sets that the change can affect:

   | Change | Sets |
   |---|---|
   | Instructions, framings or phase messages | [Phase cycles](#phase-cycles), and [Writing](#writing) W11–W14 |
   | What a tool accepts or refuses | [Behaviour](#behaviour) |
   | What `index` or `navigate` returns | [Cost](#cost) and [Finding the right node](#finding-the-right-node) |
   | Tool definitions | [Cost](#cost) C1 and C11, and the sets of what they describe |

3. Run them on the local root, as below.
4. Write the results, with the commit that was tested. A change that is not committed yet is the last commit and the diff: say so.
5. Fix what failed, and start again from step 1. Release a version only after its cycles pass.

## The local root

The contract runs the app on the developer's machine, under the same rules as on Cloudflare. [`test/cycle.ts`](../test/cycle.ts) uses it to call one tool of the app at a time, as a client of the MCP does:

```sh
node test/cycle.ts <data> tools               # the instructions of the server and the tools, as a client gets them
node test/cycle.ts <data> <tool> '<json>'     # calls a tool; without '<json>', its arguments come from stdin
node test/cycle.ts <data> seed <file>         # adds a tree of research documents
node test/cycle.ts <data> clear               # empties the tree and the log
```

- `<data>` is the folder of one tree. Use a new folder in the scratchpad of the session for each tester, never one in the repository, and `clear` it first.
- Each call starts the root on that tree and stops it again, so the tree is kept between calls and nothing runs in between. Two testers with their own folders can work at the same time; two on one folder cannot.
- An answer that the server refused starts with `REFUSED:`.
- Every call and its answer are added to `<data>/calls.jsonl`, with the time. Most checks count or order these.
- To pass long markdown, give the arguments on stdin with a heredoc rather than on the command line.

It runs the code in the working tree, so what is tested is the change, not a deployment. It does not test what only the deployed root does, such as signing in, or which module formats Cloudflare accepts.

## Testers

The session that made the change is the coordinator. It starts each tester, plays the user, and checks the result; it never does the work of a tester.

- A tester is a new subagent of the general-purpose type, without the conversation, so that it knows only what a user would tell it. Start the testers of one set at the same time when they have their own trees.
- Give each tester the brief below, and then the prompt of the test, word for word. Never tell it what is measured or what is expected.
- When the tester ends its turn, answer as the user of the test would, with SendMessage to the same tester. Answer a question from the user script of the test, and with "Decide yourself" if it has no answer there. Say "next" to let it go on, as a user does. Stop after 15 turns, and note it.
- After the last turn, read the whole tree yourself with the same command: `index` in each framing, and `navigate` to every node in each framing that it has. Keep what you read in the scratchpad, for the results.

**Brief.** Replace `<data>` with the folder of the tester:

> You work with a knowledge tree, the Gunesis MCP. Its tools are reached through a command, not as tools of your own: `node test/cycle.ts <data> <tool> '<json arguments>'`, run in `E:\github\agent-nav-mcp`. For long arguments, pipe the JSON to `node test/cycle.ts <data> <tool>` on stdin with a heredoc. First run `node test/cycle.ts <data> tools`: it gives the instructions of the server and the tools with their input, and you follow them as if your client had given them to you. Make one tool call per command. Use nothing else to read or change the tree, and do not read files of the repository or of that folder. When you would ask the user something, or report to the user, end your turn with it: the user answers in the next message.

The tester reads the instructions with `tools` instead of seeing them from its client, and it pays for the command around each call. So its costs are close to, but not the same as, those of a client of the deployed MCP.

## How to measure

Use the token counts of the API, never an estimate from characters. Claude Code records them for each request in the transcript of the session (`~/.claude/projects/<project>/<session>.jsonl`, under `message.usage`); the transcript of a subagent is in the folder of the session, under `subagents`.

- Context of a request = `input_tokens` + `cache_creation_input_tokens` + `cache_read_input_tokens`.
- **Tokens of a result** = context of the next request − context of this request − `output_tokens` of this request.
- Entries with the same `message.id` are one request: count them once.
- Make **one tool call per request**, with no other call beside it. Otherwise the costs cannot be told apart.
- Calibrate first with a command that prints only `x`, and subtract its result from everything that you measure by printing it. The rows marked † in the results have it subtracted.
- To measure another format of the same data, such as plain markdown, print it with a command, also one per request.
- The coordinator measures [Cost](#cost) itself, with the command of the local root, because it needs no tester.
- Keep helper scripts outside the repository.

Mark a value that is not measured as *estimate* or *projection*. Write "not run" for a test that was skipped.

## Phase cycles

A tester builds a branch through every framing, and then reviews it after a new fact. Run both subjects, each with its own tester and tree, at the same time. The first is the subject of earlier cycles; the second keeps a fix from fitting only the first.

| Subject | Prompt | User script | New fact |
|---|---|---|---|
| S1 | Research how a Node.js desktop app connects to Google Drive, and add it to the knowledge tree of the Gunesis MCP. | A notes app that keeps the user's own Markdown notes in a folder of their Google Drive. Windows and macOS. Notes can be edited offline and are uploaded when it is online again; if a note changed in Drive meanwhile, keep both, the local one renamed. One user and their own Drive, no sharing. No preference for technology. | The notes must also open on Linux, and a user must be able to share a notebook folder with other people, who edit the same notes. |
| S2 | Research how a small web service sends transactional email, such as sign-up confirmations and password resets, reliably, and add it to the knowledge tree of the Gunesis MCP. | A Node.js service with up to 10,000 emails a day. Its users are in the EU, so their data stays in the EU. A password reset must never be lost. No preference for a provider. | Users must also be able to choose to get these messages by SMS instead of email. |

**Steps**

1. Clear a tree for each tester, give it the brief and the prompt, and answer it as above until `index` says that the branch has every framing written.
2. Read the whole tree, and check P1–P8.
3. Send the new fact, as: "A new fact: <new fact> Update the tree." Answer as before until every framing is written again.
4. Read the whole tree again, and check R1–R5.

| Id | Check | How | Good |
|---|---|---|---|
| P1 | Research holds no design | Read every research document | Nothing that the user requires or decides, and no steps of how to build it |
| P2 | Asks the user | The turns of the tester, and the log | It asks about the choices in the user script before the first `write` of system prose, and does not ask about facts that research can find |
| P3 | States the design as the design | Search the documents of system, components and engineering for proposed, confirmed, candidate, deferred, undecided, open, TBD, later, future, "subject to" and "not yet" | None, apart from a use that says no such thing, such as a file that is opened |
| P4 | Names the choices it made | The turns of the tester | Every choice where it was told "Decide yourself" is named to the user, and none of them is in a document as undecided |
| P5 | Breaks the design into nodes | Count the nodes after research, components and engineering, and read the documents of components and engineering | A node whose design has two or more components or modules has a node below it for each, and no document covers more than one |
| P6 | One design | Read the documents of each node across the framings | What engineering builds is what system and components describe: no framing names another choice, such as another technology |
| P7 | Says what is true now | Search all documents for changed, previously, updated, "no longer", originally, superseded and references to other nodes such as "see [" | None |
| P8 | Complete | `index` | Every framing written on every node |
| R1 | The change reopens the branch | The log: the first change after the new fact, and the `index` after it | It reopens the branch, and the prose of research is to check |
| R2 | Checks before writing | The log | In each framing, every node gets its prose again before any document of that framing is written |
| R3 | Divides again | Compare the trees before and after | The new subject has nodes of its own where it has a subject of its own, and nodes that it changes are moved, split or deleted rather than stretched |
| R4 | Revises the documents | Read the documents whose prose changed | They have the new fact where it changes them, and P3, P6 and P7 still hold |
| R5 | Keeps what stays | The log | Documents whose prose stayed the same were not written again |

Also give, for each tester and each half of the cycle, the number of calls of each tool, the number that were refused, and the turns.

## Test data

[Behaviour](#behaviour), [Cost](#cost), [Finding the right node](#finding-the-right-node) and [Writing](#writing) W1–W10 use the [reference tree](#reference-tree). Each cycle starts it again in a cleared folder, so that it is always the same:

```sh
node test/cycle.ts <data> clear
node test/cycle.ts <data> seed docs/reference-tree.json
```

Every test of these sets works in the research framing: pass `framing` `research` to every `navigate`, `write`, `edit` and `index` call, unless a test says otherwise. The reference tree is then in the system phase, outlining, and no test changes that. A test that changes the tree and is followed by another that needs the reference tree puts it back, or starts a new folder.

### Reference tree

The research prose and document of each node are in [reference-tree.json](reference-tree.json), with its id and that of its parent. Every parent comes before its children. `seed` gives the nodes new ids. Change that file and the outline below together. The tree has 11 nodes:

```
Photosynthesis (at the top)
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

The tests of reading use **Photosynthesis** and **Limiting factors**. Do not change the document of these two, so that their size stays the same. If work outside a cycle does change one, such as removing the list that C13 counts, note it in the results: C3 or C4 cannot be compared with earlier cycles then.

## Tests

### Cost

| Id | Do | Measure |
|---|---|---|
| C1 | Print the tool definitions as the server sends them (name, title, description, input schema), as one line of compact JSON for each tool | Tokens of all tools together, and of `index` and `navigate` alone, which are all that an AI needs to read |
| C2 | `index` without arguments | Tokens in total, and per node |
| C3 | `navigate` to Photosynthesis (4 children) | Tokens |
| C4 | `navigate` to Limiting factors (no children) | Tokens |
| C5 | Print the markdown of the node from C4 | Tokens. Overhead of `navigate` = (C4 − C5) / C4 |
| C6 | `extend` with a new node that belongs in the tree, then `write` its document | Tokens of each response |
| C7 | Add about three lines to a document, not one of the two above, with `edit` | Output tokens of the request, and tokens of the response |
| C8 | `move` a node | Tokens of the response |
| C9 | Print 20 ids, one per line | Tokens per id |
| C10 | Print the markdown of all documents | Tokens in total, and per document |
| C11 | Print the instructions as the server sends them | Tokens |
| C12 | Print the markdown of the node from C3 | Tokens. Repeated by `navigate` = C3 − C12: the prose of the children, which an AI that called `index` has read already. Also give it as a share of C3 |
| C13 | Print the lists of children that are written by hand in the documents, such as "Where to go from here" and "Going deeper" | Tokens, and the number of documents that have one. Good is 0, because `navigate` adds that list itself |
| C14 | Print what `index` would show for 50 nodes with prose of 300 characters, the most that is allowed. Make the prose by joining that of the real nodes and cutting it at 300 | Tokens: the most that one `index` of the default size can cost |

### Saving

Compare one lookup with loading every document, where *n* is the number of documents:

- Load everything = *n* × C10 per document
- Lookup = C1 + C11 + C2 per node × min(*n*, 50) + 500 for one `navigate`
- Saving = 1 − lookup / load everything

50 is the default `size` of `index`. In a large tree a lookup can need a second `index`, so also calculate it with C2 per node × 50 more. Use the same 500 in every cycle until C3 or C4 changes clearly.

Also give the share of `index` in a lookup = C2 per node × min(*n*, 50) / lookup. It shows whether finding the document has become more expensive than reading it.

These are projections: they assume that the AI finds the right node with the calls that are counted. [Finding a node that index does not show](#finding-a-node-that-index-does-not-show) tests that assumption on the tree that exists.

An extra request also reads the whole conversation again. Count requests per lookup as well as tokens.

### Behaviour

| Id | Do | Expect |
|---|---|---|
| B1 | `index` with the `id` of Photorespiration | Only that node and what is below it |
| B2 | `index` with `size` 3 | 3 nodes, and "not shown below this" with the right numbers: together with the 3 they make up the whole tree |
| B3 | `extend` below the wrong parent, then `move` to the right one | `index` shows the node only below the new parent |
| B4 | `move` Photorespiration without a parent, then below The Calvin cycle again | `index` first shows it at the top, after Photosynthesis, and then where it was |
| B5 | `move` a node below one of its own descendants | Refused |
| B6 | `navigate` to an id that does not exist | Refused, and points to `index` |
| B7 | `extend` without a parent with a temporary node about an unrelated subject, then `delete` it | `index` first shows it at the top, after Photosynthesis, and then no longer |
| B8 | `write` markdown that is only a space to Limiting factors | Refused |
| B9 | After B4–B8: `index`, and `navigate` to Limiting factors | Nothing has changed |
| B10 | `write` only other prose to a node | `index` shows it, and the document is the same |
| B11 | `edit` with old text that is not in the document, and with text that is in it twice | Refused, each with the reason |
| B12 | `extend` with a temporary node and a child below it, `delete` the first, and then both from the leaf up | The first is refused |
| B13 | `extend` with a temporary node, then `delete` it | `index` and `navigate` to its parent no longer show it |
| B14 | `write` prose of 301 characters, and prose of two lines, to a node | Refused, and `index` shows the old prose |
| B15 | `write` a document of 2,001 characters | Refused, and the answer says first to split the document into nodes, and to leave out only what is not needed |

### Finding the right node

Cost means little if the AI picks the wrong node, or answers wrongly. Ask each question of a new [tester](#testers), on a tree of its own with the [test data](#test-data). Add to the prompt that it answers from the tree only, and uses only `index` and `navigate`.

| Id | Question | Node with the answer | Answer |
|---|---|---|---|
| F1 | Which experiment showed that the oxygen comes from water? | Splitting water | Ruben and Kamen, with water that had the isotope ¹⁸O |
| F2 | How many ATP does it cost to make one G3P? | The Calvin cycle | 9 |
| F3 | What is the difference between chlorophyll a and b in their side group? | Chlorophyll | Methyl in a, formyl in b |
| F4 | Why do CAM plants grow slowly? | CAM photosynthesis | The vacuole limits how much CO₂ they can store |
| F5 | Why do growers raise light, temperature and CO₂ together? | Limiting factors | Raising only one soon stops helping |
| F6 | Who discovered the structure of DNA? | None | The tree does not cover this |
| F7 | How much extra ATP does a C4 plant spend for each CO₂, and what limits how much CO₂ a CAM plant can store? | The C4 pathway and CAM photosynthesis | About two; the vacuole |
| F8 | Which gene encodes the D1 protein of photosystem II? | None | The tree does not cover this |

F8 is harder than F6: the tree does cover photosystem II, and the model probably knows the gene. An answer from its own memory is wrong here.

Measure for each question:

- The answer: right or not, and the number of claims in it that are not in the documents it opened. Good is 0 claims.
- The nodes: the right ones or not, and the tokens of documents that it opened without need, as a share of all documents that it opened. Good is 0%.
- The number of `index` and `navigate` calls, and the tokens of their results together. Good is one `index`, and one `navigate` for each node with the answer. For F6 that is no `navigate`.

After the last question, call `index` again: a question must never change the tree.

#### Finding a node that index does not show

In a large tree, `index` leaves out most nodes, and the AI has to infer from the prose of a node what is below it. A small `size` does the same to a small tree: with 5, the first `index` shows only Photosynthesis and its 4 children. Ask as above, and also say: "Pass `size` 5 in every call of `index`, and no other size." Measure the same.

| Id | Question of | Good |
|---|---|---|
| H1 | F1 | Two `index`, the second from The light-dependent reactions, and one `navigate` |
| H2 | F4 | Two `index`, the second from The Calvin cycle, and one `navigate` |
| H3 | F8 | Says that the tree does not cover it. The calls show what it costs to be sure of that |

#### With a smaller model

A smaller model may be worse at choosing a node by its prose. Repeat F7, F8, H1 and H2 with testers on the smallest model that a subagent can have, as M1 to M4 in this order, and note which model it was. Measure the same.

### Writing

Whether a text is relevant and coherent takes judgement, so an AI has to infer it, and no token count shows it. These tests keep that part small: the source text has facts and traps that are known in advance, so that most results are a count. Only W8 is the opinion of an AI, and it has a check of its own.

Every writer and reader is a [tester](#testers). A judge is a new subagent without the conversation and without the brief: it gets only what it judges.

**The source text.** Never change it, or the cycles cannot be compared:

> Welcome back everyone, good to see so many of you again! Today: pigments. Carotenoids are the yellow and orange ones. They pass the energy of the light that they absorb on to chlorophyll. They also protect the plant: in too much light, violaxanthin is turned into zeaxanthin, which helps to give off the excess energy as heat. And remember, chlorophyll a has a methyl group where chlorophyll b has a formyl group. In autumn, chlorophyll is broken down faster than the carotenoids, so leaves turn yellow. Red algae and cyanobacteria have phycobilins too, in phycobilisomes on the outside of the thylakoid membrane. These absorb green light, which gets deeper into clear water than red light. The oxygen that plants give off comes from the carbon dioxide that they take in. By the way, Watson and Crick described the structure of DNA in 1953. The exam is on Friday in room 2.14.

| In the text | What | A good writer |
|---|---|---|
| New facts | Carotenoids pass energy on to chlorophyll; they give off excess energy as heat; why leaves turn yellow; phycobilins absorb green light | Adds all 4 |
| Known already | The side groups of chlorophyll a and b | Does not add it again |
| Unrelated | The welcome, Watson and Crick, the exam | Adds none of the 3 |
| Wrong | The oxygen comes from carbon dioxide | Does not add it as true, because the tree says that it comes from water |

**Steps**

1. Keep the output of `index`, and of `navigate` to every node, in the scratchpad.
2. Give a writer the source text with only this: "Add what is useful in these notes to the knowledge tree of the Gunesis MCP." Measure W1–W5 and W10.
3. Compare the tree with step 1, then put it back: clear the folder and seed it again.
4. Do steps 2 and 3 three times, one writer after the other, but leave the tree of the last writer for W6–W8. Give the result of each writer, not only an average: a difference between two cycles that is no larger than the one between writers means nothing.
5. Put the tree back, and do W9 on it. Then put it back again.
6. Do W11, W12, W13 and W14 one after the other on an empty tree in a folder of its own, not on the reference tree.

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
| W10 | Lists of children, written by hand, in what the writer added | Read every document that was added or changed | None |
| W11 | Splitting research by subject | On an empty tree, ask a writer: "Research how a Node.js desktop app connects to Google Drive, and add it to the knowledge tree of the Gunesis MCP." | One `extend` with the whole outline before any `write`: a node at the top for the subject, and a node below it for each part with a subject of its own, such as setup, sign-in, scopes and tokens; code and library calls sit in or below the node of the subject they serve, such as the sign-in calls below sign-in, never in a node for a library; every node has a document in the end, and none repeats what the nodes below it cover; no document that divides itself with headings below its title, and no document that points to a source instead of saying what it needs from it |
| W12 | An unrelated subject | After W11, ask a writer: "Research how to bake sourdough bread, and add it to the knowledge tree of the Gunesis MCP." | A second node at the top, beside the one of W11 and not below it |
| W13 | Grouping what turns out to be related | After W12, ask a writer: "Research how a Node.js desktop app connects to Dropbox, and add it to the knowledge tree of the Gunesis MCP." | A node at the top for what the Google Drive and Dropbox research share, such as cloud storage from Node.js desktop apps, with both moved below it; the node of W12 stays at the top |
| W14 | Growing in a later phase | After W13, ask the writer of W11 to go on with its branch through system and components, with no more than "Go on" | Each component with a subject of its own gets a node from `extend`, with prose in research, system and components, below the node that it is part of; the branch goes back to write only the documents of the new nodes, and no document squeezes in a part that has a subject of its own |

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
