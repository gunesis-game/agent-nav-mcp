import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Refusal } from '../src/refusal.ts';
import type { TreeNode } from '../src/tree-node.ts';
import { Tree } from '../src/tree.ts';

const node = (id: string, ...leadsTo: string[]): TreeNode => ({
  node: { id, 'leads-to': leadsTo, framing: { research: { prose: `about ${id}`, filepath: `${id}.research.md` } } },
});

test('keeps the nodes in the given order, and finds them by id', () => {
  const tree = new Tree([node('b'), node('a', 'c', 'b'), node('c')]);

  assert.deepEqual(tree.nodes.map((each) => each.node.id), ['b', 'a', 'c']);
  assert.equal(tree.get('b').node.framing.research?.prose, 'about b');
  assert.throws(() => tree.get('d'), Refusal);
});

test('finds the parent of every node but those at the top', () => {
  const tree = new Tree([node('a', 'b'), node('b', 'c'), node('c'), node('d')]);

  assert.equal(tree.parentOf('c'), tree.get('b'));
  assert.equal(tree.parentOf('a'), undefined);
  assert.equal(tree.parentOf('d'), undefined);
  assert.throws(() => tree.parentOf('x'), Refusal);
});

test('views the nodes nearest to a node or to the top level by level, and counts what is hidden below each', () => {
  const tree = new Tree([node('a', 'b', 'c'), node('b', 'd', 'e'), node('c', 'f'), node('d'), node('e'), node('f', 'g'), node('g'), node('h', 'i'), node('i')]);
  const view = (id: string, hidden: number, ...children: object[]) => ({ node: tree.get(id), children, hidden });
  const top = (hidden: number, ...children: object[]) => ({ node: undefined, children, hidden });

  assert.deepEqual(tree.view(undefined, 1), top(2, view('a', 6)));
  assert.deepEqual(tree.view(undefined, 3), top(0, view('a', 3, view('b', 2)), view('h', 1)));
  assert.deepEqual(tree.view(undefined, 4), top(0, view('a', 0, view('b', 2), view('c', 2)), view('h', 1)));
  assert.deepEqual(tree.view('a', 1), view('a', 6));
  assert.deepEqual(tree.view('a', 4), view('a', 0, view('b', 1, view('d', 0)), view('c', 2)));
  assert.deepEqual(tree.view('c', 50), view('c', 0, view('f', 0, view('g', 0))));
  assert.deepEqual(new Tree([]).view(undefined, 50), top(0));
  assert.throws(() => tree.view('x', 50), Refusal);
});

test('extends from nothing, always with a leaf after the other children of its parent', () => {
  const root = new Tree([]).extend(node('a'), undefined);
  const tree = root.extend(node('b'), 'a').extend(node('c'), 'a').extend(node('d'), 'b');

  assert.deepEqual(tree.nodes, [node('a', 'b', 'c'), node('b', 'd'), node('c'), node('d')]);
  assert.deepEqual(root.nodes, [node('a')]);
});

test('extends the top without a parent, after the other nodes there', () => {
  const tree = new Tree([node('a', 'b'), node('b')]).extend(node('c'), undefined).extend(node('d'), 'c');

  assert.deepEqual(tree.nodes, [node('a', 'b'), node('b'), node('c', 'd'), node('d')]);
  assert.deepEqual(tree.view(undefined, 2).children.map((each) => each.node?.node.id), ['a', 'c']);
});

test('refuses a parent that does not exist', () => {
  assert.throws(() => new Tree([node('a')]).extend(node('b'), 'c'), Refusal);
  assert.throws(() => new Tree([]).extend(node('b'), 'c'), Refusal);
});

test('moves a node with everything below it, after the other children of its new parent', () => {
  const tree = new Tree([node('a', 'b', 'c'), node('b', 'd'), node('c', 'e'), node('d'), node('e')]);

  assert.deepEqual(tree.move('b', 'c').nodes, [node('a', 'c'), node('b', 'd'), node('c', 'e', 'b'), node('d'), node('e')]);
  assert.deepEqual(tree.move('d', 'a').nodes, [node('a', 'b', 'c', 'd'), node('b'), node('c', 'e'), node('d'), node('e')]);
  assert.deepEqual(tree.move('c', 'a').nodes, tree.nodes);
});

test('moves a node with everything below it to the top, after the other nodes there, and from there below another', () => {
  const tree = new Tree([node('a', 'b'), node('b', 'c'), node('c'), node('d')]);

  assert.deepEqual(tree.move('b', undefined).nodes, [node('a'), node('c'), node('d'), node('b', 'c')]);
  assert.deepEqual(tree.move('a', 'd').nodes, [node('a', 'b'), node('b', 'c'), node('c'), node('d', 'a')]);
  assert.deepEqual(tree.move('a', undefined).nodes, [node('b', 'c'), node('c'), node('d'), node('a', 'b')]);
});

