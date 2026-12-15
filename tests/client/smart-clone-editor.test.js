import fs from 'fs';
import { jest } from '@jest/globals';

// These files share one scope in the editor bundle. Exercise their integration
// with the real picker and selection code, without starting a room server.
const source = [
  'client/js/editor/selection.js',
  'client/js/editor/smartClone.js',
  'client/js/editor/controls/widgetselection.js',
  'client/js/editor/sidebar/properties.js'
].map(file => fs.readFileSync(file, 'utf8').replace(/^export /gm, '')).join('\n');

function editor() {
  document.body.innerHTML = '<div id="editorDragToolbar"></div><div id="panel"></div>';
  const noop = () => {};
  const globals = {
    widgets: new Map(),
    toolbarButtons: [],
    dragToolbarButtons: [],
    sidebarModules: [],
    SidebarModule: class {},
    $: (selector, parent = document) => parent.querySelector(selector),
    getRoomRectangle: () => ({ left: 0, right: 1600, bottom: 1000 }),
    selectionBarSelectionChanged: noop,
    updateSelectionBars: noop,
    jeWidgetHighlightingEnabled: () => true,
    cancelAudioPicker: jest.fn(),
    closeEditorPopups: jest.fn(),
    selectionBarDeltaReceived: jest.fn(),
    deckEditorReceiveDelta: jest.fn(),
    deckEditorStateReplaced: jest.fn(),
    aiRoutineDeltaReceived: jest.fn(),
    aiForgetAllResults: jest.fn(),
    selectionBarStateReceived: jest.fn(),
    widgetFilter: predicate => [...globals.widgets.values()].filter(predicate),
    viewportConfig: { targetWidth: 1600, targetHeight: 1000 },
    renderSelectionBar: target => {
      const dom = document.createElement('div');
      target.appendChild(dom);
      return { dom };
    }
  };
  const scope = new Function(...Object.keys(globals), source + `;
    return { setSelection, selectWidgetsInRoom, startWidgetPicker,
      handleWidgetPickerSelection, receiveStateFromServer, PropertiesModule,
      selection: () => selectedWidgets };
  `)(...Object.values(globals));
  globals.sidebarModules.push({
    onSelectionChanged: selection => scope.handleWidgetPickerSelection(selection),
    onStateReceived: jest.fn()
  });
  const widget = (id, state = {}) => {
    const w = {
      id, state,
      domElement: document.createElement('div'),
      get: property => property == 'id' ? id : state[property],
      setHighlighted: noop
    };
    globals.widgets.set(id, w);
    return w;
  };
  return { ...scope, ...globals, widget };
}

test('selecting clone children edits their clone and only closes popups when the effective selection changes', () => {
  const e = editor();
  const clone = e.widget('clone', { editorSmartClone: {} });
  const child = e.widget('child', { parent: clone.id });
  const sibling = e.widget('sibling', { parent: clone.id });

  e.setSelection([child, sibling]);
  expect(e.selection()).toEqual([clone]);
  e.cancelAudioPicker.mockClear();
  e.closeEditorPopups.mockClear();
  e.setSelection([sibling]);
  expect(e.cancelAudioPicker).not.toHaveBeenCalled();
  expect(e.closeEditorPopups).not.toHaveBeenCalled();

  e.setSelection([e.widget('other')]);
  expect(e.cancelAudioPicker).toHaveBeenCalledTimes(1);
  expect(e.closeEditorPopups).toHaveBeenCalledTimes(1);
});

test('a room picker can pick a clone child with a band and restore its own selection', () => {
  const e = editor();
  const target = e.widget('target');
  const clone = e.widget('clone', { editorSmartClone: {} });
  const child = e.widget('child', { parent: clone.id });
  const picked = jest.fn();
  e.setSelection([target]);
  e.cancelAudioPicker.mockClear();
  e.closeEditorPopups.mockClear();
  e.startWidgetPicker(target, picked);

  e.selectWidgetsInRoom(() => e.setSelection([child]));
  expect(picked).toHaveBeenCalledWith(target, [child]);
  expect(e.selection()).toEqual([target]);
  expect(e.cancelAudioPicker).not.toHaveBeenCalled();
  expect(e.closeEditorPopups).not.toHaveBeenCalled();
});

test('a replacement state clears dead selection before notifying sidebar modules', () => {
  const e = editor();
  e.setSelection([e.widget('old')]);
  e.widgets.clear();
  const selectionsAtState = [];
  e.sidebarModules[0].onStateReceived = () => selectionsAtState.push(e.selection());

  e.receiveStateFromServer({});
  expect(selectionsAtState).toEqual([[]]);
  expect(e.deckEditorStateReplaced).toHaveBeenCalledTimes(1);
  expect(e.aiForgetAllResults).toHaveBeenCalledTimes(1);
  expect(e.selectionBarStateReceived).toHaveBeenCalledTimes(1);
});

test('mixed selection keeps smart clone controls separate from ordinary multi-widget editing', () => {
  const e = editor();
  const panel = Object.create(e.PropertiesModule.prototype);
  Object.assign(panel, {
    moduleDOM: document.querySelector('#panel'),
    cssEditorState: new Map(),
    clearGridPreview() {},
    clearDragLimitPreview() {},
    clearFaceRowRefresh() {},
    circleAlignMatchesSelection: () => true,
    renderForSmartClone: jest.fn(),
    renderForMulti: jest.fn(),
    addDeck: jest.fn()
  });
  const clone = e.widget('clone', { editorSmartClone: {} });
  const first = e.widget('first');
  const second = e.widget('second');

  panel.onSelectionChangedWhileActive([clone, first, second]);
  expect(panel.renderForSmartClone).toHaveBeenCalledWith(clone);
  expect(panel.renderForMulti).toHaveBeenCalledWith([first, second]);
  // A deck in a mixed selection must not hand the entire panel to the deck
  // editor and discard the smart clone controls alongside it.
  const deck = e.widget('deck', { type: 'deck' });
  panel.onSelectionChangedWhileActive([clone, deck]);
  expect(panel.renderForMulti).toHaveBeenLastCalledWith([deck]);
  panel.onSelectionChangedWhileActive([clone]);
  expect(panel.addDeck).not.toHaveBeenCalled();
});
