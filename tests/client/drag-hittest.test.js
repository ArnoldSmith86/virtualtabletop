import { jest } from '@jest/globals';
import { createWidget } from './client-util.js';
import { StateManaged } from '../../client/js/statemanaged.js';
import { dropTargets } from '../../client/js/main.js';
import { widgets } from '../../client/js/serverstate.js';
import { mockConnection } from '../../client/js/connection.js';

function resetWorld() {
  document.body.innerHTML = '<div id="topSurface"></div><div id="enlarged" class="hidden"></div>';
  globalThis.widgets = widgets;
  globalThis.StateManaged = StateManaged;
  globalThis.updateMaxZ = () => {};
  globalThis.asArray = v => Array.isArray(v) ? v : [ v ];
  globalThis.scale = 1;
  globalThis.playerName = 'Tester';
  globalThis.getValidDropTargets = (w) => Array.from(dropTargets.values()).filter(t => t !== w);
  mockConnection();
  widgets.clear();
  dropTargets.clear();
  StateManaged.globalUpdateListeners = {};
  StateManaged.resetDependencyGraph();
}

describe('A20 pure-JS drag hit-testing', () => {
  beforeEach(() => {
    resetWorld();
  });

  test('midpoint hit test works without calling elementsFromPoint or getBoundingClientRect', () => {
    const holder = createWidget({ id: 'h1', type: 'holder', x: 100, y: 100, width: 200, height: 150, dropTarget: {} });
    const token = createWidget({ id: 't1', type: 'basic', x: 150, y: 150, width: 50, height: 50 });

    const origEFP = document.elementsFromPoint;
    document.elementsFromPoint = jest.fn(() => { throw new Error('elementsFromPoint must not be called'); });
    const gbrSpy = jest.spyOn(token.domElement, 'getBoundingClientRect').mockImplementation(() => {
      throw new Error('getBoundingClientRect must not be called');
    });

    try {
      token.dropTargets = [ holder ];
      token._buildDropTargetSnapshot();
      expect(token._findDropTargetPureJS({ x: 175, y: 175 })).toBe(holder);
      expect(document.elementsFromPoint).not.toHaveBeenCalled();
      expect(gbrSpy).not.toHaveBeenCalled();
    } finally {
      document.elementsFromPoint = origEFP;
      gbrSpy.mockRestore();
    }
  });

  test('rotated drop target hits inside rotated box and misses empty AABB corners', () => {
    // 200x40 bar centered at (200, 200) rotated 45 degrees
    const bar = createWidget({ id: 'bar', type: 'holder', x: 100, y: 180, width: 200, height: 40, rotation: 45, dropTarget: {} });
    const token = createWidget({ id: 'tok', type: 'basic', x: 190, y: 190, width: 20, height: 20 });

    token.dropTargets = [ bar ];
    token._buildDropTargetSnapshot();

    // Center (200, 200) hits
    expect(token._findDropTargetPureJS({ x: 200, y: 200 })).toBe(bar);

    // Move token into the empty top-right corner of the bar's axis-aligned bounding box:
    // center (260, 140) is inside AABB (~115..285) but far outside rotated 45deg 200x40 strip
    token.applyDelta({ x: 250, y: 130 });
    expect(token._findDropTargetPureJS({ x: 260, y: 140 })).toBeNull();
  });

  test('skips hidden and foreign (onlyVisibleForSeat) drop targets', () => {
    const hiddenHolder = createWidget({ id: 'hHidden', type: 'holder', x: 100, y: 100, width: 200, height: 200, dropTarget: {}, layer: 5 });
    hiddenHolder.domElement.classList.add('hidden');

    const foreignHolder = createWidget({ id: 'hForeign', type: 'holder', x: 100, y: 100, width: 200, height: 200, dropTarget: {}, layer: 4 });
    foreignHolder.domElement.classList.add('foreign');

    const visibleHolder = createWidget({ id: 'hVisible', type: 'holder', x: 100, y: 100, width: 200, height: 200, dropTarget: {}, layer: 1 });
    const token = createWidget({ id: 'tok', type: 'basic', x: 150, y: 150, width: 40, height: 40 });

    token.dropTargets = [ hiddenHolder, foreignHolder, visibleHolder ];
    token._buildDropTargetSnapshot();
    expect(token._findDropTargetPureJS({ x: 170, y: 170 })).toBe(visibleHolder);
  });

  test('overlapping targets break ties by layer/z for midpoint hits and distance for overlap fallback', () => {
    const low = createWidget({ id: 'low', type: 'holder', x: 100, y: 100, width: 200, height: 200, dropTarget: {}, layer: 0, z: 1 });
    const high = createWidget({ id: 'high', type: 'holder', x: 100, y: 100, width: 200, height: 200, dropTarget: {}, layer: 0, z: 10 });
    const token = createWidget({ id: 'tok', type: 'basic', x: 150, y: 150, width: 40, height: 40 });

    token.dropTargets = [ low, high ];
    token._buildDropTargetSnapshot();
    expect(token._findDropTargetPureJS({ x: 170, y: 170 })).toBe(high);

    // Fallback overlap test: midpoint outside both, overlapping both, closer to left holder center
    const left = createWidget({ id: 'left', type: 'holder', x: 0, y: 100, width: 100, height: 100, dropTarget: {} });
    const right = createWidget({ id: 'right', type: 'holder', x: 140, y: 100, width: 100, height: 100, dropTarget: {} });
    token.applyDelta({ x: 80, y: 125, width: 80, height: 50 }); // center=(120, 150), overlaps both [0..100] and [140..240]
    token.dropTargets = [ left, right ];
    token._buildDropTargetSnapshot();
    // Tie goes to closer center (move slightly left -> center=110)
    token.applyDelta({ x: 70, y: 125 });
    expect(token._findDropTargetPureJS({ x: 110, y: 150 })).toBe(left);
    // Move slightly right -> center=130
    token.applyDelta({ x: 90, y: 125 });
    expect(token._findDropTargetPureJS({ x: 130, y: 150 })).toBe(right);
  });

  test('snapshot invalidates automatically when a drop target moves mid-drag', () => {
    const holder = createWidget({ id: 'h1', type: 'holder', x: 100, y: 100, width: 100, height: 100, dropTarget: {} });
    const token = createWidget({ id: 'tok', type: 'basic', x: 125, y: 125, width: 50, height: 50 });

    token.dropTargets = [ holder ];
    token._buildDropTargetSnapshot();
    expect(token._findDropTargetPureJS({ x: 150, y: 150 })).toBe(holder);

    // Holder moves far away mid-drag
    holder.applyDelta({ x: 500, y: 500 });
    expect(token._findDropTargetPureJS({ x: 150, y: 150 })).toBeNull();
  });
});