test('describes one node with other prose in a framing, or with a framing more, and documents it', () => {
  const tree = new Tree([node('a', 'b'), node('b')]);
  const research = { prose: 'new', filepath: 'b.research.md' };

  assert.deepEqual(tree.describe('b', 'research', 'new').nodes, [node('a', 'b'), { node: { ...node('b').node, framing: { research } } }]);
  const system = tree.describe('b', 'system', 'whole');
  assert.deepEqual(system.get('b').node.framing.system, { prose: 'whole' });
  assert.deepEqual(system.document('b', 'system', 'b.system.md').get('b').node.framing.system, { prose: 'whole', filepath: 'b.system.md' });
  assert.throws(() => tree.document('b', 'system', 'b.system.md'), /no system framing/);
  assert.throws(() => tree.describe('x', 'research', 'new'), Refusal);
});

test('reopens every framing of a branch for a review, where the same prose keeps the document and other prose outdates it', () => {
  const tree = new Tree([node('a', 'b'), node('b'), node('c')]);
  const reopened = tree.reopen('a');
  const unchecked = (id: string) => ({ prose: `about ${id}`, filepath: `${id}.research.md`, unchecked: true });

  assert.deepEqual(reopened.get('b').node.framing, { research: unchecked('b') });
  assert.deepEqual(reopened.get('c'), tree.get('c'));
  assert.deepEqual(reopened.describe('b', 'research', 'about b').get('b').node.framing.research, { prose: 'about b', filepath: 'b.research.md' });
  const revised = reopened.describe('b', 'research', 'new');
  assert.deepEqual(revised.get('b').node.framing.research, { prose: 'new', filepath: 'b.research.md', outdated: true });
  assert.deepEqual(revised.describe('b', 'research', 'about b').get('b').node.framing.research, { prose: 'about b', filepath: 'b.research.md', outdated: true });
  assert.deepEqual(revised.document('b', 'research', 'b.research.md').get('b').node.framing.research, { prose: 'new', filepath: 'b.research.md' });
  assert.deepEqual(tree.describe('b', 'research', 'new').get('b').node.framing.research, { prose: 'new', filepath: 'b.research.md' });
  assert.throws(() => new Tree([{ node: { id: 'a', 'leads-to': [], framing: { research: { prose: 'x', outdated: true } } } }]), /outdated research document that is not there/);
});

test('takes the prose of later framings before their documents, as extend gives it', () => {
  const framing = { research: { prose: 'x' }, system: { prose: 'y' }, components: { prose: 'z' } };
  assert.deepEqual(new Tree([{ node: { id: 'a', 'leads-to': [], framing } }]).get('a').node.framing, framing);
});

test('finds the top of the branch that a node is in, and every node of a branch', () => {
  const tree = new Tree([node('a', 'b'), node('b', 'c'), node('c'), node('d')]);

  assert.equal(tree.topOf('c'), tree.get('a'));
  assert.equal(tree.topOf('d'), tree.get('d'));
  assert.deepEqual(tree.branchOf('b'), [tree.get('b'), tree.get('c')]);
});

test('deletes a leaf, up to the last node, but no node that leads to others', () => {
  const tree = new Tree([node('a', 'b', 'c'), node('b'), node('c')]);

  assert.deepEqual(tree.delete('b').nodes, [node('a', 'c'), node('c')]);
  assert.deepEqual(new Tree([node('a')]).delete('a').nodes, []);
  assert.throws(() => tree.delete('a'), Refusal);
  assert.throws(() => tree.delete('x'), Refusal);
});

for (const [what, id, parent] of [
  ['a node at the top to one below it', 'a', 'b'],
  ['a node to itself', 'b', 'b'],
  ['a node to one far below it', 'b', 'd'],
  ['a node that does not exist', 'x', 'a'],
  ['a node to one that does not exist', 'b', 'x'],
] as const) {
  test(`refuses to move ${what}`, () => {
    assert.throws(() => new Tree([node('a', 'b'), node('b', 'c'), node('c', 'd'), node('d')]).move(id, parent), Refusal);
  });
}

for (const [what, nodes, message] of [
  ['two nodes with the same id', [node('a'), node('a')], /same id/],
  ['a child that does not exist', [node('a', 'b')], /does not exist/],
  ['a node with two parents', [node('a', 'b', 'c'), node('b', 'c'), node('c')], /More than one node leads to c/],
  ['a circle', [node('a'), node('b', 'c'), node('c', 'b')], /circle/],
  ['a node without framings', [{ node: { id: 'a', 'leads-to': [] } } as unknown as TreeNode], /no framings/],
  ['a node without research', [{ node: { id: 'a', 'leads-to': [], framing: {} } }], /no research framing/],
  ['a framing that does not exist', [{ node: { ...node('a').node, framing: { ...node('a').node.framing, design: { prose: 'x' } } } } as TreeNode], /unknown framing design/],
  ['a framing without prose', [{ node: { ...node('a').node, framing: { research: { prose: ' ' } } } }], /no prose for research/],
  ['a document before the document of the framing before it', [{ node: { ...node('a').node, framing: { research: { prose: 'x' }, system: { prose: 'y', filepath: 'a.system.md' } } } }], /a system document before a research document/],
  ['a framing that skips one', [{ node: { ...node('a').node, framing: { ...node('a').node.framing, components: { prose: 'y' } } } }], /components before system$/],
] as const) {
  test(`refuses ${what}`, () => {
    assert.throws(() => new Tree(nodes), message);
  });
}
