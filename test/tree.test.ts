import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TreeNode } from '../src/tree-node.ts';
import { Tree } from '../src/tree.ts';

const node = (id: string, ...leadsTo: string[]): TreeNode => ({ prose: `about ${id}`, node: { id, 'leads-to': leadsTo } });

test('keeps the nodes in the given order, and the children of a node in their own order', () => {
  const tree = new Tree([node('b'), node('a', 'c', 'b'), node('c')]);

  assert.deepEqual(tree.nodes.map((each) => each.node.id), ['b', 'a', 'c']);
  assert.deepEqual(tree.children(node('a', 'c', 'b')).map((child) => child.node.id), ['c', 'b']);
  assert.equal(tree.find('b')?.prose, 'about b');
  assert.equal(tree.find('d'), undefined);
});

for (const [what, nodes, message] of [
  ['no nodes', [], /exactly one node/],
  ['two roots', [node('a'), node('b')], /exactly one node/],
  ['two nodes with the same id', [node('a'), node('a')], /same id/],
  ['a child that does not exist', [node('a', 'b')], /does not exist/],
  ['a node with two parents', [node('a', 'b', 'c'), node('b', 'c'), node('c')], /More than one node leads to c/],
  ['a circle', [node('a'), node('b', 'c'), node('c', 'b')], /circle/],
] as const) {
  test(`refuses ${what}`, () => {
    assert.throws(() => new Tree(nodes), message);
  });
}
