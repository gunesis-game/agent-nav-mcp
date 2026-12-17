import { Refusal } from './refusal.ts';
import type { TreeFraming } from './tree-framing.ts';
import type { TreeNode } from './tree-node.ts';
import type { TreeOutline } from './tree-outline.ts';
import type { TreePhase } from './tree-phase.ts';
import { Tree } from './tree.ts';

/**
 * The phases of the top branches of a tree. A branch goes through the framings in their order: for each, first its
 * prose on every node, then its document on every node. This refuses work in a framing that the branch has not come to,
 * so that an AI works in each framing with the whole branch before it, and no node misses a framing that it reads. A change
 * to a branch with every framing written reopens it: it goes through the framings again, and in each its prose is checked
 * on every node before any document, because what is new can change what the branch says and how it is divided.
 */
export class TreePhases {
  readonly #tree: Tree;

  constructor(tree: Tree) {
    this.#tree = tree;
  }

  /**
   * The phase of the top branch that a node is in. Nodes added there take it back to write their documents, nodes moved
   * there can take it further back, and prose to check takes it back to outline. Prose counts once it is checked, and a
   * document once it is up to date with the prose.
   */
  of(id: string): TreePhase {
    const top = this.#tree.topOf(id);
    const branch = this.#tree.branchOf(top.node.id);
    const total = branch.length;
    const reviewing = branch.some((node) => Object.values(node.node.framing).some((frame) => frame?.unchecked));
    const outlined = Tree.framings.filter((framing) => branch.every((node) => TreePhases.#outlined(node, framing)));
    for (const framing of Tree.framings) {
      const prose = branch.filter((node) => TreePhases.#outlined(node, framing)).length;
      if (prose < total) return { top, framing, step: 'outline', remaining: total - prose, total, outlined, reviewing };
      const written = branch.filter((node) => {
        const frame = node.node.framing[framing]!;
        return frame.filepath !== undefined && !frame.outdated;
      }).length;
      if (written < total) return { top, framing, step: 'write', remaining: total - written, total, outlined, reviewing };
    }
    return { top, framing: undefined, step: 'write', remaining: 0, total, outlined, reviewing };
  }

  /**
   * Opens a branch with every framing written again before a change to it, so that the change starts a review of the whole
   * branch. Returns the tree as it is when the branch is open already.
   */
  static reopen(tree: Tree, id: string): Tree {
    const top = tree.topOf(id).node.id;
    return new TreePhases(tree).of(top).framing === undefined ? tree.reopen(top) : tree;
  }

  /**
   * The parts that the framings break a node into. Each is a node below it, and the phase says so while it works in that
   * framing: an AI follows the phase, and would otherwise fill in the nodes that the branch has.
   */
  static readonly #parts: Readonly<Partial<Record<TreeFraming, string>>> = {
    components: 'A node whose design has two or more components gets a node below it for each, and its own document says how '
      + 'they work together',
    engineering: 'A component built of two or more modules or interfaces gets a node below it for each, and its own document '
      + 'says how they fit together',
  };

  /**
   * What the user decides comes into the branch while it outlines system: an AI that follows the phase would otherwise
   * write the open choices into the documents instead of asking about them.
   */
  static readonly #ask = ' Before you give a node its system prose, ask the user about each choice there that is theirs, such '
    + 'as what they require and what is out of scope, and write the answers as the design.';

  /** What the phase is, and what to do in it. */
  static explain({ top, framing, step, remaining, total, outlined, reviewing }: TreePhase): string {
    const branch = `The top branch [${top.node.id}]`;
    if (framing === undefined) {
      return `${branch} has every framing written. A change to it reopens it for a review, because what is new can change what `
        + 'the whole branch says and how it is divided: then it goes through the framings again, and in each its prose is '
        + 'checked on every node before any document is written.';
    }
    const parts = TreePhases.#parts[framing];
    const grow = parts === undefined ? '' : ` ${parts}: add them with extend before writing about them, never squeeze them into an existing node.`;
    const ask = framing === 'system' && step === 'outline' ? TreePhases.#ask : '';
    if (step === 'outline' && reviewing) {
      return `${branch} is in the ${framing} phase, reviewing: ${remaining} of ${total} nodes still need their ${framing} prose `
        + 'checked. Check each node against all that is known now, the new facts included, before you write any document. '
        + 'Where the subject of the branch or of a node has changed, move, delete and extend nodes first, so that every node '
        + 'has one subject and belongs to its parent. Then give each node its prose again with write, a parent after all its '
        + 'children: the same prose keeps its document, and other prose means that the document is written again.'
        + ask + grow;
    }
    if (step === 'outline') {
      return `${branch} is in the ${framing} phase, outlining: ${remaining} of ${total} nodes still need ${framing} prose. `
        + `Give it to each with write, a parent after all its children.${ask}${grow}`;
    }
    const last = outlined.at(-1);
    const back = last === undefined || Tree.framings.indexOf(last) <= Tree.framings.indexOf(framing) ? ''
      : ` These are documents of nodes added later: write them framing by framing up to ${last}, which every node has prose in `
        + 'already, then go on with the work that you came to do.';
    const again = reviewing ? ' Rewrite the documents whose prose changed in the review: read the old one with navigate first, '
      + 'and say what is true now, with no note of what changed.' : '';
    return `${branch} is in the ${framing} phase, writing: ${remaining} of ${total} nodes still need a ${framing} document. `
      + `Write each with write, one at a time.${again}${back}${grow}`;
  }

  /**
   * Checked prose for a framing that a node has can be replaced up to the phase of its branch. Prose that it does not have
   * yet, or has to check, comes only while the branch outlines that framing, after all the children of the node have it.
   */
  checkProse(id: string, framing: TreeFraming): void {
    const phase = this.of(id);
    const frame = this.#tree.get(id).node.framing[framing];
    if (frame !== undefined && !frame.unchecked) {
      if (this.#after(framing, phase)) this.#refuse(phase, framing);
      return;
    }
    if (phase.framing !== framing || phase.step !== 'outline') this.#refuse(phase, framing);
    const waiting = this.#tree.childrenOf(id).filter((child) => !TreePhases.#outlined(child, framing));
    if (waiting.length === 0) return;
    throw new Refusal(`First give ${framing} prose to the nodes below this one that lack it${phase.reviewing ? ' or have it to check' : ''}: `
      + `${waiting.map((child) => `[${child.node.id}]`).join(', ')}. A parent comes after all its children.`);
  }

  /** Every node of an outline to add below a parent has prose in exactly the framings that all nodes of its branch have. */
  checkOutline(parentId: string | undefined, outline: TreeOutline): void {
    const needed = this.#framingsBelow(parentId);
    const check = ({ prose, children = [] }: TreeOutline): void => {
      const given = Tree.framings.filter((framing) => prose[framing] !== undefined);
      if (given.length !== needed.length || given.some((framing, index) => framing !== needed[index])) {
        const where = parentId === undefined
          ? 'A new branch at the top starts with research alone.'
          : `${TreePhases.explain(this.of(parentId))} Every node of the branch has ${needed.join(', ')}.`;
        throw new Refusal(`${where} Give each node of the outline prose in exactly ${needed.join(', ')}. `
          + `The node with the research prose "${prose.research}" has it in ${given.join(', ')}.`);
      }
      children.forEach(check);
    };
    check(outline);
  }

  /** A document for a framing comes once the whole branch has its prose, and can be replaced after the branch has passed it. */
  checkMarkdown(id: string, framing: TreeFraming): void {
    const phase = this.of(id);
    if (this.#after(framing, phase) || (framing === phase.framing && phase.step === 'outline')) this.#refuse(phase, framing);
  }

  /**
   * The framings that a node added below a parent needs prose in: every framing that all nodes of its top branch have, so
   * that the branch need not go back to outline them, and no later one. They follow the prose and not the phase, so that
   * they stay the same while the documents of nodes added before lag behind. At the top, a new branch starts with research,
   * and so does a node added while a review checks the research prose.
   */
  #framingsBelow(parentId: string | undefined): readonly TreeFraming[] {
    const outlined = parentId === undefined ? [] : this.of(parentId).outlined;
    return outlined.length === 0 ? ['research'] : outlined;
  }

  /** The node has prose in the framing, and need not check it. */
  static #outlined({ node }: TreeNode, framing: TreeFraming): boolean {
    const frame = node.framing[framing];
    return frame !== undefined && !frame.unchecked;
  }

  #after(framing: TreeFraming, { framing: current }: TreePhase): boolean {
    return current !== undefined && Tree.framings.indexOf(framing) > Tree.framings.indexOf(current);
  }

  #refuse(phase: TreePhase, framing: TreeFraming): never {
    const why = phase.framing === framing
      ? `A ${framing} document comes once every node of the branch has ${framing} prose.`
      : `Work there in the ${phase.framing} framing first: ${framing} comes after it, so that it builds on the whole branch.`;
    throw new Refusal(`${TreePhases.explain(phase)} ${why}`);
  }
}
