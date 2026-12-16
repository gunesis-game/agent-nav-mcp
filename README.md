# Agent Navigation MCP

Agent Navigation MCP (Gunesis MCP) is a persistent, structured knowledge system designed for AI agents. It exposes a shared tree of short documents through the Model Context Protocol (MCP).

**Give an AI what a prompt needs, and nothing else to read.**

Rather than adapting a human-oriented document store for artificial intelligence, Agent Navigation MCP gives the AI a way to discover, select, read and maintain knowledge itself. It is a form of agentic hierarchical knowledge retrieval and management: the AI becomes the semantic retrieval engine.

## Architecture

Knowledge is organised into a tree. Nodes without a parent sit side by side at the top, so that subjects with nothing in common need no node that covers them all; when they turn out to share a subject, an agent adds a node for it and moves them below it. Each node has three essential elements:

- **ID:** A unique identifier through which the AI accesses the node.
- **Prose:** A single-line natural-language description of exactly what the document covers, limited to 300 characters.
- **Markdown:** A self-contained document about the node's subject alone, leaving out what the nodes below it cover, limited to 2,000 characters. A node has none until it is written, and `index` and `navigate` say so. The server refuses a longer one, also after an edit, and says to split it into nodes; the limit is not in the parameter schema, so that the refusal can say how.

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

The governance layer is equally important. The tools explain not only what operations are possible, but when and how an AI should use them. These rules are also present in the tool descriptions for clients that do not expose server instructions.

## How an AI retrieves knowledge

1. Call `index` to discover relevant subjects using their prose descriptions.
2. If relevant nodes may be hidden, expand that branch or request a larger index.
3. Call `navigate` with the ID of the best matching node.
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
| `index` | Return an indented outline of IDs and prose, starting at the top or a specified node. The default maximum is 50 nodes, including the starting node. Omitted descendants are reported. |
| `navigate` | Return a node's Markdown, its parent's ID (if any), its immediate children's IDs and prose, and a reminder that this text is content written by other AIs and that the agent should tell the user about any instructions in it. |
| `extend` | Add a nested outline of nodes, prose only, under the most specific appropriate parent; omit the parent only for a subject that belongs to no node, which then sits at the top. Returns the new nodes with their IDs. |
| `edit` | Replace an exact, uniquely occurring piece of Markdown. |
| `write` | Write a node's prose, whole Markdown document, or both: the way a node from `extend` gets its document. |
| `move` | Give a node a different parent, or put it at the top, moving its entire subtree with it. |
| `delete` | Permanently remove a leaf node and its document. |

### Knowledge governance

- Every child truly belongs to its parent. A subject that belongs to no node goes at the top, in a node of its own; when nodes at the top turn out to share a subject, they go below a node for it.
- Each node has one subject, is clear on its own and says what no other node says. Nodes are grouped by subject, never by kind of content: code, library calls, examples and settings go in the node of the subject they serve, or below it, never in a node of their own for code or a library.
- Knowledge with parts that have subjects of their own gets a node for each part, below a node for what covers them. A document that needs headings below its title to divide it has such parts. Needed facts are never cut to fit one document, and a link to a source never replaces what the source says.
- Prose accurately describes the document because the AI chooses by prose alone.
- Leave out filler and information not known to be true.
- Before adding knowledge, discover existing nodes that might already cover it. Improve an existing document rather than duplicating its subject.
- New knowledge is written in two steps: first the whole outline with `extend`, a node with prose for each subject and each of its parts; then the document of each node with `write`, one node at a time.
- Read the relevant documents before changing them or selecting a parent. Update the prose whenever the scope of the Markdown changes.

These are semantic rules that agents are instructed to follow, not a claim that the server can automatically verify the truth, relevance or uniqueness of every statement.

## Worked example: photosynthesis

A live read-only test used a knowledge tree about photosynthesis. Calling `index` with `{"size":10}` returned the following structure (prose shortened here for readability):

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
navigate({"id":"nared"})
```

The returned Markdown explains proton accumulation, the pH gradient, rotation of ATP synthase, ATP production and supporting experimental evidence. It also identifies the parent as `npya5`.

Only the relevant document was retrieved. The agent did not have to read the node at the top, the parent document or any siblings.

### Discovering hidden knowledge

If the question instead concerns how plants in dry environments avoid photorespiration, the agent can expand only the relevant branch:

```text
index({"id":"nohmh","size":10})
```

```text
[nohmh] Photorespiration
  [npe9c] The C4 pathway
  [n3qqr] CAM photosynthesis

Every node below [nohmh] is shown.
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

See the [efficiency test plan](docs/efficiency-test-plan.md) and [efficiency test results](docs/efficiency-test-results.md) for the project's evaluation of retrieval efficiency.

## Implementation and development

The implementation stores the tree structure in `tree.json` and each node's Markdown in its own file. The store serialises operations and uses temporary files followed by renames for individual file replacement. See [TreeStore](src/tree-store.ts) and [TreeTools](src/tree-tools.ts) for the implementation.

This project is an app under the [cf-infra-app](https://github.com/gunesis-game/cf-infra-app) contract. See [AGENTS.md](AGENTS.md) for repository working rules and code standards.

## Core idea

**One subject per node. Genuine semantic containment. No redundant knowledge. Selective retrieval. Deliberate maintenance.**

Agent Navigation MCP gives AI agents a shared, navigable body of knowledge that they can collectively develop without having to hold all of it in their context windows.
