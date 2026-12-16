import { Refusal } from './refusal.ts';
import type { TreeFraming } from './tree-framing.ts';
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

  /** The phase of the top branch that a node is in. Nodes added or moved there can take it back to an earlier one. */
  of(id: string): TreePhase {
    const top = this.#tree.topOf(id);
    const branch = this.#tree.branchOf(top.node.id);
    const total = branch.length;
    for (const framing of Tree.framings) {
      const outlined = branch.filter((node) => node.node.framing[framing] !== undefined).length;
      if (outlined < total) return { top, framing, step: 'outline', remaining: total - outlined, total };
      const written = branch.filter((node) => node.node.framing[framing]?.filepath !== undefined).length;
      if (written < total) return { top, framing, step: 'write', remaining: total - written, total };
    }
    return { top, framing: undefined, step: 'write', remaining: 0, total };
  }

  /** What the phase is, and what to do in it. */
  static explain({ top, framing, step, remaining, total }: TreePhase): string {
    const branch = `The top branch [${top.node.id}]`;
    if (framing === undefined) return `${branch} has every framing written.`;
    if (step === 'outline') {
      return `${branch} is in the ${framing} phase, outlining: ${remaining} of ${total} nodes still need ${framing} prose. `
        + 'Give it to each with write, a parent after all its children.';
    }
    return `${branch} is in the ${framing} phase, writing: ${remaining} of ${total} nodes still need a ${framing} document. `
      + 'Write each with write, one at a time.';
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

  /** A document for a framing comes once the whole branch has its prose, and can be replaced after the branch has passed it. */
  checkMarkdown(id: string, framing: TreeFraming): void {
    const phase = this.of(id);
    if (this.#after(framing, phase) || (framing === phase.framing && phase.step === 'outline')) this.#refuse(phase, framing);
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
