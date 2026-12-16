import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Refusal } from '../src/refusal.ts';
import type { TreeFraming } from '../src/tree-framing.ts';
import type { TreeNode } from '../src/tree-node.ts';
import { TreePhases } from '../src/tree-phases.ts';
import { Tree } from '../src/tree.ts';

/** A node with every framing up to the written ones written, and prose for the outlined one after them. */
const node = (id: string, written: number, outlined: boolean, ...leadsTo: string[]): TreeNode => {
  const framing: Partial<Record<TreeFraming, { prose: string; filepath?: string }>> = {};
  Tree.framings.forEach((each, index) => {
    if (index < written) framing[each] = { prose: `${each} of ${id}`, filepath: `${id}.${each}.md` };
    else if (index === written && (outlined || index === 0)) framing[each] = { prose: `${each} of ${id}` };
  });
  return { node: { id, 'leads-to': leadsTo, framing } };
};
const phase = (tree: Tree, id: string) => {
  const { top, ...rest } = new TreePhases(tree).of(id);
  return { top: top.node.id, ...rest };
};

test('a branch is writing research until every node has its research document', () => {
  const tree = new Tree([node('a', 1, false, 'b', 'c'), node('b', 0, false), node('c', 0, false), node('d', 0, false)]);

  assert.deepEqual(phase(tree, 'c'), { top: 'a', framing: 'research', step: 'write', remaining: 2, total: 3, outlined: ['research'] });
  assert.deepEqual(phase(tree, 'd'), { top: 'd', framing: 'research', step: 'write', remaining: 1, total: 1, outlined: ['research'] });
});

test('a branch outlines the next framing once the one before is written everywhere, and writes it once it is outlined everywhere', () => {
  const outlining = new Tree([node('a', 1, false, 'b'), node('b', 1, true)]);
  const writing = new Tree([node('a', 2, false, 'b'), node('b', 1, true)]);
  const done = new Tree([node('a', 4, false)]);

  assert.deepEqual(phase(outlining, 'a'), { top: 'a', framing: 'system', step: 'outline', remaining: 1, total: 2, outlined: ['research'] });
  assert.deepEqual(phase(writing, 'b'), { top: 'a', framing: 'system', step: 'write', remaining: 1, total: 2, outlined: ['research', 'system'] });
  assert.deepEqual(phase(done, 'a'), { top: 'a', framing: undefined, step: 'write', remaining: 0, total: 1, outlined: ['research', 'system', 'components', 'engineering'] });
  assert.equal(TreePhases.explain(new TreePhases(done).of('a')), 'The top branch [a] has every framing written.');
  assert.match(TreePhases.explain(new TreePhases(outlining).of('a')), /^The top branch \[a\] is in the system phase, outlining: 1 of 2 nodes still need system prose\. /);
});

test('the components and engineering phases tell to add each part with a subject of its own with extend', () => {
  const at = (framings: number, written: boolean) => TreePhases.explain(new TreePhases(new Tree([node('a', framings, written)])).of('a'));

  assert.doesNotMatch(at(0, false), /extend/);
  assert.doesNotMatch(at(1, true), /extend/);
  assert.match(at(2, false), /components phase, outlining: 1 of 1 nodes still need components prose\. .+ Each component with a subject of its own is a node below the one it is part of: add it with extend before writing about it/);
  assert.match(at(2, true), /components phase, writing: 1 of 1 nodes still need a components document\. .+ Each component with a subject of its own/);
  assert.match(at(3, false), /engineering phase, outlining: .+ Each module or interface with a subject of its own is a node below the component it builds: add it with extend/);
  assert.match(at(3, true), /engineering phase, writing: .+ Each module or interface/);
  assert.doesNotMatch(at(4, false), /extend/);
});

test('nodes added in a later phase keep what the next node to add needs, and the phase says to write their documents up to there', () => {
  const added: TreeNode = { node: { id: 'b', 'leads-to': [], framing: { research: { prose: 'r' }, system: { prose: 's' } } } };
  const tree = new Tree([node('a', 2, false, 'b'), added]);
  const phases = new TreePhases(tree);

  assert.deepEqual(phase(tree, 'b'), { top: 'a', framing: 'research', step: 'write', remaining: 1, total: 2, outlined: ['research', 'system'] });
  assert.doesNotThrow(() => phases.checkOutline('a', { prose: { research: 'r', system: 's' } }));
  assert.throws(() => phases.checkOutline('a', { prose: { research: 'r' } }), /exactly research, system./);
  assert.match(TreePhases.explain(phases.of('a')), /writing: 1 of 2 nodes still need a research document. Write each with write, one at a time. These are documents of nodes added later: write them framing by framing up to system, which every node has prose in already, then go on with the work that you came to do.$/);
});

test('a node that is further back takes its whole top branch back to its phase', () => {
  const tree = new Tree([node('a', 2, false, 'b', 'c'), node('b', 2, false), node('c', 0, false)]);

  assert.deepEqual(phase(tree, 'b'), { top: 'a', framing: 'research', step: 'write', remaining: 1, total: 3, outlined: ['research'] });
  assert.throws(() => new TreePhases(tree).checkMarkdown('b', 'system'), /in the research phase, writing: 1 of 3 .+ Work there in the research framing first/);
});

test('prose for a new framing comes while the branch outlines it, a parent after all its children', () => {
  const phases = new TreePhases(new Tree([node('a', 1, false, 'b', 'c'), node('b', 1, true), node('c', 1, false)]));

  phases.checkProse('c', 'system');
  assert.throws(() => phases.checkProse('a', 'system'), /First give system prose to the nodes below this one that lack it: \[c\]\. /);
  assert.throws(() => phases.checkProse('c', 'components'), Refusal);
  assert.throws(() => new TreePhases(new Tree([node('a', 0, false)])).checkProse('a', 'system'), /research phase, writing/);
});

test('prose that a node has can be replaced up to the phase of its branch', () => {
  const phases = new TreePhases(new Tree([node('a', 2, false, 'b'), node('b', 1, true)]));

  phases.checkProse('a', 'research');
  phases.checkProse('b', 'system');
  phases.checkProse('a', 'system');
});

test('a document comes once the whole branch has the prose of its framing, and can be replaced after the branch has passed it', () => {
  const outlining = new TreePhases(new Tree([node('a', 1, true, 'b'), node('b', 1, false)]));
  const writing = new TreePhases(new Tree([node('a', 1, true, 'b'), node('b', 2, false)]));

  assert.throws(() => outlining.checkMarkdown('a', 'system'), /outlining: 1 of 2 .+ A system document comes once every node of the branch has system prose\.$/);
  outlining.checkMarkdown('b', 'research');
  writing.checkMarkdown('a', 'system');
  writing.checkMarkdown('b', 'system');
  writing.checkMarkdown('a', 'research');
  assert.throws(() => writing.checkMarkdown('b', 'components'), /Work there in the system framing first: components comes after it/);
});
