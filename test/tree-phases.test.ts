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

  assert.deepEqual(phase(tree, 'c'), { top: 'a', framing: 'research', step: 'write', remaining: 2, total: 3, outlined: ['research'], reviewing: false });
  assert.deepEqual(phase(tree, 'd'), { top: 'd', framing: 'research', step: 'write', remaining: 1, total: 1, outlined: ['research'], reviewing: false });
});

test('a branch outlines the next framing once the one before is written everywhere, and writes it once it is outlined everywhere', () => {
  const outlining = new Tree([node('a', 1, false, 'b'), node('b', 1, true)]);
  const writing = new Tree([node('a', 2, false, 'b'), node('b', 1, true)]);
  const done = new Tree([node('a', 4, false)]);

  assert.deepEqual(phase(outlining, 'a'), { top: 'a', framing: 'system', step: 'outline', remaining: 1, total: 2, outlined: ['research'], reviewing: false });
  assert.deepEqual(phase(writing, 'b'), { top: 'a', framing: 'system', step: 'write', remaining: 1, total: 2, outlined: ['research', 'system'], reviewing: false });
  assert.deepEqual(phase(done, 'a'), { top: 'a', framing: undefined, step: 'write', remaining: 0, total: 1, outlined: ['research', 'system', 'components', 'engineering'], reviewing: false });
  assert.match(TreePhases.explain(new TreePhases(done).of('a')), /^The top branch \[a\] has every framing written\. A change to it reopens it for a review, because what is new can change what the whole branch says and how it is divided/);
  assert.match(TreePhases.explain(new TreePhases(outlining).of('a')), /^The top branch \[a\] is in the system phase, outlining: 1 of 2 nodes still need system prose\. /);
});

test('the components and engineering phases tell to add a node for each of two or more parts with extend', () => {
  const at = (framings: number, written: boolean) => TreePhases.explain(new TreePhases(new Tree([node('a', framings, written)])).of('a'));

  assert.doesNotMatch(at(0, false), /extend/);
  assert.doesNotMatch(at(1, true), /extend/);
  assert.match(at(2, false), /components phase, outlining: 1 of 1 nodes still need components prose\. .+ A node whose design has two or more components gets a node below it for each, and its own document says how they work together: add them with extend before writing about them/);
  assert.match(at(2, true), /components phase, writing: 1 of 1 nodes still need a components document\. .+ A node whose design has two or more components/);
  assert.match(at(3, false), /engineering phase, outlining: .+ A component built of two or more modules or interfaces gets a node below it for each, and its own document says how they fit together: add them with extend/);
  assert.match(at(3, true), /engineering phase, writing: .+ A component built of two or more modules or interfaces/);
  assert.doesNotMatch(at(4, false), /extend/);
});

test('only the system phase, while it outlines, tells to ask the user about their choices first', () => {
  const at = (framings: number, written: boolean) => TreePhases.explain(new TreePhases(new Tree([node('a', framings, written)])).of('a'));

  assert.match(at(1, false), /system phase, outlining: .+ Before you give a node its system prose, ask the user about each choice there that is theirs, such as what they require and what is out of scope, and write the answers as the design\.$/);
  for (const [framings, written] of [[0, false], [1, true], [2, true], [2, false], [3, false]] as const) {
    assert.doesNotMatch(at(framings, written), /ask the user/);
  }
});

test('nodes added in a later phase keep what the next node to add needs, and the phase says to write their documents up to there', () => {
  const added: TreeNode = { node: { id: 'b', 'leads-to': [], framing: { research: { prose: 'r' }, system: { prose: 's' } } } };
  const tree = new Tree([node('a', 2, false, 'b'), added]);
  const phases = new TreePhases(tree);

  assert.deepEqual(phase(tree, 'b'), { top: 'a', framing: 'research', step: 'write', remaining: 1, total: 2, outlined: ['research', 'system'], reviewing: false });
  assert.doesNotThrow(() => phases.checkOutline('a', { prose: { research: 'r', system: 's' } }));
  assert.throws(() => phases.checkOutline('a', { prose: { research: 'r' } }), /exactly research, system./);
  assert.match(TreePhases.explain(phases.of('a')), /writing: 1 of 2 nodes still need a research document. Write each with write, one at a time. These are documents of nodes added later: write them framing by framing up to system, which every node has prose in already, then go on with the work that you came to do.$/);
});

test('a change to a branch with every framing written reopens it, and the review checks the prose of every node before any document', () => {
  const done = new Tree([node('a', 4, false, 'b'), node('b', 4, false), node('c', 1, false)]);
  const reopened = TreePhases.reopen(done, 'b');
  const phases = new TreePhases(reopened);

  assert.equal(TreePhases.reopen(reopened, 'a'), reopened);
  assert.equal(TreePhases.reopen(done, 'c'), done);
  assert.deepEqual(phase(reopened, 'a'), { top: 'a', framing: 'research', step: 'outline', remaining: 2, total: 2, outlined: [], reviewing: true });
  assert.deepEqual(phase(reopened, 'c'), phase(done, 'c'));
  assert.match(TreePhases.explain(phases.of('a')), /^The top branch \[a\] is in the research phase, reviewing: 2 of 2 nodes still need their research prose checked\. Check each node against all that is known now, the new facts included, before you write any document\. Where the subject .+ move, delete and extend nodes first/);
  assert.throws(() => phases.checkProse('a', 'research'), /lack it or have it to check: \[b\]\. /);
  assert.throws(() => phases.checkProse('b', 'system'), /Work there in the research framing first/);
  assert.throws(() => phases.checkMarkdown('b', 'research'), /reviewing: 2 of 2 .+ A research document comes once every node of the branch has research prose\.$/);
  phases.checkProse('b', 'research');
  phases.checkOutline('a', { prose: { research: 'r' } });
  assert.throws(() => phases.checkOutline('a', { prose: { research: 'r', system: 's', components: 'c', engineering: 'e' } }), /exactly research\./);

  const checked = reopened.describe('b', 'research', 'research of b').describe('a', 'research', 'other research of a');
  assert.deepEqual(phase(checked, 'a'), { top: 'a', framing: 'research', step: 'write', remaining: 1, total: 2, outlined: ['research'], reviewing: true });
  assert.match(TreePhases.explain(new TreePhases(checked).of('a')), /writing: 1 of 2 nodes still need a research document\. Write each with write, one at a time\. Rewrite the documents whose prose changed in the review: read the old one with navigate first, and say what is true now, with no note of what changed\.$/);
  const rewritten = checked.document('a', 'research', 'a.research.md');
  assert.deepEqual(phase(rewritten, 'a'), { top: 'a', framing: 'system', step: 'outline', remaining: 2, total: 2, outlined: ['research'], reviewing: true });
});

test('a node that is further back takes its whole top branch back to its phase', () => {
  const tree = new Tree([node('a', 2, false, 'b', 'c'), node('b', 2, false), node('c', 0, false)]);

  assert.deepEqual(phase(tree, 'b'), { top: 'a', framing: 'research', step: 'write', remaining: 1, total: 3, outlined: ['research'], reviewing: false });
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
