import { Refusal } from './refusal.ts';
import type { TreeFraming } from './tree-framing.ts';
import type { TreeOutline } from './tree-outline.ts';
import type { TreePhase } from './tree-phase.ts';
import { Tree } from './tree.ts';

/**
 * The phases of the top branches of a tree. A branch goes through the framings in their order: for each, first its
 * prose on every node, then its document on every node. This refuses work in a framing that the branch has not come to,
 * so that an AI works in each framing with the whole branch before it, and no node misses a framing that it reads.
 */
export class TreePhases {
  readonly #tree: Tree;

  constructor(tree: Tree) {
    this.#tree = tree;
  }

  /** The phase of the top branch that a node is in. Nodes added there take it back to write their documents, and nodes moved there can take it further back. */
  of(id: string): TreePhase {
    const top = this.#tree.topOf(id);
    const branch = this.#tree.branchOf(top.node.id);
    const total = branch.length;
    const outlined = Tree.framings.filter((framing) => branch.every((node) => node.node.framing[framing] !== undefined));
    for (const framing of Tree.framings) {
      const prose = branch.filter((node) => node.node.framing[framing] !== undefined).length;
      if (prose < total) return { top, framing, step: 'outline', remaining: total - prose, total, outlined };
      const written = branch.filter((node) => node.node.framing[framing]?.filepath !== undefined).length;
      if (written < total) return { top, framing, step: 'write', remaining: total - written, total, outlined };
    }
    return { top, framing: undefined, step: 'write', remaining: 0, total, outlined };
  }

  /**
   * The parts that the framings break a node into. Each with a subject of its own is a node below it, and the phase says so
   * while it works in that framing: an AI follows the phase, and would otherwise fill in the nodes that the branch has.
   */
  static readonly #parts: Readonly<Partial<Record<TreeFraming, string>>> = {
    components: 'Each component with a subject of its own is a node below the one it is part of',
    engineering: 'Each module or interface with a subject of its own is a node below the component it builds',
  };

  /** What the phase is, and what to do in it. */
  static explain({ top, framing, step, remaining, total, outlined }: TreePhase): string {
    const branch = `The top branch [${top.node.id}]`;
    if (framing === undefined) return `${branch} has every framing written.`;
    const parts = TreePhases.#parts[framing];
    const grow = parts === undefined ? '' : ` ${parts}: add it with extend before writing about it, never squeeze it into an existing node.`;
    if (step === 'outline') {
      return `${branch} is in the ${framing} phase, outlining: ${remaining} of ${total} nodes still need ${framing} prose. `
        + `Give it to each with write, a parent after all its children.${grow}`;
    }
    const last = outlined.at(-1);
    const back = last === undefined || Tree.framings.indexOf(last) <= Tree.framings.indexOf(framing) ? ''
      : ` These are documents of nodes added later: write them framing by framing up to ${last}, which every node has prose in `
        + 'already, then go on with the work that you came to do.';
    return `${branch} is in the ${framing} phase, writing: ${remaining} of ${total} nodes still need a ${framing} document. `
      + `Write each with write, one at a time.${back}${grow}`;
  }

  /**
   * Prose for a framing that a node has can be replaced up to the phase of its branch. A framing that it does not have
   * yet comes only while the branch outlines it, after all the children of the node have it.
   */
  checkProse(id: string, framing: TreeFraming): void {
    const phase = this.of(id);
    if (this.#tree.get(id).node.framing[framing] !== undefined) {
      if (this.#after(framing, phase)) this.#refuse(phase, framing);
      return;
    }
    if (phase.framing !== framing || phase.step !== 'outline') this.#refuse(phase, framing);
    const waiting = this.#tree.childrenOf(id).filter((child) => child.node.framing[framing] === undefined);
    if (waiting.length === 0) return;
    throw new Refusal(`First give ${framing} prose to the nodes below this one that lack it: `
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
   * they stay the same while the documents of nodes added before lag behind. At the top, a new branch starts with research.
   */
  #framingsBelow(parentId: string | undefined): readonly TreeFraming[] {
    return parentId === undefined ? ['research'] : this.of(parentId).outlined;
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
