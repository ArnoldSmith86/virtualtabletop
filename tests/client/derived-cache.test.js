import { jest } from '@jest/globals';
import { createWidget } from './client-util.js';
import { StateManaged } from '../../client/js/statemanaged.js';
import { assertAllDerivedCachesMatchLazy } from '../../client/js/widgets/widget.js';
import { widgets, batchStart, batchEnd } from '../../client/js/serverstate.js';
import { mockConnection } from '../../client/js/connection.js';

function resetWorld() {
  document.body.innerHTML = '<div id="topSurface"></div><div id="enlarged" class="hidden"></div>';
  globalThis.widgets = widgets;
  globalThis.StateManaged = StateManaged;
  globalThis.updateMaxZ = () => {};
  globalThis.asArray = v => Array.isArray(v) ? v : [ v ];
  widgets.clear();
  StateManaged.globalUpdateListeners = {};
  StateManaged.resetDependencyGraph();
}

function addWidget(def) {
  return createWidget(def);
}

describe('A28 compute-on-set derived cache', () => {
  beforeEach(() => {
    resetWorld();
  });

  test('inheritFrom chain resolves eagerly, shadows own properties, and restores on delete (null)', async () => {
    addWidget({ id: 'base', type: 'basic', text: 'from-base', color: 'red' });
    addWidget({ id: 'mid', type: 'basic', inheritFrom: 'base', color: 'green' });
    addWidget({ id: 'leaf', type: 'basic', inheritFrom: 'mid' });

    const leaf = widgets.get('leaf');
    expect(leaf.get('text')).toBe('from-base');
    expect(leaf.get('color')).toBe('green');
    assertAllDerivedCachesMatchLazy();

    // Shadow on leaf
    leaf.applyDelta({ text: 'own-leaf' });
    expect(leaf.get('text')).toBe('own-leaf');
    assertAllDerivedCachesMatchLazy();

    // Remove own property -> restores inherited value immediately
    leaf.applyDelta({ text: null });
    expect(leaf.get('text')).toBe('from-base');
    assertAllDerivedCachesMatchLazy();

    // Mutate base -> propagates eagerly through mid to leaf
    widgets.get('base').applyDelta({ text: 'updated-base' });
    expect(leaf.get('text')).toBe('updated-base');
    assertAllDerivedCachesMatchLazy();

    // Remove mid's override -> leaf falls back to base's color
    widgets.get('mid').applyDelta({ color: null });
    expect(leaf.get('color')).toBe('red');
    assertAllDerivedCachesMatchLazy();
  });

  test('out-of-order addWidget resolves existing inheritors when source appears later', () => {
    // Add leaf BEFORE base exists
    addWidget({ id: 'leaf', type: 'basic', inheritFrom: 'base' });
    expect(widgets.get('leaf').get('text')).toBeNull();

    // Now add base — leaf should eagerly receive inherited properties
    addWidget({ id: 'base', type: 'basic', text: 'arrived-later', color: 'purple' });
    expect(widgets.get('leaf').get('text')).toBe('arrived-later');
    expect(widgets.get('leaf').get('color')).toBe('purple');
    assertAllDerivedCachesMatchLazy();
  });

  test('deleting a source widget falls back to next inheritFrom source or defaults', () => {
    addWidget({ id: 'primary', type: 'basic', text: 'from-primary', color: 'blue' });
    addWidget({ id: 'secondary', type: 'basic', text: 'from-secondary' });
    addWidget({ id: 'child', type: 'basic', inheritFrom: { primary: '*', secondary: '*' } });

    const child = widgets.get('child');
    expect(child.get('text')).toBe('from-primary');
    expect(child.get('color')).toBe('blue');

    // Simulate removeWidget fallback path
    const formerInheritors = [ ...StateManaged.getInheritors('primary') ];
    widgets.get('primary').applyRemove();
    widgets.delete('primary');
    for(const inh of formerInheritors)
      inh.applyDeltaToDOM(inh.recomputeInherited());

    expect(child.get('text')).toBe('from-secondary');
    expect(child.get('color')).toBeNull();
    assertAllDerivedCachesMatchLazy();
  });

  test('inheritFrom cycles (A -> B -> A) break deterministically with a warning and no overflow', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      addWidget({ id: 'a', type: 'basic', inheritFrom: 'b', color: 'orange' });
      addWidget({ id: 'b', type: 'basic', inheritFrom: 'a', text: 'from-b' });

      expect(widgets.get('a').get('text')).toBe('from-b');
      expect(widgets.get('b').get('color')).toBe('orange');
      expect(widgets.get('a').get('color')).toBe('orange');
      expect(warnSpy).toHaveBeenCalled();
      expect(warnSpy.mock.calls.some(args => String(args[0]).includes('inheritFrom cycle detected'))).toBe(true);
      assertAllDerivedCachesMatchLazy();
    } finally {
      warnSpy.mockRestore();
    }
  });

  test('inheritFromUnregister cleans up edges cleanly without scanning unrelated sources', () => {
    addWidget({ id: 's1', type: 'basic', text: 'one' });
    addWidget({ id: 's2', type: 'basic', color: 'red' });
    addWidget({ id: 'c', type: 'basic', inheritFrom: { s1: '*', s2: '*' } });

    expect(StateManaged.inheritorToSources.get(widgets.get('c')).size).toBe(2);
    widgets.get('c').inheritFromUnregister();
    expect(StateManaged.inheritorToSources.has(widgets.get('c'))).toBe(false);
    expect([ ...StateManaged.getInheritors('s1') ]).toHaveLength(0);
    expect([ ...StateManaged.getInheritors('s2') ]).toHaveLength(0);
  });

  test('nested rotated and scaled parents compute accurate world geometry cache', () => {
    addWidget({ id: 'outer', type: 'basic', x: 100, y: 50, width: 200, height: 100, rotation: 90, scale: 2 });
    addWidget({ id: 'inner', type: 'basic', parent: 'outer', x: 10, y: 20, width: 40, height: 30, rotation: 30, scale: 0.5 });

    const inner = widgets.get('inner');
    expect(inner.get('_absoluteRotation')).toBeCloseTo(120, 5);
    expect(inner.get('_absoluteScale')).toBeCloseTo(1, 5);

    // Outer center is (200, 100); rotated 90deg CW and scaled 2x around (100, 50) local:
    // Local (10, 20) -> relative to center (-90, -30) -> scaled (-180, -60) -> rot 90 CW (60, -180) -> world (260, -80)
    expect(inner.get('_absoluteX')).toBeCloseTo(260, 4);
    expect(inner.get('_absoluteY')).toBeCloseTo(-80, 4);
    assertAllDerivedCachesMatchLazy();

    // Moving outer propagates eagerly to inner
    widgets.get('outer').applyDelta({ x: 150, y: 70 });
    expect(inner.get('_absoluteX')).toBeCloseTo(310, 4);
    expect(inner.get('_absoluteY')).toBeCloseTo(-60, 4);
    assertAllDerivedCachesMatchLazy();
  });

  test('custom transform-origin in CSS affects world matrix accurately', () => {
    addWidget({ id: 'pivot', type: 'basic', x: 100, y: 100, width: 100, height: 100, rotation: 90, css: 'transform-origin: 0% 0%;' });
    addWidget({ id: 'kid', type: 'basic', parent: 'pivot', x: 50, y: 0, width: 20, height: 20 });

    const kid = widgets.get('kid');
    // Pivot rotates around top-left (100, 100); kid at local (50, 0) lands at (100, 150)
    expect(kid.get('_absoluteX')).toBeCloseTo(100, 4);
    expect(kid.get('_absoluteY')).toBeCloseTo(150, 4);
    assertAllDerivedCachesMatchLazy();
  });

  test('pile _ancestor resolves through nested piles to the owning holder', () => {
    addWidget({ id: 'holder1', type: 'holder', x: 10, y: 10, width: 200, height: 200 });
    addWidget({ id: 'pile1', type: 'pile', parent: 'holder1', x: 0, y: 0, width: 100, height: 100 });
    addWidget({ id: 'pile2', type: 'pile', parent: 'pile1', x: 0, y: 0, width: 100, height: 100 });
    addWidget({ id: 'tok', type: 'basic', parent: 'pile2', x: 0, y: 0, width: 50, height: 50 });

    expect(widgets.get('tok').get('_ancestor')).toBe('holder1');
    assertAllDerivedCachesMatchLazy();
  });

  test('ignoreZoom top-level widget updates local matrix and propagates to child', () => {
    addWidget({ id: 'hud', type: 'basic', x: 100, y: 50, width: 100, height: 60, ignoreZoom: true });
    addWidget({ id: 'icon', type: 'basic', parent: 'hud', x: 10, y: 10, width: 20, height: 20 });

    const hud = widgets.get('hud');
    const icon = widgets.get('icon');
    // At zoom=1, no compensation applied
    expect(hud.get('_localOriginAbsoluteX')).toBeCloseTo(100, 4);
    expect(icon.get('_localOriginAbsoluteX')).toBeCloseTo(110, 4);
    assertAllDerivedCachesMatchLazy();
  });

  test('setMany batches setPosition into a single delta', async () => {
    mockConnection();
    addWidget({ id: 'mover', type: 'basic', x: 0, y: 0, z: 0 });
    const mover = widgets.get('mover');
    const seen = [];
    const origApply = mover.applyDelta.bind(mover);
    mover.applyDelta = (delta) => {
      seen.push({ ...delta });
      return origApply(delta);
    };

    await mover.setPosition(42, 84, 7);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual({ x: 42, y: 84, z: 7 });
    expect(mover.get('x')).toBe(42);
    expect(mover.get('y')).toBe(84);
    expect(mover.get('z')).toBe(7);
  });

  test('setMany inside a batch preserves previously queued properties like parent and hoverTarget', async () => {
    mockConnection();
    addWidget({ id: 'hDrop', type: 'holder', x: 0, y: 0, width: 200, height: 200 });
    widgets.get('hDrop').onChildAddAlign = async () => {};
    addWidget({ id: 'mover2', type: 'basic', x: 10, y: 10, z: 1 });
    const mover = widgets.get('mover2');

    batchStart();
    await mover.set('hoverTarget', null);
    await mover.set('parent', 'hDrop');
    await mover.setPosition(4, 4, 5);
    batchEnd();

    expect(mover.get('parent')).toBe('hDrop');
    expect(mover.get('x')).toBe(4);
    expect(mover.get('y')).toBe(4);
    expect(mover.get('z')).toBe(5);
    expect(mover.get('hoverTarget')).toBeNull();
  });
});
