import { describe, expect, it } from 'vitest';
import {
  cloneNode, countNodes, createPrimitiveNode, emptyDocument, findNode, insertNode,
  parseSceneJson, removeNode, sampleAnimation, sceneStats, updateNode, ease,
} from '../src/lib/scene';

describe('scene document helpers', () => {
  it('creates primitive nodes with a full transform', () => {
    const node = createPrimitiveNode('sphere', 'Ball');
    expect(node.kind).toBe('primitive');
    expect(node.primitive).toBe('sphere');
    expect(node.transform.position).toEqual([0, 0, 0]);
    expect(node.transform.scale).toEqual([1, 1, 1]);
    expect(node.id).toBeTruthy();
  });

  it('inserts, finds, updates and removes nested nodes', () => {
    const parent = createPrimitiveNode('box', 'Parent');
    const child = createPrimitiveNode('cone', 'Child');
    let nodes = insertNode([], null, parent);
    nodes = insertNode(nodes, parent.id, child);

    expect(countNodes(nodes)).toBe(2);
    expect(findNode(nodes, child.id)?.name).toBe('Child');

    nodes = updateNode(nodes, child.id, (node) => ({ ...node, name: 'Renamed' }));
    expect(findNode(nodes, child.id)?.name).toBe('Renamed');

    nodes = removeNode(nodes, parent.id);
    expect(countNodes(nodes)).toBe(0);
  });

  it('clones nodes with fresh ids and independent transforms', () => {
    const node = createPrimitiveNode('torus');
    const clone = cloneNode(node);
    expect(clone.id).not.toBe(node.id);
    clone.transform.position[0] = 5;
    expect(node.transform.position[0]).toBe(0);
  });

  it('parses an uploaded JSON scene description', () => {
    const parsed = parseSceneJson({
      name: 'Level 1',
      nodes: [
        { name: 'Ground', shape: 'plane', position: [0, 0, 0], children: [{ name: 'Rock', shape: 'box' }] },
      ],
    });
    expect(parsed.name).toBe('Level 1');
    expect(parsed.nodes).toHaveLength(1);
    expect(parsed.nodes[0].children).toHaveLength(1);
    expect(parsed.nodes[0].children[0].name).toBe('Rock');
  });

  it('samples animation keyframes with easing', () => {
    const animation = {
      property: 'position' as const,
      keys: [
        { t: 0, v: [0, 0, 0] as [number, number, number], easing: 'linear' as const },
        { t: 2, v: [10, 0, 0] as [number, number, number], easing: 'linear' as const },
      ],
    };
    expect(sampleAnimation(animation, 0)).toEqual([0, 0, 0]);
    expect(sampleAnimation(animation, 1)).toEqual([5, 0, 0]);
    expect(sampleAnimation(animation, 5)).toEqual([10, 0, 0]);
    expect(ease('easeInQuad', 0.5)).toBeCloseTo(0.25);
    expect(ease('step', 0.5)).toBe(0);
    expect(ease('linear', 0.3)).toBeCloseTo(0.3);
  });

  it('summarises geometry statistics', () => {
    const node = createPrimitiveNode('box');
    node.stats = { triangles: 12, vertices: 8, meshes: 1, textures: 2 };
    const doc = emptyDocument('Test');
    doc.nodes = [node];
    const stats = sceneStats(doc.nodes);
    expect(stats.triangles).toBe(12);
    expect(stats.textures).toBe(2);
  });
});
