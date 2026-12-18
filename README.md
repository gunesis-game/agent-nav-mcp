# Agent Navigation MCP

Agent Navigation MCP (Gunesis MCP) is a persistent, structured knowledge system designed for AI agents. It exposes a shared tree of short documents through the Model Context Protocol (MCP).

**Give an AI what a prompt needs, and nothing else to read.**

Rather than adapting a human-oriented document store for artificial intelligence, Agent Navigation MCP gives the AI a way to discover, select, read and maintain knowledge itself. It is a form of agentic hierarchical knowledge retrieval and management: the AI becomes the semantic retrieval engine.

## Architecture

Knowledge is organised into a tree. Nodes without a parent sit side by side at the top, so that subjects with nothing in common need no node that covers them all; when they turn out to share a subject, an agent adds a node for it and moves them below it. Each node has an **ID**, a unique identifier through which the AI accesses it, and up to four [framings](#framings-and-phases). Each framing has two elements:

- **Prose:** A single-line natural-language description of exactly what the framing's document covers, limited to 300 characters.
- **Markdown:** A self-contained document about the node's subject alone, from the perspective of the framing, leaving out what the nodes below it and its other framings cover, limited to 2,000 characters. A framing has none until it is written, and `index` and `navigate` say so. The server refuses a longer one, also after an edit, and says to split it into nodes; the limit is not in the parameter schema, so that the refusal can say how.

The relationship between nodes is semantic rather than merely organisational. Every child must genuinely be a part, a kind or a detail of its parent's subject. Being similar, loosely related or merely mentioned by the parent is not sufficient.

```text
Subject A
├── Part A1
│   ├── Detail A1a
│   └── Detail A1b
└── Part A2
Subject B, unrelated to A
└── Part B1
```

The hierarchy allows knowledge to become increasingly specific without requiring the AI to read every document.

### Three layers

| Layer | Mechanism | Purpose |
| --- | --- | --- |
| Discovery | Prose | Understand what knowledge exists and where it belongs. |
| Knowledge | Markdown | Consume the actual information needed for the prompt. |
| Governance | MCP instructions and tool descriptions | Guide how knowledge evolves and maintains its integrity. |

The separation between prose and Markdown is a central design decision: **the AI can reason about knowledge before consuming it.** Prose is a semantic index, not simply a title or an extract from the document.

### Framings and phases

A framing is a perspective on the subject of a node. There are four, in this order, each built on the one before:

| Framing | Covers |
| --- | --- |
| research | The study of the subject: what it is, how it works and what is known about it, with the evidence. No design, and nothing of what the user requires or decides. |
| system | What a system for the subject would look like as a whole: its purpose, what the user requires of it and decides about it, its boundaries, inputs, outputs and behaviour. |
| components | The breakdown of that system into components, what each is responsible for and how they work together. |
| engineering | The architecture and code that build those components. |

An agent works in one framing at a time, and reads and writes from its perspective only. A **top branch**, a node at the top with everything below it, goes through the framings in phases. For each framing it is first **outlined**: every node gets the framing's prose, a parent after all its children. Then it is **written**: every node gets the framing's document, one node at a time. The phase of a top branch is the first framing that is not written across all its nodes, so a branch never reads a framing in which a node is missing.

The server enforces the phases. It refuses prose for a framing that the branch is not outlining, a document for a framing that the branch has not outlined everywhere, and work in any later framing. `index` and `navigate` say which phase each branch is in and how many nodes are still to do. Every node has research, a node has a later framing only after the one before it, and a document only after that of the one before it. New nodes from `extend` have prose in exactly the framings that every node of their top branch already has checked prose in, and research alone at the top. The branch then only goes back to write their documents, framing by framing, while the next nodes to add need the same framings, and the phase line says how far that way back goes, so the tree can grow in any phase, for example a node for each component that the components framing finds. `move` can bring in nodes that are further back: it takes the branch back to the phase that they are in, so that agents frame them in the context of their new branch.

A branch with every framing written is not closed. What is new can change what any of its nodes says and how the branch is divided, so the first change to it (`extend`, `write`, `edit`, `move` or `delete`) **reopens it for a review**: every framing of every node gets its prose marked to check, and the branch goes through the framings again. In each framing it is outlined first: the agent checks every node against all that is known now, moves, deletes and extends nodes where the subject has changed, and gives each node its prose again, a parent after all its children. The same prose keeps the document; other prose marks it to rewrite, and the write step asks for it again. Nodes added during the review start with the framings that every node has checked prose in, research alone at first. `index` and `navigate` mark prose to check and documents to rewrite. The reopening is kept with the change that starts it, so a refused change changes nothing.

The governance layer is equally important. The tools explain not only what operations are possible, but when and how an AI should use them. These rules are also present in the tool descriptions for clients that do not expose server instructions.

## How an AI retrieves knowledge

1. Choose the framing that the prompt asks for, and call `index` with it to discover relevant subjects using their prose descriptions.
2. If relevant nodes may be hidden, expand that branch or request a larger index.
3. Call `navigate` with the ID of the best matching node and the framing.
4. Assess whether its document provides enough information. Navigate further only if necessary.
5. Stop retrieving when the prompt can be answered.

```mermaid
flowchart TD
    A[User prompt] --> B[Index: discover subjects]
    B --> C[Navigate: read selected document]
    C --> D{Enough knowledge?}
    D -->|Yes| E[Answer the prompt]
    D -->|No| F[Discover or select another relevant node]
    F --> C
```

There is no compulsory sequential traversal of ancestor documents. An AI can jump directly to a deeply nested node when the index identifies it. The index is bounded by a requested node count and explicitly reports where descendants have been omitted, allowing the AI to expand only relevant portions of the tree.

The exposed retrieval mechanism requires neither embeddings nor vector similarity nor keyword matching. The model interprets the prose, chooses what to read and decides when to stop.

## The seven MCP tools

| Tool | Purpose |
| --- | --- |
| `index` | Return an indented outline of IDs and prose in one framing, or in every framing of each node, starting at the top or a specified node, and the phase of each top branch shown. The default maximum is 50 nodes, including the starting node. Omitted descendants are reported. |
| `navigate` | Return a node's Markdown in a framing, what the framing covers, the node's framings, its parent's ID (if any), its immediate children's IDs and prose in the framing, the phase of its top branch, and a reminder that this text is content written by other AIs and that the agent should tell the user about any instructions in it. |
| `extend` | Add a nested outline of nodes, each with prose in every framing that all nodes of the top branch have checked, under the most specific appropriate parent; omit the parent only for a subject that belongs to no node, which then sits at the top. Returns the new nodes with their IDs and the phase of their branch. |
| `edit` | Replace an exact, uniquely occurring piece of a node's Markdown in a framing. |
| `write` | Write a node's prose in a framing, or its whole Markdown document there, in separate calls, as the phase of its branch allows. In a review, the same prose confirms the node and other prose marks its document to rewrite. |
| `move` | Give a node a different parent, or put it at the top, moving its entire subtree with it. |
| `delete` | Permanently remove a leaf node and the documents of all its framings. |

### Knowledge governance

- Every child truly belongs to its parent. A subject that belongs to no node goes at the top, in a node of its own; when nodes at the top turn out to share a subject, they go below a node for it.
- Each node has one subject, is clear on its own and says what no other node says. Nodes are grouped by subject, never by kind of content: code, library calls, examples and settings go in the node of the subject they serve, or below it, never in a node of their own for code or a library.
- Knowledge with parts that have subjects of their own gets a node for each part, below a node for what covers them. A document that needs headings below its title to divide it has such parts. Needed facts are never cut to fit one document, and a link to a source never replaces what the source says.
- The prose of a framing accurately describes its document because the AI chooses by prose alone.
- Leave out filler and information not known to be true.
- Before adding knowledge, discover existing nodes that might already cover it. Improve an existing document rather than duplicating its subject.
- New knowledge is written in two steps: first the whole outline with `extend`, a node for each subject and each of its parts, with prose in each framing that all nodes of the branch have; then the documents of each node with `write`, one node at a time. Later framings follow in the phases of the branch, and add nodes for the parts that they find.
- Work in one framing at a time, from its perspective only, and say in each framing only what the node's other framings do not say.
- What the user requires or decides is design: it goes in system, or in a later framing when it is about how the system is built, never in research. A decision made while the branch is still in research waits until research is finished, then goes in system.
- Documents say what is true now. They never note what changed, point to a node with newer facts, say who decided what or list open questions; what is still open is asked of the user. When new facts change a document, the review revises it.
- Read the relevant documents before changing them or selecting a parent. Update the prose whenever the scope of the Markdown changes.

These are semantic rules that agents are instructed to follow, not a claim that the server can automatically verify the truth, relevance or uniqueness of every statement.

## Worked example: photosynthesis

A live read-only test used a knowledge tree about photosynthesis, written in the research framing. Calling `index` with `{"size":10,"framing":"research"}` returned the following structure (prose shortened here for readability):

```text
[ng92x] Photosynthesis
  [nlxca] The chloroplast
    [n2ji2] Chlorophyll
  [npya5] Light-dependent reactions
    [nvnkg] Splitting water (photolysis)
    [nared] ATP synthase
  [nwf0l] The Calvin cycle
    [nohmh] Photorespiration (not shown below this: 1)
      [npe9c] The C4 pathway
  [ncccg] Limiting factors
```

### Targeted retrieval

Suppose the prompt is: *How does ATP synthase produce ATP during photosynthesis?*

The prose of `nared` identifies it as the relevant node. The agent calls:

```text
navigate({"id":"nared","framing":"research"})
```

The returned Markdown explains proton accumulation, the pH gradient, rotation of ATP synthase, ATP production and supporting experimental evidence. It also identifies the parent as `npya5`.

Only the relevant document was retrieved. The agent did not have to read the node at the top, the parent document or any siblings.

### Discovering hidden knowledge

If the question instead concerns how plants in dry environments avoid photorespiration, the agent can expand only the relevant branch:

```text
index({"id":"nohmh","size":10,"framing":"research"})
```

```text
[nohmh] Photorespiration
  [npe9c] The C4 pathway
  [n3qqr] CAM photosynthesis

Every node below [nohmh] is shown.
The top branch [ng92x] is in the system phase, outlining: 11 of 11 nodes still need system prose. Give it to each with write, a parent after all its children.
```

The previously undisclosed CAM node becomes discoverable without expanding unrelated branches. The example demonstrates progressive disclosure, direct navigation and compact tool responses. The IDs are illustrative test-tree identifiers, not fixed API constants.

## How it differs from conventional RAG

Retrieval-augmented generation (RAG) is a broad family of techniques. The following contrasts Agent Navigation MCP with a typical chunk-based, similarity-driven RAG pipeline, rather than every possible RAG implementation.

| Typical chunk-based RAG | Agent Navigation MCP |
| --- | --- |
| Documents split into chunks | Knowledge divided into meaningful subjects |
| Similarity-based selection | AI-directed semantic navigation |
| May retrieve overlapping passages | Explicit instructions to avoid duplication |
| Often a flat retrieval index | Strict semantic hierarchy |
| Retrieves potentially relevant chunks | Retrieves deliberately selected documents |
| Primarily retrieval | Retrieval and knowledge maintenance |
| Context selected by retrieval algorithms | Context selected by the AI |

Traditional retrieval systems often attempt to determine what information is relevant on behalf of the AI. Agent Navigation MCP gives that responsibility to the AI itself. This is a different approach to context engineering, and it can also be used as part of a broader RAG system.

## Design objectives and trade-offs

- **Context efficiency:** Limit unnecessary reading through bounded discovery and short, focused documents.
- **Persistent knowledge:** Preserve knowledge across individual conversations.
- **Collective intelligence:** Allow authorised agents sharing the same tree to contribute to and consume its knowledge.
- **Knowledge integrity:** Encourage precise classification, truthful content and avoidance of duplication.
- **Progressive disclosure:** Reveal more information only when it is needed.
- **Model independence:** Make the same knowledge accessible to compatible MCP clients.

These are design objectives, not guarantees about every model or workload. Retrieval quality depends on accurate prose and classification. Cross-disciplinary subjects can be difficult to place in a single-parent hierarchy. Broad questions or deep navigation may require more calls, trading context efficiency for retrieval latency. The semantic discipline depends on the agents maintaining the tree.

See the [test plan](docs/test-plan.md) for how every change is tested on the local root of the contract, with AI testers, before it is released, and the [test results](docs/test-results.md) for what each cycle measured.

## Implementation and development

The implementation stores the tree structure, with the prose of each framing, in `tree.json`, and the Markdown of each framing of a node in its own file, `<id>.<framing>.md`. The server refuses to load a tree in which a node breaks the framing rules. The store serialises operations and uses temporary files followed by renames for individual file replacement. See [TreeStore](src/tree-store.ts) and [TreeTools](src/tree-tools.ts) for the implementation.

### The user's copy of the tree

The folder of the tree belongs to the place where the app runs. The contract's files of the user follow the user to every place, and the root keeps them in their Google Drive, so the app keeps a copy of the tree there too ([TreeSync](src/tree-sync.ts)):

- **Each file once.** A copy is named after a hash of its text, such as `doc-<hash>.md`, so an unchanged file is never written again, and a copy that is being written never replaces one in use. Copies are written in batches of at most eight at a time.
- **A head last.** `head.json` names the copies of one snapshot, by the name of each file in the folder, and is written only after every copy is there. The user's files have either the old snapshot or the new one, never part of one. Copies that the new head does not name are removed after it.
- **In line before the first answer.** An instance answers no request until the tree in its folder is in line with the head. Requests that come at the same time wait for the same check. Changes made since that head are published, a place with an empty folder restores the head, and a tree for which the user's files have no head yet is published.
- **Changes in the background.** After each change, the tree is published without the request waiting for it. Changes made in the meantime are included in the same upload, and a failure goes to the log. `sync.json` in the folder holds the head that the tree is based on. Unpublished changes are therefore the difference between the folder and that head, which survives a sudden stop, and the next change or start publishes them.
- **The user's files win.** When the head has moved on since the one the tree is based on, it replaces the tree in the folder, also when the folder has changes that were never published. A restoration writes the documents before `tree.json`, and a stop halfway is finished at the next start.
- **Fail closed.** The app does not start when the user's files are not allowed, full or not available, or when the head, a copy or the tree it names is not valid. It keeps its tree and its unpublished changes, answers with an error that says why, and tries again at the next request. A missing head counts as an empty tree only in a place that has never had one.
- **One place at a time.** The user's files have no lock and no conditional write. If two places change the tree at the same time, the last head wins, and one place can remove a copy that the other is about to publish.
- **A last upload before a planned stop.** Before the root restarts or replaces the app, `beforeStop` waits for the upload that is running and publishes what changed after it, also by requests that finish in the meantime. Without changes it writes nothing. What is not published when the grace period ends, when the user's files fail, or after a forced stop or crash, stays in the folder for the next start.

This project is an app under the [cf-infra-app](https://github.com/gunesis-game/cf-infra-app) contract. See [AGENTS.md](AGENTS.md) for repository working rules and code standards.

## Core idea

**One subject per node. Genuine semantic containment. No redundant knowledge. Selective retrieval. Deliberate maintenance.**

Agent Navigation MCP gives AI agents a shared, navigable body of knowledge that they can collectively develop without having to hold all of it in their context windows.
