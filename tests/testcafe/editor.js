import { ClientFunction, Selector } from 'testcafe';

import { compareState, expectEventually, getMeta, getStateObject, prepareClient, setName, setRoomState, setupTestEnvironment } from './test-util.js';

setupTestEnvironment();

// Which modules edit mode comes up with depends on what the browser has stored and on whether the
// window has room for a panel next to the board, and both survive a test. Every test that expects
// the properties module to be open therefore states its own window size and editor state instead of
// inheriting them from whichever test ran before it.
const setEditorState = ClientFunction(state => {
  if(state)
    localStorage.setItem('editorState', JSON.stringify(state));
  else
    localStorage.removeItem('editorState');
});

const moduleWidth = ClientFunction(() => document.querySelector('#editorModules').getBoundingClientRect().width);

// the editor state of a test that wants the properties module open the way the user opens it, rather
// than as the panel edit mode opens on its own the very first time (which sizes itself to its content)
const propertiesModuleOpen = { modules: { 'Edit Widgets': 'editorModuleTopLeft' } };
// edit mode imports itself on the first click of the edit button, so waiting for the module the state
// above restores is what tells "the editor is there" from "the click has not arrived yet"
const propertiesModule = Selector('#editorModuleTopLeft.tune');

// Where the board sits in the window, so a test can put the pointer on a board coordinate
const boardGeometry = ClientFunction(() => {
  const surface = document.getElementById('topSurface').getBoundingClientRect();
  const room = document.getElementById('roomArea').getBoundingClientRect();
  return { left: surface.left - room.left, top: surface.top - room.top, scale: surface.width/1600 };
});

// Selecting more than one widget means dragging a rubber band around them: a click in the room
// always selects the single widget under it.
async function bandSelect(t, x1, y1, x2, y2) {
  const geometry = await boardGeometry();
  const point = (x, y) => ({ x: Math.round(geometry.left + x*geometry.scale), y: Math.round(geometry.top + y*geometry.scale) });
  const from = point(x1, y1), to = point(x2, y2);
  await t.drag('#roomArea', to.x - from.x, to.y - from.y, { offsetX: from.x, offsetY: from.y, speed: 0.5 });
}

test('Edit mode opens the Edit Widgets module when no module is remembered', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .expect(Selector('#editorSidebar button[icon=tune].active').exists).ok()
    // sized to its content, not to the 50/50 split a module the user opens gets
    .expect(Selector('body.defaultEditorModuleWidth').exists).ok()
    .expect(moduleWidth()).lte(420)
    // opening a module by hand hands the width back to the resizer
    .click('#editorSidebar button[icon=data_object]')
    .expect(Selector('body.defaultEditorModuleWidth').exists).notOk()
    .expect(moduleWidth()).gt(420);
  await setEditorState(null);
});

test('Edit mode restores the remembered module instead of the default one', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .expect(Selector('#editorModuleTopLeft.tune').exists).notOk();
  await setEditorState(null);
});

// closing every module deletes the last entry, so only the flag tells "I closed
// them all" apart from "I have never been here"
test('Edit mode leaves the modules closed once the default has been opened before', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: {}, defaultModuleOpened: true });
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorToolbar > div > [icon=add]').exists).ok() // edit mode has loaded
    .expect(Selector('#editorModuleTopLeft.tune').exists).notOk()
    .expect(Selector('#editor.moduleActive').exists).notOk();
  await setEditorState(null);
});

// there the panel is a fullscreen overlay, so opening it by default would hide
// the room the user just went to edit
test('Edit mode skips the default module in the narrow-window layout', async t => {
  await t.resizeWindow(900, 600);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorToolbar > div > [icon=add]').exists).ok() // edit mode has loaded
    .expect(Selector('#editorModuleTopLeft.tune').exists).notOk()
    .expect(Selector('#editor.moduleActive').exists).notOk();
  await setEditorState(null);
});

// a portrait window showing a landscape board asks the user to rotate the device,
// which is more useful than a properties panel covering that message
test('Edit mode skips the default module in a portrait window', async t => {
  await t.resizeWindow(410, 845);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorToolbar > div > [icon=add]').exists).ok() // edit mode has loaded
    .expect(Selector('#editorModuleTopLeft.tune').exists).notOk()
    .expect(Selector('#editor.moduleActive').exists).notOk();
  await setEditorState(null);
});

// the module that opens itself is closed the same way every other one is: with
// the sidebar button that opened it. There is no close button in the panel.
test('A module is closed again through its sidebar button', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .expect(Selector('#editorModuleTopLeft .moduleCloseButton').exists).notOk()
    .click('#editorSidebar button[icon=tune]')
    .expect(Selector('#editorModuleTopLeft.tune').exists).notOk()
    .expect(Selector('#editor.moduleActive').exists).notOk()
    .expect(Selector('#editorSidebar button[icon=tune].active').exists).notOk();
  await setEditorState(null);
});

// The toolbar's undo button cuts the undo protocol short behind the History module's back, so the
// rows the module has rendered describe entries that are no longer in the protocol. They stay in
// the list as the states the undo stepped over, which is what makes a toolbar undo redoable, and
// the module must not write to a row that has no entry behind it - the next change of any kind,
// and a second undo in a row, both land on exactly that row.
test('Undoing from the toolbar keeps the History module in sync', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { History: 'editorModuleTopLeft' } });
  await setName(t);

  const historyRows = Selector('.undoEntry');
  const undoButton = Selector('#editorToolbar [icon=undo]');
  const widgetCount = ClientFunction(() => widgets.size);
  const protocolLength = ClientFunction(() => getUndoProtocol().length);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.undo').exists).ok();

  // the room states the client loaded with - one per state message it has seen so far
  const rowsBefore = await historyRows.count;
  await t
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-line')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-holder')
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(widgetCount()).eql(5) // the widget of the room state, the line with its two stops, the holder
    // an undo steps back through the list instead of dropping what it undid: the row stays and the
    // one below it becomes the active one
    .click(undoButton)
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(1).hasClass('active')).ok()
    .expect(widgetCount()).eql(4)
    // so clicking the row again takes the undo back
    .click(historyRows.nth(0))
    .expect(historyRows.nth(0).hasClass('active')).ok()
    .expect(widgetCount()).eql(5)
    // the sequence the crash reports arrived from: one undo, and then a change of any kind - which
    // is what makes the state the undo stepped over unreachable, so its row is replaced
    .click(undoButton)
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-holder')
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(0).hasClass('active')).ok()
    .expect(widgetCount()).eql(5)
    // and the other one: two undos in a row
    .click(undoButton)
    .click(undoButton)
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(2).hasClass('active')).ok()
    .expect(widgetCount()).eql(1);

  // the first entry is the room as it was loaded, so the button turns off once it is the
  // only one left and clicking it would do nothing
  for(let entries = await protocolLength(); entries > 1; --entries)
    await t.expect(undoButton.hasAttribute('disabled')).notOk().click(undoButton);
  await t
    .expect(undoButton.hasAttribute('disabled')).ok()
    // everything the button undid is still listed, so the newest row brings all of it back
    .click(historyRows.nth(0))
    .expect(widgetCount()).eql(5)
    .expect(undoButton.hasAttribute('disabled')).notOk();
  await setEditorState(null);
});

// A row click cuts the protocol short as well, but keeps the rows above it in the DOM so the user
// can return to that future state - so those rows have to survive until the next change makes them
// unreachable, and go when it arrives.
test('Clicking a History row returns to that state and keeps the newer rows until a new change', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { History: 'editorModuleTopLeft' } });
  await setName(t);

  const historyRows = Selector('.undoEntry');
  const widgetCount = ClientFunction(() => widgets.size);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.undo').exists).ok();

  const rowsBefore = await historyRows.count;
  await t
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-line')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-holder')
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(widgetCount()).eql(5)
    // the newest row is the first one in the panel, so the second one is the line
    .click(historyRows.nth(1))
    .expect(widgetCount()).eql(4)
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(1).hasClass('active')).ok()
    // the row of the holder is still there and returns the room to that future state
    .click(historyRows.nth(0))
    .expect(widgetCount()).eql(5)
    .expect(historyRows.nth(0).hasClass('active')).ok()
    // going back once more and then adding a widget makes that state unreachable, so its row is
    // replaced by the one of the new change
    .click(historyRows.nth(1))
    .expect(widgetCount()).eql(4)
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-holder')
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(widgetCount()).eql(5)
    .expect(historyRows.nth(0).hasClass('active')).ok()
    .click('#editorToolbar [icon=undo]')
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(1).hasClass('active')).ok()
    .expect(widgetCount()).eql(4);
  await setEditorState(null);
});

// The panel only hears about a change while edit mode is open, and a complete room state does
// not reach it at all - both leave the list describing an older protocol than the room is in. The
// undo button steps back through that list, so it has to be caught up before it is used again.
test('The History module catches up on changes it did not see', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { History: 'editorModuleTopLeft' } });
  await setName(t);

  const historyRows = Selector('.undoEntry');
  const undoButton = Selector('#editorToolbar [icon=undo]');
  const widgetX = ClientFunction(() => widgets.get('widget').get('x'));
  const moveWidget = ClientFunction(() => widgets.get('widget').set('x', 400));
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.undo').exists).ok();

  const rowsBefore = await historyRows.count;
  await t
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-holder')
    .expect(historyRows.count).eql(rowsBefore+1)
    // leave edit mode, change something while playing and come back: the change is listed and is
    // the state the room is in, so undoing it takes the widget back instead of adding a row of
    // its own for the undo
    .click('#editorToolbar [icon=close]')
    .expect(Selector('body').hasClass('edit')).notOk();
  await moveWidget();
  await t
    .click('#editButton')
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(0).hasClass('active')).ok()
    .click(undoButton)
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(1).hasClass('active')).ok()
    .expect(widgetX()).eql(200);

  // a complete room state is an entry of the protocol as well, so the list takes it the same way -
  // it replaces the row of the state the undo above stepped over, which it just made unreachable
  await setRoomState({
    other: { id: 'other', type: 'basic', x: 100, y: 100 }
  });
  await t
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(0).hasClass('active')).ok()
    .expect(historyRows.nth(0).innerText).contains('complete room state')
    .click(undoButton)
    .expect(historyRows.count).eql(rowsBefore+2)
    .expect(historyRows.nth(1).hasClass('active')).ok();
  await setEditorState(null);
});

test('Smart clone lifecycle', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    base: { id: 'base', type: 'basic', classes: 'baseA' },
    scoreboard: { id: 'scoreboard', type: 'scoreboard', scoreProperty: 'points' },
    source: { id: 'source', type: 'basic', width: 140 },
    sourceDice: { id: 'sourceDice', type: 'dice', parent: 'source', activeFace: 1, rollCount: 2 },
    sourceSeat: { id: 'sourceSeat', type: 'seat', parent: 'source', index: 1, points: 10 },
    sourceChild: { id: 'sourceChild', type: 'basic', parent: 'source', text: 'literal[' },
    clone: {
      id: 'clone',
      type: 'basic',
      x: 200,
      editorSmartClone: { replaces: { 'literal[': 'value$&' } },
      inheritFrom: {
        source: [ '!x', '!y', '!rotation', '!parent', '!dragging', '!hoverParent', '!owner', '!hoverTarget' ],
        base: [ 'classes' ]
      }
    },
    cloneDice: {
      id: 'cloneDice',
      type: 'dice',
      parent: 'clone',
      activeFace: 5,
      rollCount: 7,
      inheritFrom: { sourceDice: [ '!parent', '!x', '!y', '!dragging', '!hoverParent', '!owner', '!hoverTarget', '!activeFace', '!rollCount' ] }
    },
    cloneSeat: {
      id: 'cloneSeat',
      type: 'seat',
      parent: 'clone',
      index: 2,
      points: 4,
      inheritFrom: { sourceSeat: [ '!parent', '!x', '!y', '!dragging', '!hoverParent', '!owner', '!hoverTarget', '!points', '!player', '!color', '!turn', '!index' ] }
    },
    cloneChild: { id: 'cloneChild', type: 'basic', parent: 'clone', inheritFrom: 'sourceChild' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);
  await t.click('#editButton');
  await t.expect(Selector('#editorSelection').exists).ok();
  await ClientFunction(() => {
    batchStart();
    return widgets.get('sourceDice').set('activeFace', 3)
      .then(() => widgets.get('sourceDice').set('rollCount', 4))
      .then(() => widgets.get('sourceSeat').set('points', 12))
      .then(() => batchEnd());
  })();
  await t.wait(100);

  const independentState = await ClientFunction(() => ({
    activeFace: widgets.get('cloneDice').get('activeFace'),
    rollCount: widgets.get('cloneDice').get('rollCount'),
    points: widgets.get('cloneSeat').get('points'),
    replacedText: widgets.get('cloneChild').get('text')
  }))();
  await t.expect(independentState).eql({ activeFace: 5, rollCount: 7, points: 4, replacedText: 'value$&' });

  await ClientFunction(() => widgets.get('sourceChild').set('parent', null))();
  await t.wait(100);
  await t.expect(ClientFunction(() => widgets.has('cloneChild'))()).notOk();

  await t
    .expect(propertiesModule.exists).ok()
    .rightClick('#w_clone')
    .click('#editorModules .active.tune [icon=link_off]')
    .wait(100);

  await ClientFunction(() => {
    batchStart();
    return widgets.get('source').set('width', 180)
      .then(() => widgets.get('base').set('classes', 'baseB'))
      .then(() => batchEnd());
  })();
  await t.wait(100);

  const unlinkedState = await ClientFunction(() => ({
    width: widgets.get('clone').get('width'),
    classes: widgets.get('clone').get('classes'),
    inheritFrom: widgets.get('clone').get('inheritFrom'),
    hasEditorSmartClone: Object.prototype.hasOwnProperty.call(widgets.get('clone').state, 'editorSmartClone')
  }))();
  await t.expect(unlinkedState).eql({
    width: 140,
    classes: 'baseB',
    inheritFrom: { base: [ 'classes' ] },
    hasEditorSmartClone: false
  });
  await setEditorState(null);
});

test('Pan in edit mode while holding Space', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: {
      id: 'widget',
      type: 'basic',
      x: 200,
      y: 200
    }
  });
  await ClientFunction(prepareClient)();
  await setName(t);
  await t.click('#editButton');
  await t.expect(Selector('#editorSelection').exists).ok();

  const result = await ClientFunction(() => {
    const zoomSlider = document.querySelector('#zoomSlider');
    zoomSlider.value = 20;
    zoomSlider.dispatchEvent(new Event('input', { bubbles: true }));
    const widget = document.querySelector('#w_widget');
    const widgetLeft = widget.style.left;
    const panBeforeDrag = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--roomPanX'));
    window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'Space', key: ' ' }));
    widget.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 300, clientY: 300 }));
    document.body.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 1, clientX: 250, clientY: 260 }));
    const panAfterDrag = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--roomPanX'));
    window.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, code: 'Space', key: ' ' }));
    widget.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: 250, clientY: 260 }));
    return {
      panDelta: panAfterDrag - panBeforeDrag,
      selectionActive: document.querySelector('#editorSelection').classList.contains('active'),
      widgetMoved: widget.style.left !== widgetLeft
    };
  })();

  await t.expect(result).eql({ panDelta: -50, selectionActive: false, widgetMoved: false });
});

test('Renaming a widget keeps its color controls clear and it movable', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    old: { id: 'old', type: 'basic', x: 200, y: 200, movable: true, movableInEdit: true }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await ClientFunction(() => {
    window.renamedWidgetErrors = [];
    window.addEventListener('error', event => window.renamedWidgetErrors.push(String(event.error || event.message)));
  })();
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_old')
    // the icon color only paints something once there is an icon (or a class
    // or css reading --color), so its chip is not offered on a plain widget
    .expect(Selector('.colorFlexRow label.iconOnly').count).eql(4)
    .expect(Selector('.colorFlexRow label.iconOnly').filterVisible().count).eql(3)
    .expect(Selector('[aria-label="Widget id"]').exists).ok()
    .typeText('[aria-label="Widget id"]', 'new', { replace: true })
    .pressKey('enter')
    .expect(Selector('#w_new').exists).ok();

  const colorControlTitles = await ClientFunction(() =>
    Array.from(document.querySelectorAll('.colorFlexRow .colorInput')).map(input => ({
      label: input.querySelector('label').getAttribute('title'),
      swatch: input.querySelector('.propertyPreviewButton').getAttribute('title'),
      info: !!input.querySelector('.info-button')
    }))
  )();
  await t.expect(colorControlTitles).eql([
    { label: null, swatch: null, info: false },
    // the background names the declaration it writes, which is not the one a
    // game may already keep its color in
    { label: null, swatch: null, info: true },
    { label: null, swatch: null, info: false },
    // the icon color says what it paints, since it is the one chip that is
    // only there for some widgets
    { label: null, swatch: null, info: true }
  ]);

  const result = await ClientFunction(() => {
    const widget = document.querySelector('#w_new');
    widget.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2, buttons: 2, clientX: 250, clientY: 250 }));
    return new Promise(resolve => setTimeout(() => {
      document.body.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, button: 2, buttons: 2, clientX: 290, clientY: 280 }));
      setTimeout(() => {
        widget.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2, clientX: 290, clientY: 280 }));
        setTimeout(() => resolve({
          x: widgets.get('new') && widgets.get('new').get('x'),
          y: widgets.get('new') && widgets.get('new').get('y'),
          errors: window.renamedWidgetErrors
        }), 50);
      }, 50);
    }, 50));
  })();

  await t.expect(result.errors).eql([]);
  await t.expect(result.x).notEql(200);
  await t.expect(result.y).notEql(200);
});

test('Renaming a widget only changes the widget id in PROPERTY references', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    loadstagebutton: { id: 'loadstagebutton', type: 'button', x: 200, y: 200, crocstage: 7 },
    reader: { id: 'reader', type: 'button', x: 400, y: 200, clickRoutine: [
      'var crocstage = ${PROPERTY crocstage OF loadstagebutton}',
      'var both = ${PROPERTY loadstagebutton OF loadstagebutton} + ${PROPERTY crocstage OF loadstagebutton}',
      { func: 'IF', condition: true, thenRoutine: [ 'var nested = ${PROPERTY crocstage OF loadstagebutton}' ] },
      'var other = ${PROPERTY crocstage OF anotherloadstagebutton}',
      'var local = ${PROPERTY loadstagebutton}',
      'var literal = "loadstagebutton"'
    ] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);
  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_loadstagebutton');

  for(const id of [ 'st', 'stage', 'OF', 'target' ]) {
    await t
      .typeText('[aria-label="Widget id"]', id, { replace: true })
      .pressKey('enter')
      .expect(Selector(`#w_${id}`).exists).ok();
    await expectEventually(t, async () => (await getStateObject()).reader.clickRoutine, [
      `var crocstage = \${PROPERTY crocstage OF ${id}}`,
      `var both = \${PROPERTY loadstagebutton OF ${id}} + \${PROPERTY crocstage OF ${id}}`,
      { func: 'IF', condition: true, thenRoutine: [ `var nested = \${PROPERTY crocstage OF ${id}}` ] },
      'var other = ${PROPERTY crocstage OF anotherloadstagebutton}',
      'var local = ${PROPERTY loadstagebutton}',
      'var literal = "loadstagebutton"'
    ]);
  }
  await setEditorState(null);
});

test('A rename that the browser commits twice does not claim the new id is taken', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    old: { id: 'old', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);
  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_old')
    .expect(Selector('[aria-label="Widget id"]').exists).ok();

  // Chrome commits an edited field with a change event, and depending on how
  // the field loses focus it can send a second one for the same edit, so a
  // rename must survive being asked for twice.
  const result = await ClientFunction(() => {
    const input = document.querySelector('[aria-label="Widget id"]');
    const alerts = [];
    const originalAlert = window.alert;
    window.alert = message => alerts.push(message);
    input.value = 'new';
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return new Promise(resolve => setTimeout(() => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      setTimeout(() => {
        window.alert = originalAlert;
        resolve({ alerts, renamed: widgets.has('new'), gone: !widgets.has('old') });
      }, 200);
    }, 500));
  })();

  await t.expect(result).eql({ alerts: [], renamed: true, gone: true });
});

// Committing a widget id and then blurring the input can hand the same change event to the client twice -
// Chrome does that once the rename has replaced the widget under the input. The second one must not be read
// as an attempt to take the id that the first one just created, whether it arrives after the rename or while
// it is still running. The waiter widget's id routine holds every rename open long enough for the latter.
const idRenameDelay = 1500;
const idRenameWaiter = { id: 'waiter', type: 'basic', x: 600, y: 200, idGlobalUpdateRoutine: [ { func: 'DELAY', milliseconds: idRenameDelay } ] };

// Commit a new id through the input and hand the same change event over a second time while the rename is
// still running, the way the browser does on the blur that follows the commit.
const commitIdTwice = ClientFunction((selector, newID, delay) => {
  const input = document.querySelector(selector);
  input.value = newID;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  setTimeout(() => input.dispatchEvent(new Event('change', { bubbles: true })), delay);
});

test('The id input renaming a widget does not claim the id is taken when its change event repeats', async t => {
  await t.setNativeDialogHandler(() => true);
  await t.resizeWindow(1280, 800);
  await setRoomState({
    old: { id: 'old', type: 'basic', x: 200, y: 200 },
    other: { id: 'other', type: 'basic', x: 400, y: 200 },
    waiter: idRenameWaiter
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_old')
    .expect(Selector('[aria-label="Widget id"]').exists).ok();

  // the input the rename is typed into: the panel draws a new one for the renamed widget, so a repeated
  // change event is one this element sends after the widget it was drawn for is gone
  await ClientFunction(() => { window.renamedIdInput = document.querySelector('[aria-label="Widget id"]'); })();

  await t
    .typeText('[aria-label="Widget id"]', 'new', { replace: true })
    .pressKey('enter')
    .expect(Selector('#w_new').exists).ok({ timeout: 10000 })
    .expect(Selector('[aria-label="Widget id"]').value).eql('new');

  await ClientFunction(() => window.renamedIdInput.dispatchEvent(new Event('change', { bubbles: true })))();
  await t.wait(500);

  const widgetIDs = ClientFunction(()=>Array.from(widgets.keys()).sort());
  await t.expect(await t.getNativeDialogHistory()).eql([]);
  await t.expect(await widgetIDs()).eql([ 'new', 'other', 'waiter' ]);

  // Escape restores the id the input stands for now, not the one the widget carried when the panel was drawn.
  // Dispatched without bubbling so the editor's own Escape handling doesn't drop the selection along with it.
  const escapeIdInput = ClientFunction(() => {
    const input = document.querySelector('[aria-label="Widget id"]');
    input.value = 'discarded';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    return input.value;
  });
  await t.expect(await escapeIdInput()).eql('new');

  // an id that really is taken still says so and puts the input back
  await t
    .typeText('[aria-label="Widget id"]', 'other', { replace: true })
    .pressKey('enter');
  await t.expect((await t.getNativeDialogHistory())[0].text).eql('A widget with the id "other" already exists. Please choose a different id.');
  await t
    .expect(Selector('[aria-label="Widget id"]').value).eql('new')
    .expect(await widgetIDs()).eql([ 'new', 'other', 'waiter' ]);

  // the repeat arriving mid-rename: the new id exists at that point, so it is the one that used to alert
  await commitIdTwice('[aria-label="Widget id"]', 'renamed', Math.round(idRenameDelay / 3));
  // the widget is out of the room while the rename runs, so the panel says what it is waiting for instead of
  // falling back to the module that offers to add a widget
  await t
    .expect(Selector('.renameInProgress').innerText).eql('Renaming new to renamed…')
    .expect(Selector('.noSelectionButton').exists).notOk()
    .expect(Selector('#w_renamed').exists).ok({ timeout: 10000 })
    .wait(1000)
    .expect((await t.getNativeDialogHistory()).length).eql(1) // still only the one the taken id put there
    .expect(await widgetIDs()).eql([ 'other', 'renamed', 'waiter' ]);
});

// The deck editor's inline deck-id field commits the same way and renames through the same helper, so the
// repeated change event reaches it too.
test('The deck editor id field does not start a second rename when its change event repeats', async t => {
  await t.setNativeDialogHandler(() => true);
  await t.resizeWindow(1280, 800);
  await setRoomState({ waiter: idRenameWaiter });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();
  const currentDeckID = ClientFunction(() => {
    let id = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') id = w.get('id'); });
    return id;
  });
  await t.expect(currentDeckID()).notEql(null, { timeout: 10000 }); // every widget added waits for the id routine
  const deckID = await currentDeckID();

  await t
    .click(`#w_${deckID}`)
    .click('#propertiesOpenDeckEditor')
    .expect(Selector('.deckEditorTreeDeckId').exists).ok()
    .click('.deckEditorTreeDeckId') // also selects the deck node, which redraws the tree and the field
    .wait(300);

  await commitIdTwice('.deckEditorTreeDeckId', 'renamedDeck', Math.round(idRenameDelay / 3));
  await t
    .expect(ClientFunction(()=>widgets.has('renamedDeck'))()).ok({ timeout: 10000 })
    .wait(1000)
    .expect(await t.getNativeDialogHistory()).eql([])
    .expect(ClientFunction(deckID=>widgets.has(deckID))(deckID)).notOk()
    .expect(Selector('.deckEditorTreeDeckId').value).eql('renamedDeck');
  await t.pressKey('esc');
});

// updateWidgetId runs game-authored id routines, so it can throw halfway through a rename. What it must not
// leave behind is the state the rename put up for its own duration: the editor ignores every delta while a
// rename of its deck runs, and the delta batch it opened swallows every later edit until it is closed.
test('A deck rename that throws leaves neither the deck editor nor its deltas stuck', async t => {
  await t.setNativeDialogHandler(() => true);
  await t.resizeWindow(1280, 800);
  await setRoomState({});
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();
  const currentDeckID = ClientFunction(() => {
    let id = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') id = w.get('id'); });
    return id;
  });
  await t.expect(currentDeckID()).notEql(null, { timeout: 10000 });
  const deckID = await currentDeckID();

  await t
    .click(`#w_${deckID}`)
    .click('#propertiesOpenDeckEditor')
    .expect(Selector('.deckEditorTreeDeckId').exists).ok()
    .click('.deckEditorTreeDeckId')
    .wait(300);

  // fail the rename where it hurts: after the batch was opened and with the deck already taken apart
  await ClientFunction(() => {
    window.originalUpdateWidgetId = window.updateWidgetId;
    window.updateWidgetId = _=>Promise.reject(new Error('rename failed'));
  })();
  await t
    .typeText('.deckEditorTreeDeckId', 'failedRename', { replace: true })
    .pressKey('enter')
    .wait(500);
  await t.expect((await t.getNativeDialogHistory())[0].text).eql('Could not rename deck: Error: rename failed');
  await t
    .expect(Selector('.deckEditorTreeDeckId').value).eql(deckID)
    .expect(Selector('.deckEditorTreeDeckId').hasAttribute('disabled')).notOk();

  await ClientFunction(() => { window.updateWidgetId = window.originalUpdateWidgetId; })();
  await t
    .click('.deckEditorTreeDeckId') // the tree was redrawn, so let the click settle before typing into it
    .wait(300)
    .typeText('.deckEditorTreeDeckId', 'workingRename', { replace: true })
    .pressKey('enter')
    .expect(ClientFunction(()=>widgets.has('workingRename'))()).ok({ timeout: 10000 });
  // the server seeing it is what tells an open batch from a closed one - a leaked one keeps the delta local
  await expectEventually(t, async _=>Object.keys(await getStateObject()).includes('workingRename'), true,
    'the rename after the failed one reaches the server');
  await t.pressKey('esc');
});

test('The background color is set where the image on the widget survives it', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    tile: {
      id: 'tile', type: 'basic', x: 200, y: 200, width: 200, height: 200,
      css: { background: 'steelblue', 'background-image': 'url("/i/cards-default/2B.svg")', 'background-size': 'contain' }
    }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const tileCSS = ClientFunction(() => widgets.get('tile').get('css'));
  const paintedSize = ClientFunction(() => getComputedStyle(document.querySelector('#w_tile')).backgroundSize);
  const backgroundRow = Selector('#editorModules .colorInput').find('label[data-label=Background]').parent('.colorInput');
  // the pickers of a color row open in a shared area below it, not inside the input
  const backgroundPicker = Selector('#editorModules .propertyPicker.colorPicker').filterVisible();

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_tile')
    .click(backgroundRow.find('.propertyPreviewButton'))
    // a color a game keeps in the background shorthand is read from there...
    .expect(backgroundPicker.find('.colorHexInput').value).eql('steelblue')
    .typeText(backgroundPicker.find('.colorHexInput'), '#112233', { replace: true })
    // ...and written to the longhand, which leaves the image and its scaling alone
    .expect(tileCSS()).eql({ 'background-image': 'url("/i/cards-default/2B.svg")', 'background-size': 'contain', 'background-color': '#112233' })
    .expect(paintedSize()).eql('contain');
});

test('Dice faces have their own icon, image scale and CSS controls', async t => {
  // Keep this at the narrow layout from the review so the controls remain
  // useful in the smallest supported properties sidebar.
  await t.resizeWindow(410, 845);
  await setRoomState({
    die: {
      id: 'die', type: 'dice', x: 200, y: 200, width: 100, height: 100,
      faces: [ { icon: 'casino' }, { image: '/i/game-pieces/2D/Checkers-2D.svg', imageScale: 1.4 }, { text: 'A' } ]
    }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const diceState = ClientFunction(() => JSON.stringify(widgets.get('die').state));
  const matchingFaceValueWidths = ClientFunction(() => {
    const rows = document.querySelectorAll('#editorModules .diceFaceRow');
    const iconScale = rows[0].querySelector('.numberInput input');
    const text = rows[2].querySelector('.textInput input');
    return Math.abs(iconScale.getBoundingClientRect().width - text.getBoundingClientRect().width) < 1;
  });
  const compactFaceLayout = ClientFunction(() => {
    const rows = document.querySelectorAll('#editorModules .diceFaceRow');
    const preview = rows[0].querySelector('.diceFacePreview').getBoundingClientRect();
    const icon = rows[0].querySelector('.propertyPreviewButton').getBoundingClientRect();
    const image = rows[1].querySelector('.propertyPreviewButton').getBoundingClientRect();
    const main = rows[0].querySelector('.diceFaceMain').getBoundingClientRect();
    const toggle = rows[0].querySelector('.diceFaceCssToggle');
    const genericInput = document.querySelector('#editorModules .genericAddPropertyRow input');
    return {
      previewsMatch: [ icon, image ].every(rect => Math.abs(rect.width - preview.width) < 1 && Math.abs(rect.height - preview.height) < 1),
      previewCentered: Math.abs((preview.top + preview.height / 2) - (main.top + main.height / 2)) < 1,
      cssUsesSectionHeader: toggle.classList.contains('collapsibleHeader'),
      nativeSuggestionList: !!genericInput.getAttribute('list'),
      extraSuggestionButtons: document.querySelectorAll('#editorModules .genericAddPropertyRow .suggestionListButton').length
    };
  });
  const setAllImageScale = ClientFunction(() => {
    const input = document.querySelector('#editorModules .diceImageScale input');
    input.value = '0.7';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const rows = Selector('#editorModules .diceFaceRow');
  await t
    .click('#editButton')
    // portrait window, so this is one of the layouts where the module does not open by default
    .click('#editorSidebar [icon=tune]')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_die')
    // Background, pips/icon and border no longer repeat generic color help.
    .expect(Selector('#editorModules .diceSharedColors .info-button').count).eql(0)
    // Shared face colors live once above the list. Turning one off gives
    // every face its own matching swatch instead of repeating all three.
    .expect(Selector('#editorModules .diceSharedColors .colorFlexRow .propertyInput').count).eql(3)
    .expect(rows.nth(0).find('.colorFlexRow .propertyInput').count).eql(0)
    .click(Selector('#editorModules .diceColorLockChecks label.switchbox').nth(0))
    .expect(Selector('#editorModules .diceSharedColors .colorFlexRow .propertyInput').count).eql(2)
    .expect(rows.nth(0).find('.colorFlexRow .propertyInput').count).eql(1)
    .expect(matchingFaceValueWidths()).ok()
    .expect(rows.nth(0).find('.diceFaceCssToggle .collapseArrow').exists).ok()
    .expect(rows.nth(0).find('.diceFaceCssToggle').textContent).eql('CSS')
    .expect(compactFaceLayout()).eql({
      previewsMatch: true,
      previewCentered: true,
      cssUsesSectionHeader: true,
      nativeSuggestionList: true,
      extraSuggestionButtons: 0
    })
    .typeText(rows.nth(0).find('.numberInput input[type=number]'), '1.5', { replace: true })
    .expect(diceState()).contains('{"icon":{"name":"casino","scale":1.5}}')
    // An image face has a local override, while the all-faces control removes
    // it and writes the shared dice property.
    .expect(rows.nth(1).find('.numberInput input').value).eql('1.4');
  await setAllImageScale();
  await t
    .expect(diceState()).contains('"imageScale":0.7')
    .expect(diceState()).notContains('"image":"/i/game-pieces/2D/Checkers-2D.svg","imageScale"')
    // Face CSS starts folded and stays on the one face, not on the dice as a whole.
    .expect(rows.nth(0).find('.diceFaceCSS textarea').exists).notOk()
    .click(rows.nth(0).find('.diceFaceCssToggle'))
    .typeText(rows.nth(0).find('.diceFaceCSS textarea'), 'opacity: 0.5')
    .expect(diceState()).contains('"faceCSS":"opacity: 0.5"')
    // Other properties is always present and can seed a new generic row.
    .expect(ClientFunction(() => [ ...document.querySelectorAll('#editorModules .genericAddPropertyRow option') ].some(option => /Routine$/.test(option.value)))()).notOk()
    .typeText('#editorModules .genericAddPropertyRow input', 'customValue')
    .pressKey('enter')
    .expect(diceState()).contains('"customValue":""');
});

test('Space does not interrupt an active edit-mode widget drag', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: {
      id: 'widget',
      type: 'basic',
      x: 200,
      y: 200
    }
  });
  await ClientFunction(prepareClient)();
  await setName(t);
  await t.click('#editButton');
  await t.expect(Selector('#editorSelection').exists).ok();

  const result = await ClientFunction(() => {
    const zoomSlider = document.querySelector('#zoomSlider');
    zoomSlider.value = 20;
    zoomSlider.dispatchEvent(new Event('input', { bubbles: true }));
    const widget = document.querySelector('#w_widget');
    const panBeforeDrag = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--roomPanX'));
    widget.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 2, buttons: 2, clientX: 300, clientY: 300 }));
    document.body.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons: 2, clientX: 250, clientY: 260 }));
    return new Promise(resolve => setTimeout(() => {
      const wasDraggingBeforeSpace = widgets.get('widget').get('dragging') !== null;
      window.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, code: 'Space', key: ' ' }));
      const spacePanArmed = document.body.classList.contains('spacePanActive');
      document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 2, clientX: 250, clientY: 260 }));
      window.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, code: 'Space', key: ' ' }));
      setTimeout(() => {
        const panAfterDrag = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--roomPanX'));
        resolve({
          panDelta: panAfterDrag - panBeforeDrag,
          spacePanArmed,
          spacePanActive: document.body.classList.contains('spacePanActive'),
          wasDraggingBeforeSpace,
          widgetDragging: widgets.get('widget').get('dragging'),
          widgetMoved: widgets.get('widget').get('x') !== 200 || widgets.get('widget').get('y') !== 200
        });
      }, 100);
    }, 100));
  })();

  await t.expect(result).eql({ panDelta: 0, spacePanArmed: false, spacePanActive: false, wasDraggingBeforeSpace: true, widgetDragging: null, widgetMoved: true });
});

for(const type of [ 'holder', 'line' ]) {
  test(`A ${type} outside the board takes a drop only in the zoomed out edit view`, async t => {
    await t.resizeWindow(1280, 800);
    await setRoomState({
      deck: { id: 'deck', type: 'deck', cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
      card: { id: 'card', type: 'card', deck: 'deck', cardType: 'a', x: 700, y: 400 },
      offBoard: {
        id: 'offBoard', type, x: 1750, y: 340, width: 220, height: 120, dropTarget: { type: 'card' },
        ...(type == 'line' ? { lineStart: { x: 0, y: 60 }, lineEnd: { x: 220, y: 60 }, lineWidth: 10 } : {})
      }
    });
    await ClientFunction(prepareClient)();
    await setEditorState(null);
    await setName(t);

    // Synthetic coordinates can reach the clipped target; edit mode uses right-drag to move widgets.
    const drag = ClientFunction((button, highlight) => {
      const card = document.getElementById('w_card'), target = document.getElementById('w_offBoard');
      const from = card.getBoundingClientRect(), to = target.getBoundingClientRect();
      const buttons = button == 2 ? 2 : 1;
      const clientX = to.left + to.width/2, clientY = to.top + to.height/2;
      card.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button, buttons, clientX: from.left + from.width/2, clientY: from.top + from.height/2 }));
      document.body.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, buttons, clientX, clientY }));
      return new Promise(resolve => setTimeout(() => {
        const highlighted = target.classList.contains(highlight);
        document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button, clientX, clientY }));
        setTimeout(() => resolve(highlighted), 300);
      }, 300));
    });
    const dropState = async () => {
      const state = await getStateObject();
      return {
        parent: state.card.parent || null,
        moved: state.card.x != 700,
        stops: (state.offBoard.stops || []).map(stop=>stop.widget)
      };
    };
    const highlight = type == 'line' ? 'lineDropTarget' : 'droppable';
    const refused = { parent: null, moved: true, stops: [] };

    await t.expect(drag(0, highlight)).notOk('no off-board drop target during play');
    await expectEventually(t, dropState, refused);

    await t.click('#editButton');
    await t.expect(Selector('#editorSelection').exists).ok();
    await t.expect(drag(2, highlight)).notOk('no off-board drop target in the clipped edit view');
    await expectEventually(t, dropState, refused);

    await t.click('#editorToolbar [icon=zoom_out]');
    await t.expect(drag(2, highlight)).ok('off-board drop target in the zoomed out edit view');
    await expectEventually(t, dropState, { parent: 'offBoard', moved: true, stops: type == 'line' ? [ 'card' ] : [] });
  });
}

test('A holder picks what it accepts in the dropTarget editor', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck:   { id: 'deck', type: 'deck', cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
    holder: { id: 'holder', type: 'holder', x: 300, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const dropTarget = ClientFunction(() => JSON.stringify(widgets.get('holder').get('dropTarget')));

  // a holder takes cards until it is told otherwise - the match rows say so
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_holder')
    .expect(Selector('#editorModules .widgetHeaderType').innerText).contains('Holder')
    .expect(Selector('#editorModules .dropTargetType').value).eql('type:card');

  // the deck shortcut above the rows narrows that down to one deck, and shows
  // up as a match row like any other
  await t
    .click(Selector('#editorModules .dropTargetDecks .widgetSelectionButton').nth(0))
    .expect(dropTarget()).eql('{"deck":"deck"}')
    .expect(Selector('#editorModules .dropTargetProperty').value).eql('deck');

  // a second match lets something in that is not a card at all
  await t
    .click('#editorModules .dropTargetAddMatch')
    .click(Selector('#editorModules .dropTargetType').nth(1))
    .click(Selector('#editorModules .dropTargetType').nth(1).find('option').withAttribute('value', 'type:dice'))
    .expect(dropTarget()).eql('[{"deck":"deck"},{"type":"dice"}]');

  // clicking the selected deck again takes its match back out
  await t
    .click(Selector('#editorModules .dropTargetDecks .widgetSelectionButton').nth(0))
    .expect(dropTarget()).eql('{"type":"dice"}');
});

test('Position holds the grid and the drag limits, SVG replacements come from the file', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    // an SVG written for svgReplaces: it uses placeholders in fill, stroke and
    // stroke-width, plus an opacity of its own
    checker: { id: 'checker', type: 'basic', x: 100, y: 100, width: 91, height: 91, image: '/i/game-pieces/2D/Checkers-2D.svg' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const nestedSection = Selector('#editorModules .collapsibleBody > .collapsibleSection > .collapsibleHeader .collapsibleTitle');
  const dragLimit = ClientFunction(() => JSON.stringify(widgets.get('checker').state.dragLimit || null));
  const grid = ClientFunction(() => JSON.stringify(widgets.get('checker').get('grid')));
  const svgReplaces = ClientFunction(() => JSON.stringify(widgets.get('checker').get('svgReplaces')));

  // where a widget may end up is part of where it is, so both blocks sit
  // inside Position rather than beside it
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_checker')
    .click(Selector('#editorModules .collapsibleHeader').withText('Position'))
    .expect(nestedSection.withExactText('Snap grid').exists).ok()
    .expect(nestedSection.withExactText('Drag limits').exists).ok();

  const dragLimitBody = Selector('#editorModules .collapsibleHeader').withText('Drag limits').sibling('.collapsibleBody');
  const areaPreview = Selector('.dragLimitPreviewOverlay');
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText('Drag limits'))
    .click(dragLimitBody.find('.gridLimitToggle label.switchbox'))
    // the whole table minus the widget's own box
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":1509,"maxY":909}')
    .typeText(dragLimitBody.find('.dragLimitRow input').nth(1), '800', { replace: true })
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":800,"maxY":909}')
    // a side takes an expression instead of a number, and the area does not
    // have to be a rectangle at all - one condition per line
    .typeText(dragLimitBody.find('.dragLimitRow input').nth(1), '${PROPERTY width OF checker} * 10', { replace: true })
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":"${PROPERTY width OF checker} * 10","maxY":909}')
    .typeText(dragLimitBody.find('textarea'), 'y > x')
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":"${PROPERTY width OF checker} * 10","maxY":909,"condition":"y > x"}')
    .typeText(dragLimitBody.find('textarea'), '\n2x^2 + y > 4')
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":"${PROPERTY width OF checker} * 10","maxY":909,"condition":["y > x","2x^2 + y > 4"]}')
    // which point of the widget all of that holds - the same 3x3 picker a snap
    // grid uses to say which point of it lands on a grid line
    .click(dragLimitBody.find('.gridAnchorRow .gridAnchor').nth(4))
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":"${PROPERTY width OF checker} * 10","maxY":909,"condition":["y > x","2x^2 + y > 4"],"alignX":0.5,"alignY":0.5}')
    // and the top left corner is what the engine uses anyway, so picking it
    // drops the two keys again
    .click(dragLimitBody.find('.gridAnchorRow .gridAnchor').nth(0))
    .expect(dragLimit()).eql('{"minX":0,"minY":0,"maxX":"${PROPERTY width OF checker} * 10","maxY":909,"condition":["y > x","2x^2 + y > 4"]}')
    // a condition that is not a comparison is a number, and a number is true
    // wherever it is not 0 - so it is reported like one that cannot be read at
    // all rather than left behind as a limit that limits nothing
    .typeText(dragLimitBody.find('textarea'), 'x - 100', { replace: true })
    .expect(dragLimitBody.find('.propertyInputProblem').withText('comparison').exists).ok()
    // and conditions that hold nowhere at all are said out loud too: no single
    // line of that is wrong, but together they describe no area, and an area
    // nothing satisfies limits nothing
    .typeText(dragLimitBody.find('textarea'), 'x < 200\nx > 800', { replace: true })
    .expect(dragLimitBody.find('.dragLimitEmptyArea').innerText).contains('satisfies')
    .typeText(dragLimitBody.find('textarea'), 'y > x', { replace: true })
    .expect(dragLimitBody.find('.dragLimitEmptyArea').innerText).eql('')
    // the area a condition describes is sampled onto the board while the
    // section is open, and the switch next to it takes it away again
    .expect(areaPreview.exists).ok()
    .click(dragLimitBody.find('.dragLimitPreviewToggle label.switchbox'))
    .expect(areaPreview.exists).notOk()
    .click(dragLimitBody.find('.dragLimitPreviewToggle label.switchbox'))
    .expect(areaPreview.exists).ok()
    // the four sides only mean something together, so the switch drops all of
    // them - and an empty rectangle is the default, i.e. no property at all
    .click(dragLimitBody.find('.gridLimitToggle label.switchbox'))
    .expect(dragLimit()).eql('null')
    // and a widget that can be dragged anywhere has no area to draw
    .expect(areaPreview.exists).notOk();

  // nothing tells the editor whether an image is a hexagon, let alone which way
  // up, so both orientations are offered and the user picks one
  const gridBody = Selector('#editorModules .collapsibleHeader').withText('Snap grid').sibling('.collapsibleBody');
  const gridButton = gridBody.find('.gridActions button');
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText('Snap grid'))
    .expect(gridButton.count).eql(3)
    .expect(gridButton.nth(0).textContent).contains('Square grid (91 × 91)')
    .expect(gridButton.nth(1).textContent).contains('Hex grid (flat top)')
    .expect(gridButton.nth(2).textContent).contains('Hex grid (pointy top)')
    // the two staggered grids of a pointy topped hexagon that is 91px across:
    // half a step further along on both axes, so the rows interlock
    .click(gridButton.nth(2))
    .expect(grid()).eql('[{"x":78.81,"y":136.5,"offsetX":39.405,"offsetY":68.25},{"x":78.81,"y":136.5,"offsetX":0,"offsetY":0}]')
    // and the flat topped one is its mirror image
    .click(gridBody.find('.gridEntry [icon=delete]').nth(1))
    .click(gridBody.find('.gridEntry [icon=delete]').nth(0))
    .click(gridButton.nth(1))
    .expect(grid()).eql('[{"x":136.5,"y":78.81,"offsetX":68.25,"offsetY":39.405},{"x":136.5,"y":78.81,"offsetX":0,"offsetY":0}]');

  // the area one grid applies in: the rectangle, plus conditions for an area
  // that is not one. The Conditions field sits right under the X/Y rows and
  // stores what the engine reads - one condition as a string, several as a list
  const conditionOutline = Selector('.gridConditionOutline');
  // every dot of one grid is one zero-length subpath of one path, so the marked
  // positions can be read back out of it and held against the conditions
  const conditionDots = ClientFunction(() => {
    const path = document.querySelector('.gridConditionDots .dotCore');
    const dots = path ? path.getAttribute('d').split('M ').slice(1).map(dot => dot.split(' ').map(Number)) : [];
    return { count: dots.length, outside: dots.filter(([ x, y ]) => !(y > x && x > 200)).length };
  });
  await t
    .click(gridBody.find('.gridEntry [icon=delete]').nth(1))
    .click(gridBody.find('.gridEntry [icon=delete]').nth(0))
    .click(gridButton.nth(0))
    .click(gridBody.find('.gridEntry .collapsibleHeader').withText('More options'))
    .expect(conditionOutline.exists).notOk()
    .click(gridBody.find('.gridLimitToggle label.switchbox'))
    .expect(grid()).eql('[{"x":91,"y":91,"minX":0,"minY":0,"maxX":1600,"maxY":1000}]')
    .typeText(gridBody.find('.gridLimits textarea'), 'y > x')
    .expect(grid()).eql('[{"x":91,"y":91,"minX":0,"minY":0,"maxX":1600,"maxY":1000,"condition":"y > x"}]')
    .typeText(gridBody.find('.gridLimits textarea'), '\nx > 200')
    .expect(grid()).eql('[{"x":91,"y":91,"minX":0,"minY":0,"maxX":1600,"maxY":1000,"condition":["y > x","x > 200"]}]')
    // the boundary of that area is traced onto the board in the same dashed
    // line the rectangle is outlined with
    .expect(conditionOutline.exists).ok()
    // and the dots are drawn one by one, so only the lattice points the widget
    // can be put on are marked rather than the whole rectangle
    .expect(Selector('.gridPreviewOverlay.ownDots').exists).ok()
    .expect(conditionDots()).eql({ count: 28, outside: 0 })
    // a line that is not a comparison is a number, and a number is true
    // wherever it is not 0 - so it is reported rather than left behind
    .typeText(gridBody.find('.gridLimits textarea'), 'x - 100', { replace: true })
    .expect(gridBody.find('.propertyInputProblem').withText('comparison').exists).ok()
    // and switching the area off drops the conditions with the four sides
    .typeText(gridBody.find('.gridLimits textarea'), 'y > x', { replace: true })
    .click(gridBody.find('.gridLimitToggle label.switchbox'))
    .expect(grid()).eql('[{"x":91,"y":91}]')
    .expect(conditionOutline.exists).notOk()
    .click(gridBody.find('.gridEntry [icon=delete]').nth(0));

  // the replacements are read out of the SVG: its stroke-width placeholder is
  // offered as a replacement for a borderWidth, and gets a number input
  const swatch = text => Selector('#editorModules .svgColorSwatch').withText(text);
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText('SVG replacements'))
    .expect(swatch('stroke-width: #borderWidth').exists).ok()
    .click(swatch('stroke-width: #borderWidth'))
    .expect(svgReplaces()).eql('{"#borderWidth":"borderWidth"}')
    .expect(Selector('#editorModules .svgReplaceColorsHost .numberInput label').innerText).contains('Border Width');

  // a fill becomes the widget's color and gets a color picker instead
  await t
    .click(swatch('fill: #primaryColor'))
    .expect(svgReplaces()).eql('{"#borderWidth":"borderWidth","#primaryColor":"color"}')
    .expect(Selector('#editorModules .svgReplaceColorsHost .colorInput').exists).ok();
});

test('A pile is edited through its handle, css through declaration rows', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck:  { id: 'deck', type: 'deck', cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
    pile:  { id: 'pile', type: 'pile', x: 300, y: 200, width: 103, height: 160 },
    card1: { id: 'card1', type: 'card', deck: 'deck', cardType: 'a', parent: 'pile' },
    card2: { id: 'card2', type: 'card', deck: 'deck', cardType: 'a', parent: 'pile' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const pileTemplate = ClientFunction(() => JSON.stringify((widgets.get('deck').get('cardDefaults') || {}).onPileCreation || null));

  // the handle is the only part of a pile the cards do not cover
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click(Selector('#w_pile .handle'))
    .expect(Selector('.widgetHeaderType').innerText).contains('Pile')
    // a pile is temporary, so the panel says up front that it edits the
    // template of the cards' deck along with the pile
    .expect(Selector('.pileTemplateMode').innerText).contains('pile template');

  // the handle counts the cards unless it is told to show a text, so the two
  // are a choice and the text field only exists for the second one
  const handleShows = Selector('#editorModules .selectInput').withText('Handle shows').find('select');
  await t
    .expect(handleShows.value).eql('"count"')
    .expect(Selector('#editorModules .textInput input').filterVisible().count).eql(0)
    .click(handleShows)
    .click(handleShows.find('option').withText('A fixed text'))
    .typeText(Selector('#editorModules .textInput input').filterVisible(), 'chips', { replace: true })
    .expect(ClientFunction(() => widgets.get('pile').get('text'))()).eql('chips')
    // and the same edit landed in the pile template
    .expect(pileTemplate()).eql('{"text":"chips"}');

  // every fold-away block draws the same arrow, which points sideways while
  // the block is folded and down while it is open
  const cssArrow = Selector('#editorModules .collapsibleHeader').withText('CSS').find('.collapseArrow');
  await t.expect(cssArrow.hasClass('collapsed')).ok();

  // a css property is a block of one row per declaration. The handle colors are
  // written into handleCSS, not into css, so the pile has a block for each of
  // the two, each of them named by the property it edits.
  const cssTitles = Selector('#editorModules .cssEditor .propertyPickerSectionTitle');
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText('CSS'))
    .expect(cssArrow.hasClass('collapsed')).notOk()
    .expect(cssTitles.nth(0).innerText).contains('css')
    .expect(cssTitles.nth(1).innerText).contains('handleCSS')
    .click(Selector('#editorModules .cssDeclarationAddRow input'))
    .typeText(Selector('#editorModules .cssDeclarationAddRow input'), 'opacity')
    .pressKey('enter')
    .typeText(Selector('#editorModules .cssDeclarationValue').nth(0), '0.5')
    .expect(ClientFunction(() => JSON.stringify(widgets.get('pile').get('css')))()).eql('{"opacity":"0.5"}');

  // switching a declaration off takes it out of the widget, switching it back
  // on restores it
  await t
    .click(Selector('#editorModules .cssDeclarationToggle').nth(0))
    // unset css falls back to the default of the property, an empty string
    .expect(ClientFunction(() => JSON.stringify(widgets.get('pile').get('css') || null))()).eql('null')
    .click(Selector('#editorModules .cssDeclarationToggle').nth(0))
    .expect(ClientFunction(() => JSON.stringify(widgets.get('pile').get('css')))()).eql('{"opacity":"0.5"}')
    .expect(pileTemplate()).eql('{"text":"chips","css":{"opacity":"0.5"}}');

  // with the opt-out switch on, an edit stops at the pile in front of you
  await t
    .click(Selector('#editorModules .pileTemplateMode .switchbox[for]'))
    .expect(Selector('.pileTemplateMode').innerText).contains('this pile only')
    .typeText(Selector('#editorModules .textInput input').filterVisible(), 'stack', { replace: true })
    .expect(ClientFunction(() => widgets.get('pile').get('text'))()).eql('stack')
    .expect(pileTemplate()).eql('{"text":"chips","css":{"opacity":"0.5"}}');

  // a pile removes itself as soon as it holds a single card - the editor has to
  // drop it from the selection, or the next keystroke in one of its inputs
  // writes to a dead widget id and the server re-creates it as a ghost widget
  await ClientFunction(() => widgets.get('card2').set('parent', null))();
  await t
    .expect(ClientFunction(() => widgets.has('pile'))()).eql(false)
    .expect(Selector('#editorModules .widgetHeaderType').exists).notOk();
});

test("A pile's drop limit is set on the pile and lands in its template", async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck:  { id: 'deck', type: 'deck', cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
    pile:  { id: 'pile', type: 'pile', x: 300, y: 200, width: 103, height: 160 },
    card1: { id: 'card1', type: 'card', deck: 'deck', cardType: 'a', parent: 'pile' },
    card2: { id: 'card2', type: 'card', deck: 'deck', cardType: 'a', parent: 'pile' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const pileTemplate = ClientFunction(() => JSON.stringify((widgets.get('deck').get('cardDefaults') || {}).onPileCreation || null));
  const dropLimit = Selector('#editorModules .propertyInput').withText('Drop limit');
  const showLimit = Selector('#editorModules .checkboxInput').withText('Show the limit on the handle');
  const handle = Selector('#w_pile .handle');

  // a pile takes cards through its snap range instead of a dropTarget, so the
  // limit is offered in Behavior - and the handle display only once there is a
  // limit for it to show
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click(handle)
    .expect(dropLimit.visible).ok()
    .expect(showLimit.visible).notOk()
    .typeText(dropLimit.find('input[type=number]'), '3', { replace: true })
    .expect(handle.innerText).eql('2')
    .expect(showLimit.visible).ok()
    .click(showLimit.find('label.switchbox'))
    .expect(handle.innerText).eql('2/3')
    // a pile is temporary, so both land in the template new piles of these
    // cards are built from
    .expect(pileTemplate()).eql('{"dropLimit":3,"showLimit":true}');
});

test('A deck that overrides the pile template says so while the pile mirrors into it', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck:  { id: 'deck', type: 'deck', cardTypes: { a: { onPileCreation: { text: 'fixed' } } }, faceTemplates: [ { objects: [] } ] },
    pile:  { id: 'pile', type: 'pile', x: 300, y: 200, width: 103, height: 160 },
    card1: { id: 'card1', type: 'card', deck: 'deck', cardType: 'a', parent: 'pile' },
    card2: { id: 'card2', type: 'card', deck: 'deck', cardType: 'a', parent: 'pile' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  // cardDefaults is the last place a card looks for onPileCreation, so a card
  // type that sets it wins over everything the mirroring writes there - the
  // warning has to be visible in the mode that does the mirroring, which is
  // also the default one
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click(Selector('#w_pile .handle'))
    .expect(Selector('.pileTemplateMode').innerText).contains('pile template')
    .expect(Selector('.pileTemplateMode .pileHelp.warning').innerText).contains('onPileCreation');
});

test('Loading another game with a widget still selected does not break the client', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck: { id: 'deck', type: 'deck', cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
    card: { id: 'card', type: 'card', deck: 'deck', cardType: 'a', x: 100, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await ClientFunction(() => {
    window.stateLoadErrors = [];
    window.addEventListener('error', event => window.stateLoadErrors.push(String(event.error || event.message)));
  })();

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_card')
    .expect(Selector('.widgetHeaderType').innerText).contains('Card');

  // the selection survives leaving edit mode, and a new state replaces every
  // widget in the room - so re-rendering the editor for the card would look up
  // a deck that is gone
  await t.click('#editorToolbar [icon=close]');
  await setRoomState({ other: { id: 'other', type: 'basic', x: 200, y: 200 } });

  await t
    .expect(Selector('#w_other').exists).ok()
    .expect(Selector('#w_card').exists).notOk()
    .expect(ClientFunction(() => window.stateLoadErrors)()).eql([])
    .expect(Selector('#editorModules .widgetHeaderType').exists).notOk();
});

test('Basic curates the stacking, scale and visibility switches, the scoreboard its seats', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    block: { id: 'block', type: 'basic', x: 100, y: 100 },
    seat1: { id: 'seat1', type: 'seat', x: 100, y: 400, index: 1 },
    seat2: { id: 'seat2', type: 'seat', x: 300, y: 400, index: 2 },
    board: { id: 'board', type: 'scoreboard', x: 600, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const value = ClientFunction((id, property) => JSON.stringify(widgets.get(id).get(property)));

  // where a widget ends up in the stacking order belongs to Position, and the
  // factor it is drawn at to Size
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_block')
    .click(Selector('#editorModules .collapsibleHeader').withText('Position'))
    .click('#inheritChildZ_block')
    .expect(value('block', 'inheritChildZ')).eql('true');

  const sizeBody = Selector('#editorModules .collapsibleHeader').withText('Size').sibling('.collapsibleBody');
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText('Size'))
    .typeText(sizeBody.find('.numberOrTextInput input'), '2', { replace: true })
    .expect(value('block', 'scale')).eql('2')
    // the collapsed headers name what is set
    .expect(Selector('#editorModules .collapsibleHeader').withText('Size').find('.collapsibleSummary').innerText).contains('×2');

  // "display" is a switch the other way round: ticking it takes the widget out
  // of the room for the players
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText('Interaction & display'))
    .click('#hidePlayerCursors_block')
    .expect(value('block', 'hidePlayerCursors')).eql('true')
    .expect(Selector('#display_block').checked).notOk()
    .click('#display_block')
    .expect(value('block', 'display')).eql('false');

  // the click sound sits next to the clickable switch; its picker offers the
  // bundled sound library, an upload and - what this types into - a plain path
  const soundInput = Selector('#editorModules .soundInput');
  await t
    .click(soundInput.find('.propertyPreviewButton'))
    .typeText(soundInput.find('.propertyPicker input'), '/i/audio/casino/card-shuffle.mp3')
    .pressKey('enter')
    .expect(value('block', 'clickSound')).eql('"/i/audio/casino/card-shuffle.mp3"')
    .expect(soundInput.find('.propertySoundName').innerText).eql('card-shuffle')
    .click(soundInput.find('.propertyPickerFooter button'))
    .expect(value('block', 'clickSound')).eql('null');

  // the seat block holds what a widget dragged onto this one is shown as
  await t
    .click(Selector('#editorModules .collapsibleHeader').withText("Widget's links"))
    .click(Selector('#editorModules button').withExactText('Add seat'))
    .click('#hoverInheritVisibleForSeat_block')
    .expect(value('block', 'hoverInheritVisibleForSeat')).eql('false');

  // a seat's "display" is the text it shows, so it never gets that switch
  await t
    .click('#w_seat1')
    .click(Selector('#editorModules .collapsibleHeader').withText('Interaction & display'))
    .expect(Selector('#hidePlayerCursors_seat1').exists).ok()
    .expect(Selector('#display_seat1').exists).notOk();

  // the scoreboard shows every seat unless it is given a list of them
  const seatsMode = Selector('#editorModules select.scoreboardSeatsMode');
  await t
    .click('#w_board')
    .expect(seatsMode.value).eql('all')
    .click(seatsMode)
    .click(seatsMode.find('option').withExactText('Chosen seats'))
    .expect(value('board', 'seats')).eql('["seat1","seat2"]')
    .typeText(Selector('#editorModules .seatReferenceInput').filterVisible(), 'seat1', { replace: true })
    .pressKey('tab')
    .expect(value('board', 'seats')).eql('"seat1"')
    // emptying the field means "chosen, nothing chosen" - the mode has its own
    // "All seats" entry, so it must not jump back to it behind the user's back
    .selectText(Selector('#editorModules .seatReferenceInput').filterVisible())
    .pressKey('delete tab')
    .expect(value('board', 'seats')).eql('[]')
    .expect(seatsMode.value).eql('pick')
    .typeText(Selector('#editorModules .seatReferenceInput').filterVisible(), 'seat1', { replace: true })
    .pressKey('tab')
    .expect(value('board', 'seats')).eql('"seat1"');

  // teams are the third shape of the same property: one column each, adding up
  // the seats given to it
  await t
    .click(seatsMode)
    .click(seatsMode.find('option').withExactText('Teams'))
    .expect(value('board', 'seats')).eql('{"Team 1":["seat1"]}')
    .click(Selector('#editorModules .scoreboardTeams button').withText(/add team/i))
    .expect(value('board', 'seats')).eql('{"Team 1":["seat1"],"Team 2":[]}');

  const secondRow = Selector('#editorModules .scoreboardTeamRow').nth(1);
  await t
    .typeText(secondRow.find('.scoreboardTeamName'), 'Reds', { replace: true })
    .pressKey('tab')
    // renaming keeps the team where it was, which is the order of the columns
    .expect(value('board', 'seats')).eql('{"Team 1":["seat1"],"Reds":[]}')
    .typeText(Selector('#editorModules .scoreboardTeamRow').nth(1).find('.scoreboardTeamSeats'), 'seat2', { replace: true })
    .pressKey('tab')
    .expect(value('board', 'seats')).eql('{"Team 1":["seat1"],"Reds":["seat2"]}')
    .expect(Selector('#w_board').innerText).contains('Reds');

  await t
    .click(Selector('#editorModules .scoreboardTeamRow').nth(1).find('button[icon=delete]'))
    .expect(value('board', 'seats')).eql('{"Team 1":["seat1"]}')
    // and back to every seat, which is the property being unset
    .click(seatsMode)
    .click(seatsMode.find('option').withExactText('All seats'))
    .expect(value('board', 'seats')).eql('null');
});

test('The arrange bar puts a multi-selection on a circle around it', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    c1: { id: 'c1', type: 'basic', x: 100, y: 100, width: 100, height: 100 },
    c2: { id: 'c2', type: 'basic', x: 400, y: 100, width: 100, height: 100, rotation: 45 },
    c3: { id: 'c3', type: 'basic', x: 400, y: 400, width: 100, height: 100, rotation: -30, scale: 1.5 },
    // a global update routine runs once per property change, and only for a
    // change that has the room to itself - one dot per widget the tool moves
    tally: { id: 'tally', type: 'basic', x: 1200, y: 800, width: 50, height: 50, moves: '',
      xGlobalUpdateRoutine: [ { func: 'SET', collection: 'thisButton', property: 'moves', value: '${PROPERTY moves OF tally}.' } ] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  // where a widget ended up, in board coordinates, and how far it was turned
  const placement = ClientFunction(() => [ 'c1', 'c2', 'c3' ].map(id => {
    const widget = widgets.get(id);
    return `${id}: ${widget.get('x')},${widget.get('y')} @${Math.round(widget.get('rotation') || 0)}`;
  }).join(' | '));
  const dragRadiusSlider = ClientFunction(value => {
    const slider = document.querySelector('.arrangeCircleOptions input[type=range]');
    slider.value = value === null ? slider.max : value;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  // Done in the same breath as the last move of the slider, which is what
  // letting go of it looks like: the arrangement it started is still on its way
  const setRadiusAndPressDone = ClientFunction(value => {
    const slider = document.querySelector('.arrangeCircleOptions input[type=range]');
    slider.value = value;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('.arrangeCircleOptions button[icon=check]').click();
  });
  // every widget of the arrangement is drawn inside the board - the box a
  // turned or enlarged widget covers, not the width and height it stores
  const onBoard = ClientFunction(() => {
    const surface = document.getElementById('topSurface').getBoundingClientRect();
    return [ 'c1', 'c2', 'c3' ].every(id => {
      const box = widgets.get(id).domElement.getBoundingClientRect();
      return box.left >= surface.left - 1 && box.top >= surface.top - 1 && box.right <= surface.right + 1 && box.bottom <= surface.bottom + 1;
    });
  });
  const clearTally = ClientFunction(() => widgets.get('tally').set('moves', ''));
  const tallied = ClientFunction(() => widgets.get('tally').get('moves'));
  const start = 'c1: 100,100 @0 | c2: 400,100 @45 | c3: 400,400 @-30';
  const circleButton = Selector('.arrangeButtons button[icon=scatter_plot]');
  const options = Selector('.arrangeCircleOptions');
  const radius = options.find('input[type=number]');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok();

  // two widgets are not a circle - the button stays there and says why
  await bandSelect(t, 40, 40, 560, 260);
  await t
    .expect(Selector('#editorModules').innerText).contains('2 widgets selected')
    .expect(circleButton.hasAttribute('disabled')).ok()
    .expect(circleButton.getAttribute('title')).contains('needs 3+ widgets');

  // the button arranges the selection right away, with the settings it comes
  // with, and only then shows them: the circle is centered on what the
  // selection covers - the turned and the enlarged widget with the box they
  // are drawn in, not the one their width and height describe
  await bandSelect(t, 40, 40, 560, 560);
  await t
    .expect(Selector('#editorModules').innerText).contains('3 widgets selected')
    .expect(circleButton.hasAttribute('disabled')).notOk()
    // the radius a press would apply is named on the button, so a selection is
    // not thrown across the board by a setting left behind an hour ago
    .expect(circleButton.getAttribute('title')).contains('radius 200')
    .expect(options.find('input').exists).notOk()
    .expect(placement()).eql(start)
    .click(circleButton)
    // the box below the bar belongs to this button, which stays pressed for it
    .expect(circleButton.hasClass('open')).ok()
    .expect(radius.value).eql('200')
    .expect(placement()).eql('c1: 476,265 @0 | c2: 176,439 @45 | c3: 176,92 @-30')
    // each of the three moves is a change of its own, so a routine listening for
    // one runs three times rather than being swallowed by an overlapping move
    .expect(tallied()).eql('...')
    // a radius that is typed in arranges the selection again, from where it was
    // before the tool ran - so the widgets do not walk outwards step by step
    .typeText(radius, '250', { replace: true })
    .pressKey('enter')
    .expect(placement()).eql('c1: 526,265 @0 | c2: 151,482 @45 | c3: 151,49 @-30')
    // the slider is the other half of the same setting: it takes over from the
    // field once that is no longer the one being typed in
    .click(Selector('.arrangeButtons .arrangeGroupLabel').withExactText('Circle'));

  await dragRadiusSlider('150');
  await t
    .expect(radius.value).eql('150')
    .expect(placement()).eql('c1: 426,265 @0 | c2: 201,395 @45 | c3: 201,135 @-30')
    // rotation goes on and off again, which gives every widget the rotation it
    // brought rather than leaving it turned away from the center
    .click(options.find('label.switchbox'))
    .expect(placement()).eql('c1: 426,265 @90 | c2: 201,395 @210 | c3: 201,135 @330')
    .click(options.find('label.switchbox'))
    .expect(placement()).eql('c1: 426,265 @0 | c2: 201,395 @45 | c3: 201,135 @-30');

  // the slider ends its travel at the largest circle that keeps the selection
  // on the board, so dragging it all the way leaves everything in sight - the
  // widget drawn half again its size included, which needs the room it is drawn
  // in rather than the 100x100 it stores
  await dragRadiusSlider(null);
  await t
    .expect(radius.value).eql('213')
    // the ceiling the slider is given again on every step keeps the thumb where
    // the drag left it rather than pulling it back
    .expect(options.find('input[type=range]').getAttribute('max')).eql('213')
    .expect(options.find('input[type=range]').value).eql('213')
    .expect(placement()).eql('c1: 489,265 @0 | c2: 169,450 @45 | c3: 169,81 @-30')
    .expect(onBoard()).ok()
    // an emptied field keeps the radius the arrangement is standing on, so it
    // has to show that radius again rather than read as blank
    .selectText(radius)
    .pressKey('delete')
    .expect(radius.value).eql('')
    .click(Selector('.arrangeButtons .arrangeGroupLabel').withExactText('Circle'))
    .expect(radius.value).eql('213')
    // and a circle of radius 0, which would stack the selection on one point,
    // is not one of the values the field takes
    .typeText(radius, '0', { replace: true })
    .expect(radius.value).eql('1')
    // which is the radius the board ends up on as well
    .expect(placement()).eql('c1: 277,265 @0 | c2: 275,266 @45 | c3: 275,265 @-30');

  // undoing puts the whole selection back, rotations included, and closes the
  // settings again
  await clearTally();
  await t
    .click(options.find('button[icon=undo]'))
    .expect(placement()).eql(start)
    // and putting them back is three changes as well, not one
    .expect(tallied()).eql('...')
    .expect(options.find('input').exists).notOk()
    .expect(circleButton.hasClass('open')).notOk();

  // done is the other way out: it closes the settings and leaves the widgets on
  // the circle rather than putting them back. The radius it is pressed on is
  // still being applied at that moment, so it is the one that has to end up on
  // the board - not the one before it
  await t.click(circleButton);
  await setRadiusAndPressDone('100');
  await t
    .expect(placement()).eql('c1: 376,265 @0 | c2: 226,352 @45 | c3: 226,179 @-30')
    .expect(options.find('input').exists).notOk()
    .expect(circleButton.hasClass('open')).notOk();
});

test('The arrange bar arranges a selection inside another widget on the board around it', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    // x, y and rotation of the three widgets are the box's, and the box shows
    // them at half the size they are stored in: what the tool reads and the
    // board the circle has to fit on are two different spaces
    box: { id: 'box', type: 'basic', x: 600, y: 200, width: 400, height: 400, scale: 0.5 },
    p1: { id: 'p1', type: 'basic', parent: 'box', x: 10, y: 10, width: 60, height: 60 },
    p2: { id: 'p2', type: 'basic', parent: 'box', x: 200, y: 10, width: 60, height: 60 },
    p3: { id: 'p3', type: 'basic', parent: 'box', x: 100, y: 200, width: 60, height: 60 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  // the arrangement measured where it is drawn: around the middle of the three
  // widgets on the board, each of them the radius away from it
  const circleOnBoard = ClientFunction(expected => {
    const centers = [ 'p1', 'p2', 'p3' ].map(id => ({
      x: widgets.get(id).get('_centerAbsoluteX'),
      y: widgets.get(id).get('_centerAbsoluteY')
    }));
    const middle = {
      x: centers.reduce((sum, c) => sum + c.x, 0) / centers.length,
      y: centers.reduce((sum, c) => sum + c.y, 0) / centers.length
    };
    const radii = centers.map(c => Math.hypot(c.x - middle.x, c.y - middle.y));
    const off = Math.hypot(middle.x - expected.x, middle.y - expected.y);
    return off <= 2 && radii.every(r => Math.abs(r - expected.radius) <= 2)
      ? `on a circle of ${expected.radius} around ${expected.x},${expected.y}`
      : `${Math.round(middle.x)},${Math.round(middle.y)} r${radii.map(r => Math.round(r)).join('/')}`;
  });
  const onBoard = ClientFunction(() => {
    const surface = document.getElementById('topSurface').getBoundingClientRect();
    return [ 'p1', 'p2', 'p3' ].every(id => {
      const box = widgets.get(id).domElement.getBoundingClientRect();
      return box.left >= surface.left - 1 && box.top >= surface.top - 1 && box.right <= surface.right + 1 && box.bottom <= surface.bottom + 1;
    });
  });
  // where the widgets sit in the box they belong to, which is what they store
  const placement = ClientFunction(() => [ 'p1', 'p2', 'p3' ].map(id => `${id}: ${widgets.get(id).get('x')},${widgets.get(id).get('y')}`).join(' | '));
  const dragRadiusSliderToMax = ClientFunction(() => {
    const slider = document.querySelector('.arrangeCircleOptions input[type=range]');
    slider.value = slider.max;
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const start = 'p1: 10,10 | p2: 200,10 | p3: 100,200';
  const circleButton = Selector('.arrangeButtons button[icon=scatter_plot]');
  const options = Selector('.arrangeCircleOptions');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok();

  await bandSelect(t, 700, 300, 835, 435);
  await t
    .expect(Selector('#editorModules').innerText).contains('3 widgets selected')
    .expect(placement()).eql(start)
    .click(circleButton)
    .expect(circleOnBoard({ x: 767.5, y: 367.5, radius: 200 })).eql('on a circle of 200 around 767.5,367.5')
    // the space around the selection is measured on the board as well, so the
    // slider keeps the travel the board has room for instead of ending at the
    // radius that is already applied
    .expect(options.find('input[type=range]').getAttribute('max')).eql('352')
    .expect(onBoard()).ok();

  await dragRadiusSliderToMax();
  await t
    .expect(circleOnBoard({ x: 767.5, y: 367.5, radius: 352 })).eql('on a circle of 352 around 767.5,367.5')
    .expect(onBoard()).ok()
    // and taking it back puts every widget where its own box had it
    .click(options.find('button[icon=undo]'))
    .expect(placement()).eql(start);
});

test('Recursively duplicating a widget skips a card whose card type no longer exists', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    root: { type: 'holder', id: 'root', x: 100, y: 100, width: 300, height: 300 },
    deck: { type: 'deck', id: 'deck', parent: 'root', x: 10, y: 10, cardTypes: { valid: {}, stale: {} } },
    pile: { type: 'pile', id: 'pile', parent: 'root', x: 120, y: 120 },
    card1: { type: 'card', id: 'card1', parent: 'pile', deck: 'deck', cardType: 'valid' },
    card2: { type: 'card', id: 'card2', parent: 'pile', deck: 'deck', cardType: 'stale' }
  });
  await ClientFunction(prepareClient)();
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('body.edit').exists).ok()
    .click('#editorSidebar [icon=data_object]');

  const removeCardType = ClientFunction(() => {
    widgets.get('deck').state.cardTypes = { valid: {} };
  });
  const selectRoot = ClientFunction(() => jeClick(widgets.get('root'), { ctrlKey: true, shiftKey: false, which: 1, button: 0 }));
  await removeCardType();
  await selectRoot();

  await t
    .click('#je_duplicateWidget')
    .click('#jeCommandOptions button:nth-of-type(1)')
    .expect(Selector('#w_root1').exists).ok()
    .expect(Selector('#w_deck1').exists).ok()
    .expect(Selector('#w_pile1').exists).ok()
    .expect(Selector('#w_card3').exists).ok()
    .expect(Selector('#w_card4').exists).notOk();
});

test('Create game using edit mode', async t => {
  console.log("USERAGENT: " + t.browser.userAgent);
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);
  await t
    .click('#editButton')
    // this one places widgets in the room, so it gets the whole room: close the
    // Edit Widgets module edit mode opens on
    .click('#editorSidebar [icon=tune]')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-spinner0')
    .typeText('#INPUT_\\;values', '8', { replace: true })
    .click('#buttonInputGo')
    .rightClick('#w_spinner1')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-holder')
    .click('#editorToolbar > div > [icon=add]')
    .click('#addHand')
    .drag('#w_hand', 100, -100) // this shouldn't change anything because it's not movable
    .rightClick('#w_hand')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-deck_K_S')
    .pressKey('esc')
    .click('#w_deck1B')
    .click('#w_deck1P > .handle')
    .click('#pileOverlay .modal > div:nth-of-type(6) > button')
    .click('#w_xxcf > .handle')
    .click('#pileOverlay .modal > div:nth-of-type(3) > button')
    .click('#w_xxcf > .handle')
    .click('#pileOverlay .modal > div:nth-of-type(6) > button')
    .click('#w_4yaq > .handle')
    .click('#pileOverlay .modal > div:nth-of-type(4) > button')
    .dragToElement('#w_4yaq > .handle', '#w_hand')
    .pressKey('esc')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorSidebar [icon=data_object]')
    .click('#w_spinner1')
    .click('#je_duplicateWidget')
    .typeText('#je_duplicateWidget_X\\ offset', '100')
    .click('#jeCommandOptions button:nth-of-type(1)')
    .click('#w_spinner1')
    .setNativeDialogHandler(() => true)
    .pressKey('d')
    .pressKey('esc')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-2D-chips')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#EmptyPoker3DSVG')
    .rightClick('#w_chips1B')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#addSeat')
    .rightClick('#w_seat1')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#addSeatCounter')
    .rightClick('#w_seat2')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#addScoreboard')
    .rightClick('#w_scoreboard1')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-dice2D0')
    .typeText('#INPUT_\\;sides', '8', { replace: true })
    .click('#buttonInputGo')
    .rightClick('#w_dice1')
    .pressKey('esc')
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-dice3D0')
    .typeText('#INPUT_\\;sides', '12', { replace: true })
    .click('#buttonInputGo')
    .rightClick('#w_dice2')
    .click('#w_dice2');
  await compareState(t, 'eae7a01f31d1075d7e458b4abf5af3d6');
});

test('Deck editor: add card type, dynamic object, delete face, undo', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();

  const getDeckID = ClientFunction(() => {
    let deckID = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deckID = w.get('id'); });
    return deckID;
  });
  const deckID = await getDeckID();
  const getCardTypes = ClientFunction(deckID => JSON.stringify(widgets.get(deckID).get('cardTypes')));

  const deckNode = Selector('#deckEditorTree .deckEditorTreeDeck');
  await t
    .click(`#w_${deckID}`) // selects the deck, showing the abbreviated Basic/Other properties panel
    .click('#propertiesOpenDeckEditor') // opens the full deck editor
    .click('#deckEditorStripAdd')                     // add a card type
    .click(deckNode)                                  // select the deck
    .click('#deckEditorTreeAdd')                      // deck "+" adds a new (empty) face, now selected
    .click('#deckEditorTreeAdd')                      // face "+" reveals the add-object controls
    .click('#deckEditorAddMode input[value=dynamic]') // add per-card-type objects (seeds a card type property)
    .click('#deckEditorAddText')                      // add the text object (auto-selected)
    .pressKey('delete'); // deletes the object; its seeded card type property is deliberately KEPT (see below)
  // Regression: deleting a face object's last visual binding must NOT auto-delete the card type property it
  // used, since routines / SELECT / CSS can reference it independently of face rendering.
  await t.expect(getCardTypes(deckID)).contains('"text":"Text"');
  await t
    .click(deckNode)                                  // select the deck again
    .click('#deckEditorTreeAdd')                      // deck "+" adds another new face (now selected)
    .setNativeDialogHandler(() => true)
    .click('#deckEditorTreeDelete')                   // delete the just-added (current) face
    .pressKey('esc') // closes the deck editor, since no face object is selected at this point
    .click('#editorToolbar [icon=undo]'); // undoes the face deletion through the normal room undo protocol
  await compareState(t, '58a003635d5de3dca9db433bf7862c09');
});

// Both the object form of the css property and the css of an html face object are put into a style element
// and scoped to the widget's id. Every preview card the editor renders is created without one, so they used
// to share that scope and the last preview rendered restyled all the others - a strip in which every card
// type wore the last one's colors. The room card with a space in its id covers the other half: an id that is
// not a valid class name made classList.add() throw, so that card rendered no html face objects at all.
test('Deck editor: every card type preview keeps its own css', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck: { id: 'deck', type: 'deck', x: 20, y: 20,
      cardDefaults: { width: 100, height: 150, css: { default: { 'border-color': '${PROPERTY tint}' } } },
      cardTypes: { red: { tint: '#ff0000' }, green: { tint: '#008000' }, blue: { tint: '#0000ff' } },
      faceTemplates: [ { objects: [] }, { objects: [ {
        type: 'html', x: 0, y: 0, width: 100, height: 150,
        value: '<div>tinted</div>', css: { body: { 'background-color': '${PROPERTY tint}' } }
      } ] } ]
    },
    'my card': { id: 'my card', type: 'card', deck: 'deck', cardType: 'green', x: 300, y: 20, activeFace: 1 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);

  const roomCardColor = ClientFunction(() => {
    const object = document.querySelector('#w_my_x0020_card .cardFace.active .cardFaceObject');
    return object && getComputedStyle(object).backgroundColor;
  });
  const stripColors = ClientFunction(() => {
    const colors = [];
    document.querySelectorAll('#deckEditorStrip .cardFace.active .cardFaceObject').forEach(o=>colors.push(getComputedStyle(o).backgroundColor));
    return colors;
  });
  const stripBorderColors = ClientFunction(() => {
    const colors = [];
    document.querySelectorAll('#deckEditorStrip .card').forEach(c=>colors.push(getComputedStyle(c).borderTopColor));
    return colors;
  });
  await t
    .expect(roomCardColor()).eql('rgb(0, 128, 0)', 'a card whose id is not a valid class name renders its html face object')
    .click('#editButton')
    .click('#w_deck')
    .click('#propertiesOpenDeckEditor')
    .expect(stripColors()).eql([ 'rgb(255, 0, 0)', 'rgb(0, 128, 0)', 'rgb(0, 0, 255)' ], 'each card type preview shows its own html face object tint')
    .expect(stripBorderColors()).eql([ 'rgb(255, 0, 0)', 'rgb(0, 128, 0)', 'rgb(0, 0, 255)' ], 'each card type preview shows its own css property tint')
    .pressKey('esc');
});

test('Deck editor: symbol pickers and JSON fallback', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();

  const getDeckID = ClientFunction(() => {
    let deckID = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deckID = w.get('id'); });
    return deckID;
  });
  const deckID = await getDeckID();
  const getObjectTypeCounts = ClientFunction(deckID => {
    const objects = widgets.get(deckID).get('faceTemplates').flatMap(face => face.objects || []);
    return {
      image: objects.filter(object => object.type == 'image').length,
      icon: objects.filter(object => object.type == 'icon').length
    };
  });
  const getJSONText = ClientFunction(() => document.querySelector('#jeText').textContent);

  await t
    .click('#topSurface', { offsetX: 10, offsetY: 10 })
    .click('#editorToolbar [icon=style]')
    .click(Selector('#deckEditorTree .deckEditorTreeFace').nth(0))
    .click('#deckEditorTreeAdd')
    .click('#deckEditorAddImage')
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    // this picker shows images only, so a search that only a font icon answers has to say so instead of
    // showing the empty list ("10k" is a material symbol and matches nothing among the images)
    .typeText('#symbolPickerOverlay input', '10k')
    .expect(Selector('#symbolNoResults').visible).ok()
    .expect(Selector('#symbolList').visible).notOk()
    .selectText('#symbolPickerOverlay input')
    .pressKey('delete')
    .expect(Selector('#symbolNoResults').visible).notOk()
    // pin the icon instead of taking whichever comes first: that depends on the order of the
    // game-icons sections in symbols.json, so recategorising them would change the state hash
    .click(Selector('#symbolList .gameicons[data-symbol="viscious-speed/abstract-001"]'))
    .expect(getObjectTypeCounts(deckID)).eql({ image: 3, icon: 0 })
    .click('#deckEditorAddIcon')
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    // the same search in the unrestricted picker does find its one match
    .typeText('#symbolPickerOverlay input', '10k')
    .expect(Selector('#symbolNoResults').visible).notOk()
    .expect(Selector('#symbolList i:not(.hidden)').count).eql(1)
    .selectText('#symbolPickerOverlay input')
    .pressKey('delete')
    .click(Selector('#symbolList .material-symbols').nth(0))
    .expect(getObjectTypeCounts(deckID)).eql({ image: 3, icon: 1 });

  await t
    .click('#editorSidebar [icon=data_object]')
    .expect(getJSONText()).contains(deckID)
    .click('#editorSidebar [icon=data_object]')
    .pressKey('esc')
    .pressKey('esc');
  await compareState(t, 'd052dc1c0a50f93896325518bee01ac8');
});

test('The symbol picker says an image-only search found nothing', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    // the "Pick a symbol" button only shows up while the text is in symbol mode, which the class decides
    w: { id: 'w', type: 'basic', x: 200, y: 200, text: 'home', classes: 'material-symbols' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  // that picker offers the font icons only, so a search that only an image answers ("abbot" is a
  // game-icon) leaves the list empty and has to explain that rather than show a blank card
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_w')
    .click(Selector('#editorModuleTopLeft button[icon=emoji_symbols]'))
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    .typeText('#symbolPickerOverlay input', 'abbot')
    .expect(Selector('#symbolNoResults').visible).ok()
    .expect(Selector('#symbolNoResults').innerText).contains('abbot')
    .expect(Selector('#symbolList').visible).notOk()
    .typeText('#symbolPickerOverlay input', '10k', { replace: true })
    .expect(Selector('#symbolNoResults').visible).notOk()
    .expect(Selector('#symbolList .material-symbols').filterVisible().count).eql(1)
    .click('#symbolPickerOverlay [icon=close]')
    .expect(Selector('#symbolPickerOverlay').visible).notOk();
  await setEditorState(null);
});

// Where the skin tone flyout (client/js/emojivariants.js) is put and which colours it takes are
// decided against the real page, and that is where its bugs have been: a box that hung off the
// viewport, and the editor's dark colours on top of the always-light "Pick icon" overlay. jsdom sees
// neither, so the two live here. The flyout goes into #editor whenever its icon does - the deck
// editor moves the overlay in there as well, which is what made the colours go wrong.
const flyoutAppearance = ClientFunction(() => {
  const flyout = document.querySelector('.emojiVariantFlyout');
  const box = flyout.getBoundingClientRect();
  return {
    parent: flyout.parentNode.id,
    background: getComputedStyle(flyout).backgroundColor,
    onScreen: box.left >= 0 && box.top >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight
  };
});
const overlayBackground = ClientFunction(() => getComputedStyle(document.querySelector('#symbolPickerOverlay')).backgroundColor);
const setDarkMode = ClientFunction(() => document.querySelector('body').classList.add('darkMode'));

test('The skin tone flyout takes the colours of the picker it belongs to', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    w: { id: 'w', type: 'button', x: 200, y: 200, text: 'Icon', icon: '👍' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok();
  await setDarkMode();

  // the sidebar's chips are part of the editor, so their flyout is dark along with it
  await t
    .click('#w_w')
    .click(Selector('.iconInput .propertyPreviewButton'))
    .click(Selector('.propertyValueChip.hasEmojiVariants').nth(0))
    .expect(Selector('.emojiVariantFlyout').exists).ok()
    .expect(flyoutAppearance()).eql({ parent: 'editor', background: 'rgb(8, 9, 10)', onScreen: true })
    .click(Selector('.iconInput .propertyPreviewButton'))   // closes the picker, and the flyout with it
    .expect(Selector('.emojiVariantFlyout').exists).notOk();

  // the fullscreen picker is white wherever it is parented, and the deck editor parents it inside
  // #editor - so the flyout of one of its icons has to stay white too
  await t
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .click('#topSurface', { offsetX: 10, offsetY: 10 })
    .click('#editorToolbar [icon=style]')
    .click(Selector('#deckEditorTree .deckEditorTreeFace').nth(0))
    .click('#deckEditorTreeAdd')
    .click('#deckEditorAddIcon')
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    .expect(overlayBackground()).eql('rgb(255, 255, 255)')
    // wide enough for the forms to stay in the flyout: a search this one could show in the list
    // itself has no flyout to take the colours of (see the test below)
    .typeText('#symbolPickerOverlay input', 'hand')
    .click(Selector('#symbolList i.emoji-color.hasEmojiVariants:not(.hidden)').nth(0))
    .expect(Selector('.emojiVariantFlyout').exists).ok()
    .expect(flyoutAppearance()).eql({ parent: 'editor', background: 'rgb(255, 255, 255)', onScreen: true })
    .click('#symbolPickerOverlay [icon=close]');
  await setEditorState(null);
});

// Which searches are narrow enough for their skin tones to go into the list itself is decided
// against the real icon list - 13288 icons, none of which jsdom has.
const widgetIcon = ClientFunction(() => JSON.stringify(widgets.get('w').get('icon')));
const inlineForms = ClientFunction(() => ({
  forms: document.querySelectorAll('#symbolList .emojiVariantInline:not(.hidden)').length,
  expanded: document.querySelector('#symbolList').classList.contains('emojiVariantsExpanded'),
  marker: getComputedStyle(document.querySelector('#symbolList i.hasEmojiVariants:not(.hidden)'), '::after').display
}));

test('A search narrow enough shows the skin tones in the icon list itself', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    w: { id: 'w', type: 'button', x: 200, y: 200, text: 'Icon', icon: '👍' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_w')
    .click(Selector('.iconInput .propertyPreviewButton'))
    .click(Selector('.propertyPicker button[icon=apps]'))                  // "Show all"
    .expect(Selector('#symbolPickerOverlay').visible).ok()

    // the three thumb emoji and their five tones each, and the corner marker gone because nothing
    // is left for it to point at
    .typeText('#symbolPickerOverlay input', 'thumbs')
    .expect(inlineForms()).eql({ forms: 15, expanded: true, marker: 'none' })

    // a search that would fill the list with them keeps them out, and keeps the flyout - which a
    // click on a marked icon opens instead of picking the icon, so the picker stays where it is
    .typeText('#symbolPickerOverlay input', 'hand', { replace: true })
    .expect(inlineForms()).eql({ forms: 0, expanded: false, marker: 'block' })
    .click(Selector('#symbolList i.emoji-color.hasEmojiVariants:not(.hidden)').nth(0))
    .expect(Selector('.emojiVariantFlyout').exists).ok()
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    .pressKey('esc')
    .expect(Selector('.emojiVariantFlyout').exists).notOk()

    // and a form in the list is picked with a single click, like any other icon of it
    .typeText('#symbolPickerOverlay input', 'victory', { replace: true })
    .expect(inlineForms()).eql({ forms: 5, expanded: true, marker: 'none' })
    .click(Selector('#symbolList .emojiVariantInline').nth(4))
    .expect(Selector('#symbolPickerOverlay').visible).notOk()
    .expect(widgetIcon()).contains('✌🏿');
  await setEditorState(null);
});

// The same for the picker that sits in the sidebar itself, whose list is the chips of its search
// (and, through the same control, the picker of a deck editor property row). Its limit is the
// number of icons the search shows at all, so which searches fit is decided by the real index here
// as well - "woman" has more matches than it can show, "thumbs" has thirty-five.
// The forms sit in the list like every other chip, so a wrapped row of them keeps the columns of
// the rows above it: anything the forms added between the chips would put every row after a group
// out of those columns (offColumn counts the chips that are not on the pitch).
const inlineChips = ClientFunction(() => {
  const lists = document.querySelectorAll('.propertyPickerChips');
  const results = lists[lists.length-1];
  const marked = results.querySelector('.hasEmojiVariants');
  const chips = results.querySelectorAll('.propertyValueChip');
  const left = results.getBoundingClientRect().left;
  const pitch = chips.length ? Math.round(chips[0].getBoundingClientRect().width) + 4 : 1;
  let offColumn = 0;
  for(let i = 0; i < chips.length; ++i)
    if(Math.round(chips[i].getBoundingClientRect().left - left) % pitch)
      ++offColumn;
  return {
    forms: results.querySelectorAll('.emojiVariantInline').length,
    expanded: results.classList.contains('emojiVariantsExpanded'),
    marker: marked ? getComputedStyle(marked, '::after').display : 'no marked chip',
    offColumn
  };
});
const markedResultChip = Selector('.propertyPickerChips').nth(-1).find('.propertyValueChip.hasEmojiVariants').nth(0);
// the picker's search field, which is its only text input - the type toggles are checkboxes and
// the icon scale is a number
const iconPickerSearch = Selector('.propertyPicker input:not([type])');

test('A search narrow enough shows the skin tones in the sidebar icon picker itself', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    w: { id: 'w', type: 'button', x: 200, y: 200, text: 'Icon', icon: '👍' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_w')
    .click(Selector('.iconInput .propertyPreviewButton'))

    // the three thumb emoji and their five tones each, and nothing left for the corner marker to
    // point at
    .typeText(iconPickerSearch, 'thumbs')
    .expect(inlineChips()).eql({ forms: 15, expanded: true, marker: 'none', offColumn: 0 })

    // a search the picker already cuts off has more to show than its tones, so they stay behind
    // the flyout there - which a click on a marked chip opens instead of picking that chip
    .typeText(iconPickerSearch, 'woman', { replace: true })
    .expect(inlineChips()).eql({ forms: 0, expanded: false, marker: 'block', offColumn: 0 })
    .click(markedResultChip)
    .expect(Selector('.emojiVariantFlyout').exists).ok()
    .expect(widgetIcon()).eql('"👍"')
    .pressKey('esc')
    .expect(Selector('.emojiVariantFlyout').exists).notOk()

    // and a form in the list is picked with a single click, like any other chip of it
    .typeText(iconPickerSearch, 'victory', { replace: true })
    .expect(inlineChips()).eql({ forms: 5, expanded: true, marker: 'none', offColumn: 0 })
    .click(Selector('.propertyPickerChips').nth(-1).find('.emojiVariantInline').nth(4))
    .expect(widgetIcon()).contains('✌🏿');
  await setEditorState(null);
});

test('The inline icon picker hands its search term to the symbol picker', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    w: { id: 'w', type: 'button', x: 200, y: 200, icon: 'casino' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const picker = Selector('.propertyPicker').filterVisible();
  const pickerSearch = picker.find('input:not([type])').nth(0);
  // the transferred term is selected, so typing a different search replaces it instead of appending to it
  const searchSelection = ClientFunction(() => {
    const input = document.querySelector('#symbolPickerOverlay input');
    return { start: input.selectionStart, end: input.selectionEnd, focused: document.activeElement == input };
  });
  // the search field is a type=search input, so the browser draws its own clear button in it - that button
  // empties the field and fires input without ever firing a keystroke, exactly like paste, cut and drop do
  const clearSearchNatively = ClientFunction(() => {
    const input = document.querySelector('#symbolPickerOverlay input');
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_w')
    .click(Selector('.pickerInput.iconInput .propertyPreviewButton').nth(0))
    .typeText(pickerSearch, 'dragon')
    // the button opens the picker with this search in it, so it offers more of what the user is
    // looking for rather than everything there is
    .expect(picker.find('button[icon=apps]').textContent).eql('Browse more...')
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    // the search the user already typed carries over, so the picker opens filtered instead of
    // making them type it again in a list of thousands of icons
    .expect(Selector('#symbolPickerOverlay input').value).eql('dragon')
    .expect(searchSelection()).eql({ start: 0, end: 6, focused: true })
    .expect(Selector('#symbolList i:not(.hidden)').count).gt(0)
    .expect(Selector('#symbolList i.hidden').count).gt(0)
    // opening filtered is only helpful if the picker says so: how much of the list is left, and the
    // way back to all of it - a short list otherwise reads as the whole catalogue
    .expect(Selector('#symbolSearchStatus').visible).ok()
    .expect(Selector('#symbolSearchStatus span').textContent).match(/^\d+ of \d+ icons match "dragon"$/)
    // both pickers rank the same way, so a term transferred from the inline one finds the same
    // icons here - including the ones only a second term narrows down to
    .typeText('#symbolPickerOverlay input', 'dragon head', { replace: true })
    .expect(Selector('#symbolList i:not(.hidden)').count).gt(0);

  // emptying the field the way the browser's own clear button does has to filter again as well
  await clearSearchNatively();

  await t
    .expect(Selector('#symbolSearchStatus').visible).notOk()
    .expect(Selector('#symbolList i.hidden').count).eql(0)
    .typeText('#symbolPickerOverlay input', 'dragon', { replace: true })
    .expect(Selector('#symbolSearchStatus').visible).ok()
    // "Show all icons" empties the search field, which is the whole list back in one click
    .click('#symbolSearchStatus button')
    .expect(Selector('#symbolPickerOverlay input').value).eql('')
    .expect(Selector('#symbolSearchStatus').visible).notOk()
    .expect(Selector('#symbolList i.hidden').count).eql(0)
    .expect(Selector('#symbolList h2.hidden').count).eql(0)
    .click('#symbolPickerOverlay [icon=close]')
    .expect(Selector('#symbolPickerOverlay').visible).notOk()
    // an icon whose name carries uppercase letters ([card_K]) has to be found on both sides of the
    // handover, or the term the inline picker answered comes up empty in the one it opens
    .typeText(pickerSearch, 'card_k', { replace: true })
    .expect(picker.find('.propertyValueChip[data-value="[card_K]"]').exists).ok()
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    .expect(Selector('#symbolList i[data-symbol="[card_K]"]').hasClass('hidden')).notOk()
    .expect(Selector('#symbolList i.exactMatch:not(.hidden)').getAttribute('data-symbol')).eql('[card_K]')
    .click('#symbolPickerOverlay [icon=close]');
  await setEditorState(null);
});

test('The inline icon picker hands its chosen libraries to the symbol picker', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    w: { id: 'w', type: 'button', x: 200, y: 200, icon: 'casino' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const picker = Selector('.propertyPicker').filterVisible();
  const pickerSearch = picker.find('input:not([type])').nth(0);

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_w')
    .click(Selector('.pickerInput.iconInput .propertyPreviewButton').nth(0))
    // switching a library off and then being handed icons from it anyway contradicts the filter the
    // user just set, so the "Libraries:" checkboxes travel with the search term
    .click(picker.find('.iconPickerFilterChip').withText('Game Icons').find('input'))
    .typeText(pickerSearch, 'flag')
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    .expect(Selector('#symbolList i:not(.hidden)').count).gt(0)
    .expect(Selector('#symbolList i[data-type=game-icons]:not(.hidden)').count).eql(0)
    // ...and every library left ticked has to arrive whole. The emoji drawn from their artwork - the
    // 269 flags among them - are what notices first if the filter reads data-type as anything but
    // the library the icon belongs to
    .expect(Selector('#symbolList i.emojiAsImage:not(.hidden)').count).gt(0)
    .expect(Selector('#symbolList i.emojiAsImage:not([data-type=emoji-color])').count).eql(0)
    .expect(Selector('#symbolList i[data-type=emoji-color]:not(.hidden)').count).gt(0)
    .expect(Selector('#symbolList i[data-type=material-symbols]:not(.hidden)').count).gt(0)
    // the picker has no library checkboxes of its own, so it has to say which filter it is under
    .expect(Selector('#symbolSearchStatus span').textContent).match(/^\d+ of \d+ icons from 4 of 5 libraries match "flag"$/)
    // ...and "Show all icons" is the way back from both filters at once
    .click('#symbolSearchStatus button')
    .expect(Selector('#symbolPickerOverlay input').value).eql('')
    .expect(Selector('#symbolSearchStatus').visible).notOk()
    .expect(Selector('#symbolList i.hidden').count).eql(0)
    .click('#symbolPickerOverlay [icon=close]')
    // a library filter is only what this one picker was opened with: the next one is unfiltered again
    .click(Selector('.pickerInput.imageInput .propertyPreviewButton').nth(0))
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolSearchStatus').visible).notOk()
    .expect(Selector('#symbolList i.hidden').count).eql(0)
    .click('#symbolPickerOverlay [icon=close]');
  await setEditorState(null);
});

test('The inline image picker hands its search term to the symbol picker', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    w: { id: 'w', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const picker = Selector('.propertyPicker').filterVisible();
  const pickerSearch = picker.find('input:not([type])').nth(0);
  const imageProperty = ClientFunction(() => widgets.get('w').get('image'));

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_w')
    .click(Selector('.pickerInput.imageInput .propertyPreviewButton').nth(0))
    .typeText(pickerSearch, 'dragon')
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolPickerOverlay').visible).ok()
    .expect(Selector('#symbolPickerOverlay input').value).eql('dragon')
    // this picker offers images only, so the transferred term is narrowed by the search and by the
    // font family hidden in CSS - the result counters have to agree with both
    .expect(Selector('#symbolPickerOverlay').hasClass('hideFonts')).ok()
    .expect(Selector('#symbolNoResults').visible).notOk()
    .expect(Selector('#symbolList i:not(.hidden)').filterVisible().count).gt(0)
    // the same dialog is the image picker here, so it calls what it offers images - the field the term
    // came from searched images - and its count leaves the hidden font family out
    .expect(Selector('#symbolPickerOverlay h1').textContent).eql('Pick image')
    .expect(Selector('#symbolPickerOverlay input').getAttribute('placeholder')).contains('what the image shows')
    .expect(Selector('#symbolSearchStatus span').textContent).match(/^\d+ of \d+ images match "dragon"$/)
    .expect(Selector('#symbolSearchStatus button').textContent).eql('Show all images')
    // ...so a term that only font icons answer ends up empty and has to say so
    .typeText('#symbolPickerOverlay input', '10k', { replace: true })
    .expect(Selector('#symbolNoResults').visible).ok()
    .expect(Selector('#symbolNoResults').textContent).contains('No images match "10k".')
    .expect(Selector('#symbolList').visible).notOk()
    .click('#symbolPickerOverlay [icon=close]')
    .expect(Selector('#symbolPickerOverlay').visible).notOk()
    // ...and the next picker opened from an icon field is an icon picker again
    .click(Selector('.pickerInput.iconInput .propertyPreviewButton').nth(0))
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolPickerOverlay h1').textContent).eql('Pick icon')
    .click('#symbolPickerOverlay [icon=close]')
    // a flag emoji is a color emoji like any other, so picking one has to hand back its image URL -
    // an unrecognized type resolves to url: null, which clears the image instead of setting it
    .click(Selector('.pickerInput.imageInput .propertyPreviewButton').nth(0))
    .typeText(pickerSearch, 'flag', { replace: true })
    .click(picker.find('button[icon=apps]'))
    .expect(Selector('#symbolList i.emojiAsImage:not(.hidden)').count).gt(0)
    .click(Selector('#symbolList i.emojiAsImage:not(.hidden)').nth(0))
    .expect(imageProperty()).match(/^\/i\/noto-emoji\/emoji_u[0-9a-f_]+\.svg$/);
  await setEditorState(null);
});

test('Deck editor: breadcrumb undo and redo', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();

  const getDeckID = ClientFunction(() => {
    let deckID = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deckID = w.get('id'); });
    return deckID;
  });
  const deckID = await getDeckID();

  const editTextAndUndoImmediately = ClientFunction(() => {
    const rows = document.querySelectorAll('#deckEditorSidebar .deckEditorObjectProperties .genericInput');
    let input = null;
    for(let i=0; i<rows.length; ++i)
      if(rows[i].querySelector('label').textContent == 'value')
        input = rows[i].querySelector('input');
    input.value = 'Changed before debounce';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    document.querySelector('#deckEditorUndo').click();
  });
  const getHistoryLength = ClientFunction(() => document.querySelectorAll('#deckEditorBreadcrumb .deckEditorCrumb').length);
  const getFirstObjectValue = ClientFunction(deckID => {
    for(const face of widgets.get(deckID).get('faceTemplates'))
      for(const object of face.objects || [])
        if(object.type == 'text')
          return object.value;
    return null;
  });

  const deckNode = Selector('#deckEditorTree .deckEditorTreeDeck');
  await t
    .click(`#w_${deckID}`) // selects the deck, showing the abbreviated Basic/Other properties panel
    .click('#propertiesOpenDeckEditor') // opens the full deck editor
    .click('#deckEditorStripAdd')  // step 1
    .click(deckNode)                         // select the deck
    .click('#deckEditorTreeAdd')             // step 2: deck "+" adds a face (now empty, selected)
    .click('#deckEditorTreeAdd')             // reveal the add-object controls (UI only, not a history step)
    .click('#deckEditorAddText');             // step 3
  await t.expect(getHistoryLength()).eql(4);
  await editTextAndUndoImmediately();         // flushes and undoes pending step 4, before its 500ms timer fires
  await t
    .expect(getFirstObjectValue(deckID)).eql('Text')
    .click('#deckEditorUndo')                 // undo step 3 (the added object)
    .click('#deckEditorRedo')                 // restore and then remove it again to exercise redo without changing the old final state
    .click('#deckEditorUndo')
    .pressKey('esc');
  await compareState(t, '261ba6765efc84b628f1d62ba7e679d6');
});

test('Deck editor: remote update preserves an unrelated pending edit', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();

  const getDeckID = ClientFunction(() => {
    let deckID = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deckID = w.get('id'); });
    return deckID;
  });
  const deckID = await getDeckID();
  const editAndReceiveRemoteChange = ClientFunction(deckID => {
    const rows = document.querySelectorAll('#deckEditorSidebar .deckEditorObjectProperties .genericInput');
    let input = null;
    for(let i=0; i<rows.length; ++i)
      if(rows[i].querySelector('label').textContent == 'value')
        input = rows[i].querySelector('input');
    input.value = 'Pending local edit';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    const cardTypes = JSON.parse(JSON.stringify(widgets.get(deckID).get('cardTypes')));
    cardTypes['type 1'].receivedProperty = 'Remote value';
    sendRawDelta({ s: { [deckID]: { cardTypes }}, c: 'Another player updated card types' });
  });
  const getEditedValues = ClientFunction(deckID => {
    const deck = widgets.get(deckID);
    let text = null;
    for(const face of deck.get('faceTemplates'))
      for(const object of face.objects || [])
        if(object.type == 'text')
          text = object.value;
    return { text, receivedProperty: deck.get('cardTypes')['type 1'].receivedProperty };
  });

  const deckNode = Selector('#deckEditorTree .deckEditorTreeDeck');
  await t
    .click(`#w_${deckID}`) // selects the deck, showing the abbreviated Basic/Other properties panel
    .click('#propertiesOpenDeckEditor') // opens the full deck editor
    .click('#deckEditorStripAdd')
    .click(deckNode)
    .click('#deckEditorTreeAdd')
    .click('#deckEditorTreeAdd')
    .click('#deckEditorAddText');
  await editAndReceiveRemoteChange(deckID);
  await t
    .expect(getEditedValues(deckID)).eql({ text: 'Pending local edit', receivedProperty: 'Remote value' })
    .pressKey('esc');
  await compareState(t, 'c6db1d55c7f0bc9fe6f061f61662d046');
});

// Two different fields edited within one debounce window, then a structural action right after, must stay
// three separate undo steps: undoing the added face must not revert the typed edits, and undoing once more
// must revert only the second field.
test('Deck editor: rapid cross-field edits stay separate undo steps', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();

  const getDeckID = ClientFunction(() => {
    let deckID = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deckID = w.get('id'); });
    return deckID;
  });
  const deckID = await getDeckID();

  const rapidEditsThenAddFace = ClientFunction(() => new Promise(resolve => {
    const setField = (label, value) => {
      const rows = document.querySelectorAll('#deckEditorSidebar .deckEditorObjectProperties .genericInput');
      for(const row of rows) {
        if(row.querySelector('label').textContent == label) {
          const input = row.querySelector('input');
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
      }
    };
    setField('value', 'RapidValue');
    setTimeout(() => { // second field well within the first field's 500ms debounce window
      setField('fontSize', '55');
      setTimeout(() => { // structural action while the second field's commit is still pending
        document.querySelector('#deckEditorTree .deckEditorTreeDeck').click(); // select the deck, then add a face
        document.querySelector('#deckEditorTreeAdd').click();
        setTimeout(resolve, 200);
      }, 50);
    }, 50);
  }));
  const getTextObject = ClientFunction(deckID => {
    for(const face of widgets.get(deckID).get('faceTemplates'))
      for(const object of face.objects || [])
        if(object.type == 'text')
          return { value: object.value, fontSize: object.fontSize };
    return null;
  });
  const getFaceCount = ClientFunction(deckID => widgets.get(deckID).get('faceTemplates').length);

  await t
    .click(`#w_${deckID}`) // selects the deck, showing the abbreviated Basic/Other properties panel
    .click('#propertiesOpenDeckEditor') // opens the full deck editor
    .click('#deckEditorStripAdd')
    .click(Selector('#deckEditorTree .deckEditorObjectRow').nth(0)) // select the existing object
    .click('#deckEditorTreeAdd')                                    // reveal the add-object controls
    .click('#deckEditorAddText');
  await rapidEditsThenAddFace();
  await t
    .expect(getFaceCount(deckID)).eql(3)
    .click('#deckEditorUndo') // reverts only the added face
    .expect(getFaceCount(deckID)).eql(2)
    .expect(getTextObject(deckID)).eql({ value: 'RapidValue', fontSize: 55 })
    .click('#deckEditorUndo') // reverts only the fontSize edit
    .expect(getTextObject(deckID)).eql({ value: 'RapidValue', fontSize: 20 })
    .pressKey('esc');
  await compareState(t, '5aa7273ddccb7e6f55a8a57715e83437');
});

// Regression test for the crash reported on switching games while a deck was being edited (the previously
// selected deck/card no longer exists when the new state arrives). TestCafe fails the test on any uncaught
// client error, so simply performing the switch guards against the crash coming back.
test('Deck editor: switching games while editing does not crash', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();

  const getDeckID = ClientFunction(() => {
    let deckID = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deckID = w.get('id'); });
    return deckID;
  });
  const deckID = await getDeckID();

  await t
    .click(`#w_${deckID}`) // selects the deck, showing the abbreviated Basic/Other properties panel
    .click('#propertiesOpenDeckEditor') // opens the full deck editor
    .click('#deckEditorStripAdd'); // make a change, leaving the deck editor open

  // Simulate switching to another game: replace the whole room state. The deck being edited disappears.
  await setRoomState({ switchedLabel: { id: 'switchedLabel', type: 'label', x: 100, y: 100, text: 'Another game' } });

  // The deck editor must have closed and the client must still be alive and interactive.
  await t.expect(Selector('body').hasClass('deckEditorActive')).notOk();
  await compareState(t, 'fa933ba639405309b6cf6aef448bfeb4');
});

// Covers creating a deck from the Properties tab radio option and the newer sidebar features: deleting all
// faces and adding a color box to a faceless deck (auto-creates the face), one-click per-card-type
// conversion, face border/radius editing, per-row property deletion and cardDefaults editing with undo.
// Also guards against Escape leaking to the room editor behind the deck editor (it used to toggle the
// sidebar tab and could exit edit mode entirely).
test('Deck editor: create deck from scratch with color box, face and defaults', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  // All sidebar sections share the same row markup; find a row by its section header and label text. Scan every
  // sibling up to the next header (an image object puts its Upload button between the header and the rows).
  const findRow = (header, label) => {
    const headers = document.querySelectorAll('#deckEditorSidebar header');
    for(let i = 0; i < headers.length; ++i) {
      if(headers[i].querySelector('h2').textContent != header)
        continue;
      for(let el = headers[i].nextElementSibling; el && el.tagName != 'HEADER'; el = el.nextElementSibling) {
        const rows = el.querySelectorAll('.genericInput');
        for(let j = 0; j < rows.length; ++j)
          if(rows[j].querySelector('label').textContent == label)
            return rows[j];
      }
    }
    return null;
  };
  // Card defaults rows are fixed-type inputs now (no per-row type dropdown); width/height are number fields.
  const setField = ClientFunction((header, label, value) => {
    const row = findRow(header, label);
    if(!row)
      return false;
    const input = row.querySelector('input');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }, { dependencies: { findRow } });
  // The "Entire face" band uses plain number inputs (border/radius/enlarge), not the generic dropdown rows.
  const setNumberField = ClientFunction((header, label, value) => {
    const headers = document.querySelectorAll('#deckEditorSidebar header');
    for(let i = 0; i < headers.length; ++i) {
      if(headers[i].querySelector('h2').textContent != header)
        continue;
      const rows = headers[i].nextElementSibling.querySelectorAll('.deckEditorNumberInput');
      for(let j = 0; j < rows.length; ++j)
        if(rows[j].querySelector('label').textContent == label) {
          const input = rows[j].querySelector('input');
          input.value = value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
          return true;
        }
    }
    return false;
  });
  const clickRowButton = ClientFunction((header, label, buttonSelector) => {
    const row = findRow(header, label);
    const button = row && row.querySelector(buttonSelector);
    if(!button)
      return false;
    button.click();
    return true;
  }, { dependencies: { findRow } });
  // Entire-face properties (border/radius/enlarge/custom) are rows only while present; add one via the section's
  // "add property" control (the first .deckEditorAddProperty). border/radius are forced to numbers on the face.
  const addFaceProperty = ClientFunction(name => {
    const add = document.querySelectorAll('#deckEditorSidebar .deckEditorAddProperty')[0];
    if(!add)
      return false;
    add.querySelector('input').value = name;
    add.querySelector('button').click();
    return true;
  });

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#editor .noSelectionButton[icon=style]') // "Open deck editor": opens the empty editor (no auto-created deck)
    .click('#deckEditorAddDeck')                     // Add New Deck submenu (defaults to the Empty deck option)
    .click('#deckEditorNewDeckPanel button')         // "Create empty deck" -> creates a starter deck and opens it
    .setNativeDialogHandler(() => true)
    .click(Selector('#deckEditorTree .deckEditorTreeFace').nth(0)).click('#deckEditorTreeDelete') // delete a face
    .click(Selector('#deckEditorTree .deckEditorTreeFace').nth(0)).click('#deckEditorTreeDelete') // delete the other -> faceless deck
    .click('#deckEditorTreeAdd')                    // faceless deck: reveal the add-object controls
    .click('#deckEditorAddColor');                  // no faces left: auto-creates the first face
  // the color box is selected: bind its color to a new "color" card-type property via the Dynamic properties
  // Link control (the per-row split button was removed; both sides are type-or-pick comboboxes)
  await t
    .typeText('.deckEditorAddBinding .objectProperty', 'color')
    .typeText('.deckEditorAddBinding .typeProperty', 'color')
    .click('.deckEditorAddBindingButton');
  // The add-property type selector's "color" option seeds the row with a color value, so it gets the swatch +
  // color picker right away even though the property is not named after a color.
  const addObjectProperty = ClientFunction((name, type) => {
    const add = document.querySelectorAll('#deckEditorSidebar .deckEditorAddProperty')[0];
    if(!add)
      return false;
    add.querySelector('input').value = name;
    add.querySelector('select').value = type;
    add.querySelector('button').click();
    return true;
  });
  const rowHasColorPicker = ClientFunction(label => {
    const rows = document.querySelectorAll('#deckEditorSidebar .genericInput');
    for(let i = 0; i < rows.length; ++i)
      if(rows[i].querySelector('label').textContent == label)
        return rows[i].classList.contains('hasColorPicker');
    return false;
  });
  await t.expect(addObjectProperty('background', 'color')).ok();
  await t.expect(rowHasColorPicker('background')).ok();
  await t.wait(700); // let the debounced faceTemplates commit fire
  await t.pressKey('esc'); // deselect the object -> the sidebar falls back to the object's face
  // The sidebar's tab bar follows the selection and switches the scope being edited: Escape just dropped the
  // face object, so Face is showing. Object stays selectable (it offers the add-object "+" even without a
  // selection) and then only says that nothing is selected.
  const sidebarTab = id => Selector(`#deckEditorTab_${id}`);
  const sidebarHeaders = ClientFunction(() => {
    const titles = [];
    const headers = document.querySelectorAll('#deckEditorSidebar header h2');
    for(let i = 0; i < headers.length; ++i)
      titles.push(headers[i].textContent);
    return titles;
  });
  await t
    .expect(sidebarTab('face').hasClass('active')).ok()
    .expect(sidebarTab('object').hasAttribute('disabled')).notOk()
    .expect(sidebarHeaders()).eql([ 'Entire face properties' ])
    .click(sidebarTab('object'))
    .expect(sidebarHeaders()).eql([])
    .expect(Selector('#deckEditorSidebar p.deckEditorSectionNote').exists).ok()
    // add / copy / delete of the active scope are repeated at the top of the tab; without a selected object
    // only the "+" is usable
    .expect(Selector('#deckEditorSidebar .deckEditorSidebarToolbar button').nth(0).hasAttribute('disabled')).notOk()
    .expect(Selector('#deckEditorSidebar .deckEditorSidebarToolbar button').nth(1).hasAttribute('disabled')).ok()
    .click(sidebarTab('cardType'))
    .expect(sidebarHeaders()).eql([ 'Card type properties' ])
    .click(sidebarTab('face'));
  await t.expect(addFaceProperty('radius')).ok(); // radius is a row only once added
  await t.expect(setNumberField('Entire face properties', 'radius', 8)).ok();
  await t.wait(700); // let the debounced faceTemplates commit fire
  // edit the card defaults, which live on the "All Cards" tab
  await t.click(sidebarTab('defaults'));
  await t.expect(setField('Card defaults', 'width', 120)).ok();
  await t.wait(700); // let the debounced cardDefaults commit fire
  await t.expect(clickRowButton('Card defaults', 'width', '.deckEditorDeleteProperty')).ok();
  await t.click('#deckEditorUndo'); // restores the deleted width
  await t.click('#deckEditorStripCopy'); // copies "type 1" (still current) including its color property
  await t.pressKey('esc');          // closes the deck editor - and only the deck editor
  await t.expect(Selector('body').hasClass('deckEditorActive')).notOk();
  await t.expect(Selector('body').hasClass('edit')).ok(); // Escape must not have left edit mode
  await compareState(t, 'a3826d837df312e2612e461c40a1bf15');
});

test('Deck editor: toolbar button toggles the editor and stays in sync with Escape', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-empty-deck'); // the added deck is selected, so the toolbar button opens it

  const toolbarButton = Selector('#editorToolbar .editorToolbarButton button[icon=style]');

  // open via the toolbar toggle button
  await t.click('#editorToolbar [icon=style]');
  await t.expect(Selector('body').hasClass('deckEditorActive')).ok();
  await t.expect(toolbarButton.hasClass('active')).ok();
  await t.expect(Selector('#deckEditorClose').exists).ok(); // the Close button next to Card view

  // close via the same button
  await t.click('#editorToolbar [icon=style]');
  await t.expect(Selector('body').hasClass('deckEditorActive')).notOk();
  await t.expect(toolbarButton.hasClass('active')).notOk();

  // reopen and turn "Card view" off: the card stage hides and the room shows through it, while the tree,
  // property sidebar and card type strip stay on screen
  await t.click('#editorToolbar [icon=style]');
  await t.expect(Selector('body').hasClass('deckEditorActive')).ok();
  await t.click('#deckEditorCardView');
  await t
    .expect(Selector('body').hasClass('deckEditorRoomVisible')).ok()
    .expect(Selector('#deckEditorCardView').hasClass('active')).notOk()
    .expect(Selector('#deckEditorMain').visible).notOk()
    .expect(Selector('#deckEditorSidebar').visible).ok();
  await t.click('#deckEditorCardView');
  await t
    .expect(Selector('body').hasClass('deckEditorRoomVisible')).notOk()
    .expect(Selector('#deckEditorCardView').hasClass('active')).ok()
    .expect(Selector('#deckEditorMain').visible).ok();

  // close with Escape -> the button must deactivate too
  await t.pressKey('esc');
  await t.expect(Selector('body').hasClass('deckEditorActive')).notOk();
  await t.expect(toolbarButton.hasClass('active')).notOk();

  // close via the Close button next to Card view -> the toolbar button must deactivate too
  await t.click('#editorToolbar [icon=style]');
  await t.expect(Selector('body').hasClass('deckEditorActive')).ok();
  await t.click('#deckEditorClose');
  await t.expect(Selector('body').hasClass('deckEditorActive')).notOk();
  await t.expect(toolbarButton.hasClass('active')).notOk();
});

// With no deck in the game, the toolbar button creates a starter deck (like the Properties tab option) and
// opens it, instead of doing nothing.
test('Deck editor: toolbar button opens an empty editor when the game has none', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  const deckCount = ClientFunction(() => {
    let count = 0;
    widgets.forEach(w => { if(w.get('type') == 'deck') count++; });
    return count;
  });

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]'); // no deck exists yet
  await t
    .expect(Selector('body').hasClass('deckEditorActive')).ok()  // the editor opens...
    .expect(deckCount()).eql(0)      // ...but no deck is auto-created
    .pressKey('esc')
    .expect(Selector('body').hasClass('deckEditorActive')).notOk();
});

test('Deck editor: a css property is edited as declaration rows in every scope', async t => {
  await setRoomState({
    d1: {
      id: 'd1', type: 'deck',
      cardDefaults: { width: 103, height: 160, css: 'color: red; font-weight: bold' },
      cardTypes: { a: { css: { background: '#ffcc00' } } },
      faceTemplates: [ { css: { border: '2px solid green' }, objects: [
        { type: 'text', x: 5, y: 5, width: 90, height: 30, fontSize: 16, value: 'hi', css: 'font-style: italic' },
        { type: 'text', x: 5, y: 45, width: 90, height: 30, fontSize: 16, value: 'ho', css: 'font-style: italic' }
      ] } ]
    },
    c1: { id: 'c1', type: 'card', deck: 'd1', cardType: 'a', x: 300, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setName(t);

  const deckProperty = ClientFunction(property => JSON.stringify(widgets.get('d1').get(property)));
  const tab = id => Selector(`#deckEditorTab_${id}`);
  const cssProperty = Selector('#deckEditorSidebar .deckEditorCssProperty');
  const cssText = cssProperty.find('input.cssRowText');
  const openList = Selector('#deckEditorSidebar .deckEditorCssPickerButton');
  const rows = Selector('#deckEditorSidebar .deckEditorCssProperty .cssDeclarationRow');
  const names = Selector('#deckEditorSidebar .deckEditorCssProperty .cssDeclarationName');
  const values = Selector('#deckEditorSidebar .deckEditorCssProperty .cssDeclarationValue');
  const addClassRow = Selector('#deckEditorSidebar .deckEditorCssProperty input').withAttribute('placeholder', /new class/);
  const objectRow = Selector('#deckEditorTree .deckEditorObjectRow');
  const objectsWithCss = ClientFunction(text => widgets.get('d1').get('faceTemplates')[0].objects.filter(object=>String(object.css).indexOf(text) != -1).length);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]')
    .click(tab('defaults'))
    // a css property is a text row like every other property of the sidebar...
    .expect(cssText.value).eql('color: red; font-weight: bold')
    // ...with the declaration rows of the Edit Widgets tab behind its button. The card defaults become
    // properties of every card, so their css is a widget css: it has the class/selector sections that tab
    // offers, and the string form stays a string
    .click(openList)
    .expect(rows.count).eql(2)
    .expect(names.nth(0).value).eql('color')
    .expect(addClassRow.exists).ok()
    .typeText(values.nth(0), 'blue', { replace: true })
    .expect(deckProperty('cardDefaults')).contains('color: blue; font-weight: bold;');

  // the face template's own css styles the face div itself, which the engine writes into a style
  // attribute - so no class/selector sections there
  await t
    .click(tab('face'))
    .click(openList)
    .expect(rows.count).eql(1)
    .expect(names.nth(0).value).eql('border')
    .expect(addClassRow.exists).notOk()
    .typeText(values.nth(0), '3px solid blue', { replace: true })
    .expect(deckProperty('faceTemplates')).contains('"css":{"border":"3px solid blue"}')
    // the row follows what the list writes
    .expect(cssText.value).eql('border: 3px solid blue;');

  // a declaration switched off leaves the deck without losing its place in the list
  await t
    .click(tab('cardType'))
    .click(openList)
    .expect(rows.count).eql(1)
    .click(Selector('#deckEditorSidebar .cssDeclarationToggle').nth(0))
    .expect(deckProperty('cardTypes')).eql('{"a":{}}')
    .click(Selector('#deckEditorSidebar .cssDeclarationToggle').nth(0))
    .expect(deckProperty('cardTypes')).eql('{"a":{"css":{"background":"#ffcc00"}}}');

  // several face objects that agree on their css get one set of declaration rows, editing all of them at once
  await t
    .click(objectRow.nth(0))
    .click(objectRow.nth(1), { modifiers: { ctrl: true } })
    .click(tab('object'))
    .click(openList)
    .expect(rows.count).eql(1)
    .expect(names.nth(0).value).eql('font-style')
    .typeText(values.nth(0), 'oblique', { replace: true })
    .expect(objectsWithCss('oblique')).eql(2);

  // typing into the row itself is the same edit as filling in the rows
  await t
    .click(objectRow.nth(0))
    .click(tab('object'))
    .typeText(cssText, 'font-weight: bold', { replace: true })
    // a css written as a string stays a string, like the rows keep it
    .expect(deckProperty('faceTemplates')).contains('"css":"font-weight: bold')
    .click(openList)
    .expect(rows.count).eql(1)
    .expect(names.nth(0).value).eql('font-weight')
    .click(Selector('#deckEditorSidebar .deckEditorCssProperty .cssDeclarationRow button[icon=delete]'))
    // the last declaration removed is no css property at all, rather than an empty one
    .expect(objectsWithCss('font-weight')).eql(0);

  // ...but declarations can only be edited from a shared starting point, so once the selected objects
  // disagree the css falls back to the plain "(mixed)" row every other property has
  await t
    .click(objectRow.nth(1), { modifiers: { ctrl: true } })
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(2)
    .expect(cssProperty.exists).notOk()
    .expect(Selector('#deckEditorSidebar .deckEditorObjectProperties input').withAttribute('placeholder', '(mixed)').exists).ok();
});

// The "Add a new deck" wizard's text-cards section: every typed line becomes a card type with a "text"
// property, the design inputs shape the two faces and the deck lands in a holder with cards, like the other
// wizard sections. Card type names are derived from the text, deduplicated, and fall back to a running number
// when a line has no usable characters (the "______" line below).
test('Deck editor: add a deck of text cards from the new deck wizard', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=text]');

  // A multi-line value in one go - typeText would send the newlines as key presses.
  await ClientFunction(() => {
    const textarea = document.querySelector('.textCardsInput');
    textarea.value = 'A short one.\n______ + ______ = ______.\nA short one.';
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
  })();

  // A typed value ignores the input's "min"/"max", so an out-of-range card width must be clamped to the
  // declared range (20-600) rather than reaching the deck - here visible on the real-size preview card.
  const setDesignValue = ClientFunction((selector, value) => {
    const input = document.querySelector(selector);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await setDesignValue('.textCardsWidth', '-50');
  await t.expect(Selector('.textCardsPreviewCard').getStyleProperty('width')).eql('20px');
  await setDesignValue('.textCardsWidth', '150');

  await t
    .typeText('.textCardsLabel', 'Test Deck')
    .typeText('.textCardsFontSize', '20', { replace: true })
    .typeText('.textCardsCopies', '2', { replace: true })
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(3); // the wizard's deck is now open
  await compareState(t, 'bac90198761e33be360df604952691bd');
});

// The other way of cutting the typed text into cards: with a blank line as the separator a card's text keeps
// the line breaks inside it, and the deck label - a textarea - carries its own onto the card backs, where the
// front's one-line footer flattens them back into spaces.
test('Deck editor: text cards with line breaks in the new deck wizard', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=text]')
    .click('.textCardsSplit input[value=block]');

  // Indented lines, a doubled separator and a trailing blank line: all of them are trimmed away, so this is
  // two card types, the first of which is two lines long.
  await ClientFunction(() => {
    for(const [ selector, value ] of [
      [ '.textCardsInput', 'Cards that make\n   you think twice\n\n\nA short one.\n\n' ],
      [ '.textCardsLabel', 'Line\nBreak\nDeck' ]
    ]) {
      const element = document.querySelector(selector);
      element.value = value;
      element.dispatchEvent(new Event('input', { bubbles: true }));
    }
  })();

  await t
    .expect(Selector('.textCardsStatus').innerText).eql('2 card types × 1 = 2 cards.')
    .expect(Selector('.textCardsPreviewCard .cardFace.active .cardFaceObject').nth(1).textContent).eql('Cards that make\nyou think twice')
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(2); // the wizard's deck is now open

  const deck = await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    return {
      cardTypes: deck.get('cardTypes'),
      back: deck.get('faceTemplates')[0].objects[1].value,
      footer: deck.get('faceTemplates')[1].objects[2].value
    };
  })();

  await t
    .expect(deck.cardTypes).eql({
      'Cards that make you think twic': { text: 'Cards that make\nyou think twice' },
      'A short one': { text: 'A short one.' }
    })
    .expect(deck.back).eql('Line\nBreak\nDeck')
    .expect(deck.footer).eql('Line Break Deck');
});

// The wizard's front/back image section: both uploads are sorted by file name - numerically, so front2 comes
// before front10 - and then matched up position by position, giving every card type its own back image. The
// card size comes from the aspect ratio of the first front image.
test('Deck editor: pair front and back images in the new deck wizard', async t => {
  // 40x60 SVGs, one per file name so the pairing is visible in the resulting cardTypes.
  const asset = fileName=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><title>${fileName}</title></svg>`).toString('base64')}`;
  const fronts = [ 'front10.png', 'front2.png', 'front1.png' ];
  const backs  = [ 'back2.png', 'back10.png', 'back1.png' ];
  const fileNameOfAsset = {};
  for(const fileName of [ ...fronts, ...backs ])
    fileNameOfAsset[asset(fileName)] = fileName;

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=imagePairs]');

  // The uploads go through a file picker that can't be driven from a test, so uploadAsset is replaced by a
  // stub handing the wizard the asset paths the server would have returned for the files below.
  const stubUploadOf = ClientFunction(assets => {
    window.uploadAsset = callback => {
      for(const [ fileName, imagePath ] of assets)
        callback(imagePath, fileName);
    };
  });
  const uploadButton = Selector('#deckEditorNewDeckPanel [icon=upload]');

  await stubUploadOf(fronts.map(fileName=>[ fileName, asset(fileName) ]));
  await t.click(uploadButton.nth(0));
  await stubUploadOf(backs.map(fileName=>[ fileName, asset(fileName) ]));
  await t.click(uploadButton.nth(1));

  // The card width is read from the first front image, so wait until the browser knows its size.
  const firstFrontHeight = ClientFunction(() => document.querySelector('.imagePairList img').naturalHeight);
  await t.expect(firstFrontHeight()).eql(60);

  await t
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(3); // the wizard's deck is now open

  const deck = await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    return {
      width: deck.get('cardDefaults').width,
      pairs: Object.entries(deck.get('cardTypes')).map(([ cardType, c ])=>`${cardType}: ${fileNameOfAsset[c.image]} + ${fileNameOfAsset[c.backImage]}`)
    };
  }, { dependencies: { fileNameOfAsset } })();

  await t.expect(deck.pairs).eql([
    'front1: front1.png + back1.png',
    'front2: front2.png + back2.png',
    'front10: front10.png + back10.png'
  ]);
  await t.expect(deck.width).eql(107); // 40x60 fronts at the default card height of 160
});

// The other states of the same section: unequal numbers of fronts and backs keep "Add to game" disabled until
// the lists are made to match again by deleting an image, and a single back image is shared by every card.
test('Deck editor: mismatched and shared card backs in the new deck wizard', async t => {
  const asset = fileName=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><title>${fileName}</title></svg>`).toString('base64')}`;

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=imagePairs]');

  const stubUploadOf = ClientFunction(assets => {
    window.uploadAsset = callback => {
      for(const [ fileName, imagePath ] of assets)
        callback(imagePath, fileName);
    };
  });
  const uploadButton = Selector('#deckEditorNewDeckPanel [icon=upload]');
  const addButton = Selector('#deckEditorNewDeckPanel .goButton [icon=add]');
  const status = Selector('.imagePairStatus');
  const backs = Selector('.imagePairList').nth(1).find('.imagePairEntry');

  await stubUploadOf([ 'front1.png', 'front2.png', 'front3.png' ].map(fileName=>[ fileName, asset(fileName) ]));
  await t.click(uploadButton.nth(0));
  await stubUploadOf([ 'back1.png', 'back2.png' ].map(fileName=>[ fileName, asset(fileName) ]));
  await t.click(uploadButton.nth(1));

  await t
    .expect(status.innerText).contains('3 fronts but 2 backs')
    .expect(status.hasClass('imagePairMismatch')).ok()
    .expect(addButton.hasAttribute('disabled')).ok();

  // Deleting one of the two backs leaves a single back image, which is shared by all three cards.
  await t
    .click(backs.nth(1).find('[icon=delete]'))
    .expect(backs.count).eql(1)
    .expect(status.innerText).contains('all sharing the single back image')
    .expect(addButton.hasAttribute('disabled')).notOk();

  await t
    .click(addButton)
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(3); // the wizard's deck is now open

  await t.expect(await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    return Object.values(deck.get('cardTypes')).map(c=>c.backImage);
  })()).eql(Array(3).fill(asset('back1.png')));
});

// The public library's deck browser is opened from the "Add New Deck" dialog, which hides itself while the
// browser is up. The browser is moved into #editor for that (see DeckEditor.initializeDOM), where it needs a
// box and a stacking order of its own - without them the deck editor paints over it and not a single deck can
// be seen or clicked.
test('Deck editor: the public library deck browser opens above the deck editor', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupExisting .deckEditorNewDeckGroupHeader') // open the "Use an existing deck" section
    .click('#deckEditorNewDeckOverlay input[value=library]')
    .click('#deckEditorNewDeckPanel button[icon=style]') // "Browse the public library"
    // the deck catalog is built on the server the first time it is asked for, which takes a moment
    .expect(Selector('.libraryDeckEntry').exists).ok({ timeout: 120000 });

  // a deck is only pickable when a click at its own position actually reaches it
  const firstEntryIsOnTop = ClientFunction(() => {
    const entry = document.querySelector('.libraryDeckEntry');
    const rect = entry.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2);
    return !!(hit && hit.closest('.libraryDeckEntry'));
  });
  await t.expect(firstEntryIsOnTop()).ok();

  // and closing it without picking one comes back to the dialog it was opened from, still on that section
  await t
    .click('#libraryDecksClose')
    .expect(Selector('#deckEditorNewDeckOverlay').visible).ok()
    .expect(Selector('#libraryDecksOverlay').visible).notOk()
    .expect(Selector('#deckEditorNewDeckGroupExisting').hasClass('deckEditorNewDeckGroupOpen')).ok();
});

// The same browser is opened from plain edit mode's add widget overlay, where it used to be scaled with the
// board: on anything but a full size board that made the filter field, the sort control and every deck name
// render at a fraction of their size. It gets the editor's box in both places now.
test('Edit mode: the public library deck browser is not scaled with the board', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#browseLibraryDecks')
    // the deck catalog is built on the server the first time it is asked for, which takes a moment
    .expect(Selector('.libraryDeckEntry').exists).ok({ timeout: 120000 });

  const overlay = await ClientFunction(() => {
    const o = document.querySelector('#libraryDecksOverlay');
    const box = o.getBoundingClientRect();
    const entry = document.querySelector('.libraryDeckEntry').getBoundingClientRect();
    const hit = document.elementFromPoint(entry.x + entry.width/2, entry.y + entry.height/2);
    return {
      transform: getComputedStyle(o).transform,
      width: Math.round(box.width),
      windowWidth: window.innerWidth,
      clickable: !!(hit && hit.closest('.libraryDeckEntry'))
    };
  })();

  await t.expect(overlay.transform).eql('none');
  // the box is the window minus the edit sidebar, not the board scaled into it
  await t.expect(overlay.width).gte(overlay.windowWidth - 140);
  await t.expect(overlay.clickable).ok();
});

// Sorting the deck browser by stars or by play time can only do something on a server that has counted any:
// both are per-server statistics, and a fresh server (a test server, a private installation - or this test)
// has none at all, so every game ties at zero and the list stays in the order by name. Without a word about
// that the sort control looks broken, which is exactly how it was reported.
test('Edit mode: the deck browser says when a sort has nothing to sort by', async t => {
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#browseLibraryDecks')
    // the deck catalog is built on the server the first time it is asked for, which takes a moment
    .expect(Selector('.libraryDeckEntry').exists).ok({ timeout: 120000 });

  const sort = Selector('#libraryDecksSort');
  const hint = Selector('#libraryDecksSortHint');
  const pick = async value => t.click(sort).click(sort.find('option').withAttribute('value', value));

  // sorting by name is the order the list is in anyway, so there is nothing to say
  await t.expect(hint.innerText).eql('');
  await pick('stars');
  await t.expect(hint.innerText).contains('No game on this server has been starred yet');
  await pick('popularity');
  await t.expect(hint.innerText).contains('No game on this server has been played yet');
  await pick('name');
  await t.expect(hint.innerText).eql('');
});

// The tiled counterpart of the front/back pairs above: one picture holding a grid of fronts and a second one
// holding the backs in the same grid, so every card gets the back sitting in its own cell.
test('Deck editor: a sheet of fronts with a matching sheet of backs in the new deck wizard', async t => {
  const asset = (fileName, width, height)=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><title>${fileName}</title></svg>`).toString('base64')}`;
  const fronts = asset('fronts.png', 1500, 400); // 5 x 2 cards of 300 x 200 each
  const backs  = asset('backs.png', 750, 200);   // the same grid at half the resolution

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=imageSheet]');

  // as in the tests above: the file picker can't be driven from a test, so uploadAsset hands the wizard the
  // asset path the server would have returned
  const stubUploadOf = ClientFunction((fileName, imagePath) => {
    window.uploadAsset = callback => callback(imagePath, fileName);
  });
  const setGrid = ClientFunction((columns, rows) => {
    for(const [ selector, value ] of [ [ '.cols', columns ], [ '.rows', rows ] ]) {
      const input = document.querySelector(`.cardFrontPreview ${selector} [type=number]`);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  const addButton = Selector('#deckEditorNewDeckPanel .goButton [icon=add]');
  const status = Selector('.imagePairStatus');

  await stubUploadOf('fronts.png', fronts);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  // a sheet still set to its 1 x 1 default is not cut at all, which is the other mode - so the wizard asks
  // for the grid instead of offering to make one stretched card out of the whole sheet
  await t
    .expect(status.innerText).contains('Say how many cards this sheet holds across and down')
    .expect(addButton.hasAttribute('disabled')).ok();
  await setGrid(5, 2);
  await t.expect(Selector('.cardFrontPreviewSummary').nth(0).innerText).contains('10 cards of 300 × 200 pixels, 160 × 107 on the table');

  // and a sheet every card of which is asked for zero times would add an empty deck
  const setCopies = ClientFunction(copies => {
    const input = document.querySelector('.cardFrontPreview .cards [type=number]');
    input.value = copies;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await setCopies(0);
  await t
    .expect(status.innerText).contains('nothing would be added')
    .expect(addButton.hasAttribute('disabled')).ok();
  await setCopies(1);
  await t.expect(addButton.hasAttribute('disabled')).notOk();

  // asking for a sheet of backs blocks the import until that sheet is there
  await t
    .click('input[name=deckImagesBackMode][value=sheet]')
    .expect(status.innerText).contains('1 sheet of fronts but 0 of backs')
    .expect(addButton.hasAttribute('disabled')).ok();

  await stubUploadOf('backs.png', backs);
  await t
    .click('#deckEditorNewDeckPanel #backSheetButton')
    .expect(status.innerText).contains('each with its own back from the sheet in the same position')
    .expect(addButton.hasAttribute('disabled')).notOk()
    .click(addButton)
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(10); // the wizard's deck is now open

  const deck = await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    const cardTypes = deck.get('cardTypes');
    return {
      cardDefaults: deck.get('cardDefaults'),
      backFace: deck.get('faceTemplates')[0].objects,
      lastOfFirstRow: cardTypes[Object.keys(cardTypes)[4]]
    };
  })();

  // the cards have the shape of one cell of the sheet, not the deck default
  await t.expect(deck.cardDefaults.width).eql(160);
  await t.expect(deck.cardDefaults.height).eql(107);
  // both sheets are read with the same offsets, so a card's back is the cell its front came from
  await t.expect(deck.lastOfFirstRow).eql({
    image: fronts,
    offsetX: 4,
    offsetY: 0,
    deckWidth: 5,
    deckHeight: 2,
    backImage: backs
  });
  // and the back face has exactly one object - the card's own back, cut out of the sheet of backs
  await t.expect(deck.backFace.length).eql(1);
  await t.expect(deck.backFace[0].dynamicProperties.value).eql('backImage');
  await t.expect(deck.backFace[0].css['background-position']).contains('--offsetX');
});

// A sheet of fronts and a sheet of backs belong together by position, so deleting a sheet of fronts has to
// take its sheet of backs with it. Without that, every later sheet of backs moves onto the wrong fronts and
// the wizard happily builds a deck whose cards all show the back of a sheet the user deleted.
test('Deck editor: deleting a sheet of fronts deletes the sheet of backs paired with it', async t => {
  const asset = (title, width, height)=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><title>${title}</title></svg>`).toString('base64')}`;
  const fronts1 = asset('fronts1', 400, 400); // two 2 x 2 sheets of fronts...
  const fronts2 = asset('fronts2', 400, 400);
  const backs1  = asset('backs1',  400, 400); // ...and a sheet of backs for each of them
  const backs2  = asset('backs2',  400, 400);

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=imageSheet]');

  const stubUploadOf = ClientFunction((fileName, imagePath) => {
    window.uploadAsset = callback => callback(imagePath, fileName);
  });
  const setSheet = ClientFunction((index, columns, rows) => {
    const preview = document.querySelectorAll('.cardFrontPreview:not(.cardBackSheetPreview)')[index];
    for(const [ selector, value ] of [ [ '.cols', columns ], [ '.rows', rows ] ]) {
      const input = preview.querySelector(`${selector} [type=number]`);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  const frontSheets = Selector('.cardFrontPreview:not(.cardBackSheetPreview)');
  const backSheets = Selector('.cardBackSheetPreview');
  const status = Selector('.imagePairStatus');

  await stubUploadOf('fronts1.png', fronts1);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  await setSheet(0, 2, 2);
  await stubUploadOf('fronts2.png', fronts2);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  await setSheet(1, 2, 2);

  await t.click('input[name=deckImagesBackMode][value=sheet]');
  await stubUploadOf('backs1.png', backs1);
  await t.click('#deckEditorNewDeckPanel #backSheetButton');
  await stubUploadOf('backs2.png', backs2);
  await t.click('#deckEditorNewDeckPanel #backSheetButton');

  await t
    .expect(backSheets.count).eql(2)
    .expect(backSheets.nth(0).find('.cardFrontPreviewSummary').innerText).contains('Backs for "fronts1.png"')
    .expect(backSheets.nth(1).find('.cardFrontPreviewSummary').innerText).contains('Backs for "fronts2.png"')
    .expect(status.innerText).contains('8 cards, each with its own back from the sheet in the same position');

  // deleting the first sheet of fronts leaves the second one - with its own sheet of backs, not with the one
  // that belonged to the deleted sheet
  await t
    .click(frontSheets.nth(0).find('[icon=delete]'))
    .expect(frontSheets.count).eql(1)
    .expect(backSheets.count).eql(1)
    .expect(backSheets.nth(0).find('.cardFrontPreviewSummary').innerText).contains('Backs for "fronts2.png"')
    .expect(status.innerText).contains('4 cards, each with its own back from the sheet in the same position')
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(4); // the wizard's deck is now open

  const deck = await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    const cardTypes = deck.get('cardTypes');
    return {
      names: Object.keys(cardTypes),
      images: Object.values(cardTypes).map(c=>c.image),
      backImages: Object.values(cardTypes).map(c=>c.backImage)
    };
  })();

  // the deck is made of the sheet that is left, and every card shows the back sitting in its own cell of the
  // sheet of backs that came with it - not of the one the deleted sheet of fronts owned
  await t.expect(deck.names).eql([ 'fronts2.png 1,1', 'fronts2.png 1,2', 'fronts2.png 2,1', 'fronts2.png 2,2' ]);
  await t.expect(deck.images).eql(Array(4).fill(fronts2));
  await t.expect(deck.backImages).eql(Array(4).fill(backs2));
});

// A card is sized after the picture it shows, and one import can hold pictures of different shapes: the first
// upload sets the deck's card defaults and every card type from a differently shaped upload carries its own
// size, so a portrait sheet uploaded after a landscape one is not squashed into the landscape shape.
test('Deck editor: sheets of different card shapes each keep their own card size', async t => {
  const asset = (fileName, width, height)=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><title>${fileName}</title></svg>`).toString('base64')}`;
  const landscape = asset('landscape.png', 1500, 400); // 5 x 2 cards of 300 x 200 each
  const portrait  = asset('portrait.png',   400, 1200); // 2 x 4 cards of 200 x 300 each

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=imageSheet]');

  const stubUploadOf = ClientFunction((fileName, imagePath) => {
    window.uploadAsset = callback => callback(imagePath, fileName);
  });
  const setSheet = ClientFunction((index, columns, rows, copies) => {
    const preview = document.querySelectorAll('.cardFrontPreview')[index];
    for(const [ selector, value ] of [ [ '.cols', columns ], [ '.rows', rows ], [ '.cards', copies ] ]) {
      const input = preview.querySelector(`${selector} [type=number]`);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });

  await stubUploadOf('landscape.png', landscape);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  await setSheet(0, 5, 2, 2);
  await stubUploadOf('portrait.png', portrait);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  await setSheet(1, 2, 4, 1);

  // each sheet says what its own cards will look like, and the status line counts the copies of both
  await t
    .expect(Selector('.cardFrontPreviewSummary').nth(0).innerText).contains('10 cards of 300 × 200 pixels, 160 × 107 on the table, 2 copies each — 20 cards in total')
    .expect(Selector('.cardFrontPreviewSummary').nth(1).innerText).contains('8 cards of 200 × 300 pixels, 107 × 160 on the table')
    .expect(Selector('.imagePairStatus').innerText).contains('28 cards')
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(18); // the wizard's deck is now open

  const deck = await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    const cardTypes = deck.get('cardTypes');
    const sizeOfCardFrom = sheet => {
      let card = null;
      widgets.forEach(w => { if(w.get('type') == 'card' && !card && w.get('cardType').indexOf(sheet) == 0) card = w; });
      return [ card.get('width'), card.get('height') ];
    };
    return {
      cardDefaults: deck.get('cardDefaults'),
      fromLandscape: cardTypes['landscape.png 1,1'],
      fromPortrait: cardTypes['portrait.png 1,1'],
      landscapeCard: sizeOfCardFrom('landscape.png'),
      portraitCard: sizeOfCardFrom('portrait.png')
    };
  })();

  // the first sheet sizes the deck, so its own card types say nothing about their size
  await t.expect(deck.cardDefaults.width).eql(160);
  await t.expect(deck.cardDefaults.height).eql(107);
  await t.expect(deck.fromLandscape.width).eql(undefined);
  await t.expect(deck.fromLandscape.height).eql(undefined);
  // the second one is a different shape and carries it - all the way to the card on the table
  await t.expect(deck.fromPortrait.width).eql(107);
  await t.expect(deck.fromPortrait.height).eql(160);
  await t.expect(deck.landscapeCard).eql([ 160, 107 ]);
  await t.expect(deck.portraitCard).eql([ 107, 160 ]);
});

// Card type names start from the file name of the upload they come from, and one import can hold two files
// of the same name (the same file twice, or two files of that name from different folders) - the second
// upload must not overwrite the card types of the first one.
test('Deck editor: two uploads with the same file name keep their own cards', async t => {
  const asset = (title, width, height)=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><title>${title}</title></svg>`).toString('base64')}`;
  const first  = asset('first',  400, 400); // both are 2 x 2 sheets of 200 x 200 cards...
  const second = asset('second', 400, 400); // ...uploaded under the same file name

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=imageSheet]');

  const stubUploadOf = ClientFunction((fileName, imagePath) => {
    window.uploadAsset = callback => callback(imagePath, fileName);
  });
  const setGrid = ClientFunction((index, columns, rows) => {
    const preview = document.querySelectorAll('.cardFrontPreview')[index];
    for(const [ selector, value ] of [ [ '.cols', columns ], [ '.rows', rows ] ]) {
      const input = preview.querySelector(`${selector} [type=number]`);
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });

  await stubUploadOf('sheet.png', first);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  await setGrid(0, 2, 2);
  await stubUploadOf('sheet.png', second);
  await t.click('#deckEditorNewDeckPanel #frontsButton');
  await setGrid(1, 2, 2);

  await t
    .expect(Selector('.imagePairStatus').innerText).contains('8 cards')
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    // the status line promised eight cards, so eight of them have to be there
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(8);

  const deck = await ClientFunction(() => {
    let deck = null;
    widgets.forEach(w => { if(w.get('type') == 'deck') deck = w; });
    const cardTypes = deck.get('cardTypes');
    return { names: Object.keys(cardTypes), images: Object.values(cardTypes).map(c => c.image) };
  })();

  // the second upload is named apart instead of writing over the card types of the first one
  await t.expect(deck.names.length).eql(8);
  await t.expect(deck.names).contains('sheet.png 1,1');
  await t.expect(deck.names).contains('sheet.png (2) 1,1');
  await t.expect(deck.images.filter(image => image == first).length).eql(4);
  await t.expect(deck.images.filter(image => image == second).length).eql(4);
});

// A deck opens in the card-defaults view, which shows an explanation instead of a card - but the tree's object
// previews are clones of the rendered card, so they came out empty there and only filled in once a face was
// selected. They are cloned from an off-screen card now, and a card cut out of a sheet shows its own cell
// rather than the whole sheet (the object's tiling CSS instead of a plain "contain" refit).
test('Deck editor: the tree previews show the card art before a face is selected', async t => {
  const sheet = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="107"><title>sheet</title></svg>').toString('base64')}`;
  const tiling = {
    'background-size': 'calc(var(--width) * var(--deckWidth) * 1px) calc(var(--height) * var(--deckHeight) * 1px)',
    'background-position': 'calc(var(--width) * var(--offsetX) * -1px) calc(var(--height) * var(--offsetY) * -1px)'
  };

  await setRoomState({
    deck: {
      id: 'deck', type: 'deck',
      cardDefaults: { width: 160, height: 107, css: {
        '--offsetX': '${PROPERTY offsetX}', '--offsetY': '${PROPERTY offsetY}',
        '--deckWidth': '${PROPERTY deckWidth}', '--deckHeight': '${PROPERTY deckHeight}',
        '--width': '${PROPERTY width}', '--height': '${PROPERTY height}'
      } },
      cardTypes: {
        'sheet.png 1,1': { image: sheet, offsetX: 0, offsetY: 0, deckWidth: 2, deckHeight: 1 },
        'sheet.png 2,1': { image: sheet, offsetX: 1, offsetY: 0, deckWidth: 2, deckHeight: 1 }
      },
      faceTemplates: [
        { objects: [ { type: 'image', color: 'transparent', value: '/i/cards-default/2B.svg', dynamicProperties: { height: 'height', width: 'width' } } ] },
        { objects: [ { type: 'image', color: 'transparent', dynamicProperties: { value: 'image', height: 'height', width: 'width' }, css: tiling } ] }
      ]
    },
    card: { id: 'card', type: 'card', deck: 'deck', cardType: 'sheet.png 2,1', x: 100, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setName(t);

  const treePreview = ClientFunction(() => {
    const box = document.querySelector('#deckEditorTree .deckEditorObjectRow .deckEditorObjectPreview');
    const node = box && box.querySelector('.cardFaceObject');
    const style = node && getComputedStyle(node);
    return {
      cardRendered: !!document.querySelector('#deckEditorMain .cardFace'),
      hasImage: !!style && style.backgroundImage.indexOf('data:image/svg') != -1,
      backgroundSize: style ? style.backgroundSize : '',
      backgroundPosition: style ? style.backgroundPosition : ''
    };
  });

  await t.click('#editButton').click('#editorToolbar [icon=style]');

  // No card on screen, but the front face's object still shows the picture, cut to the cell of the card type
  // the deck opens on: the sheet is drawn at twice the card's width, with its first cell in view.
  await t.expect(treePreview()).eql({
    cardRendered: false,
    hasImage: true,
    backgroundSize: '320px 107px',
    backgroundPosition: '0px 0px'
  });

  // and selecting the face - which does render the card - shows exactly the same thing
  await t.click(Selector('#deckEditorTree .deckEditorTreeFace').nth(1));
  await t.expect(treePreview()).eql({
    cardRendered: true,
    hasImage: true,
    backgroundSize: '320px 107px',
    backgroundPosition: '0px 0px'
  });

  // the second card type is the other half of the same sheet, so its preview is shifted by one card
  await t.click(Selector('#deckEditorStrip .deckEditorStripCard').nth(1));
  await t.expect(treePreview()).eql({
    cardRendered: true,
    hasImage: true,
    backgroundSize: '320px 107px',
    backgroundPosition: '-160px 0px'
  });
});

// The "one image per card" section fills the copy counts straight from its number inputs, so they arrive as
// strings - a handful of single-copy fronts must not be mistaken for a large deck by the shared confirmation.
test('Deck editor: a few uploaded card fronts are added without a large-deck confirmation', async t => {
  const asset = fileName=>`data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><title>${fileName}</title></svg>`).toString('base64')}`;
  const fronts = [ 'card1.png', 'card2.png', 'card3.png', 'card4.png' ];

  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]') // opens the (empty) deck editor
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=images]');

  // The file picker can't be driven from a test - hand the wizard the asset paths the server would return.
  await ClientFunction(assets => {
    window.uploadAsset = callback => {
      for(const [ fileName, imagePath ] of assets)
        callback(imagePath, fileName);
    };
  })(fronts.map(fileName=>[ fileName, asset(fileName) ]));

  // Declining a confirmation would abort the whole deck, so this asserts twice: no dialog, and the cards exist.
  await t
    .setNativeDialogHandler(() => false)
    .click('#deckEditorNewDeckPanel #frontsButton')
    .click('#deckEditorNewDeckPanel .goButton [icon=add]')
    .expect(Selector('#deckEditorStrip .deckEditorStripCard').count).eql(4); // the wizard's deck is now open

  await t.expect(await t.getNativeDialogHistory()).eql([]);
  await t.expect(await ClientFunction(() => {
    let cards = 0;
    widgets.forEach(w => { if(w.get('type') == 'card') ++cards; });
    return cards;
  })()).eql(4);
});

// A rank list is empty while it is being retyped: the design gallery has no card to show then and must say so
// instead of rendering a card without a card type (which throws and leaves the Add button as it was).
test('Deck editor: the custom deck wizard survives an empty rank list', async t => {
  await t.resizeWindow(1280, 900);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);

  // typed into the shared ranks field, which "Same ranks for each suit" copies to every suit
  const setSharedRanks = ClientFunction(ranks => {
    const input = document.querySelector('.deckGeneratorSuitRanks');
    input.value = ranks;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const designs = Selector('.deckDesignButton');
  const hint = Selector('.deckGeneratorDesignHint');
  const addToGame = Selector('#deckEditorNewDeckPanel button.green');

  await t
    .click('#editButton')
    .click('#editorToolbar [icon=style]')
    .click('#deckEditorAddDeck')
    .click('#deckEditorNewDeckGroupCustom .deckEditorNewDeckGroupHeader') // open the "Create a custom deck" section
    .click('#deckEditorNewDeckOverlay input[value=custom]')
    .expect(designs.count).gt(0)
    .expect(hint.textContent).eql('52 cards from 4 suits. Pick how they look:')
    .click(designs.nth(0))
    .expect(addToGame.hasAttribute('disabled')).notOk();

  await setSharedRanks('');
  await t
    .expect(hint.textContent).eql('Add at least one rank above to see the card designs.')
    .expect(designs.count).eql(0)
    .expect(addToGame.hasAttribute('disabled')).ok();

  // and it comes back once there is a rank again - with the design that was picked before still picked, so the
  // deck can be added without noticing that the gallery was rebuilt in between
  await setSharedRanks('A');
  await t
    .expect(hint.textContent).eql('4 cards from 4 suits. Pick how they look:')
    .expect(designs.count).gt(0)
    .expect(designs.nth(0).hasClass('selected')).ok()
    .expect(addToGame.hasAttribute('disabled')).notOk();

  // a range that would build a card type per rank on every keystroke is cut off, and the hint says so
  await setSharedRanks('2-100000');
  await t
    .expect(hint.textContent).eql('800 cards from 4 suits. Only the first 200 ranks of a suit are used. Pick how they look:')
    .pressKey('esc');
});

// Several face objects can be selected at once (Ctrl/Shift+click on the card or in the tree). A property row
// then writes to all of them - showing "(mixed)" while they disagree - and the Object tab's align/distribute
// buttons line them up. The properties themselves are grouped into the collapsible blocks the Edit Widget
// sidebar uses, which is what the group/summary expectations below check.
test('Deck editor: multi-selected face objects share property edits and alignment', async t => {
  await t.resizeWindow(1280, 900);
  await setRoomState({
    multiDeck: {
      id: 'multiDeck', type: 'deck', x: 20, y: 20,
      cardTypes: { plain: {} },
      faceTemplates: [ { objects: [
        { type: 'text', x: 4,   y: 10,  width: 40, height: 20, fontSize: 14, value: 'one',    color: '#000000' },
        { type: 'text', x: 30,  y: 60,  width: 60, height: 20, fontSize: 14, value: 'two',    color: '#000000' },
        { type: 'text', x: 12,  y: 120, width: 50, height: 20, fontSize: 14, value: 'three',  color: '#333333' },
        { type: 'text', x: 200, y: 200, width: 50, height: 20, fontSize: 14, value: 'hidden', color: '#333333', display: false }
      ] } ]
    },
    multiCard: { id: 'multiCard', type: 'card', deck: 'multiDeck', cardType: 'plain', x: 300, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const objectRow = Selector('#deckEditorTree .deckEditorObjectRow');
  const groupTitles = ClientFunction(() => {
    const titles = [];
    const groups = document.querySelectorAll('#deckEditorSidebar .deckEditorGroupTitle');
    for(let i = 0; i < groups.length; ++i)
      titles.push(groups[i].textContent);
    return titles;
  });
  const faceObjects = ClientFunction(() => JSON.stringify(widgets.get('multiDeck').get('faceTemplates')[0].objects));
  // What kind of field a property row got, and whether it says the objects disagree - a "(mixed)" row has to
  // keep the type of the property (a checkbox stays a checkbox) instead of falling back to a text field.
  const fieldOf = ClientFunction(label => {
    const rows = document.querySelectorAll('#deckEditorSidebar .deckEditorObjectProperties .genericInput');
    for(let i = 0; i < rows.length; ++i) {
      if(rows[i].querySelector('label').textContent == label) {
        const input = rows[i].querySelector('input, textarea');
        return `${input.type || input.tagName.toLowerCase()}:${input.indeterminate || input.placeholder == '(mixed)' ? 'mixed' : 'common'}`;
      }
    }
    return null;
  });
  // A shift+click on the text field of a row that is already being typed in - focused first, so the click sees
  // the field the way it does mid-edit. Returns whether the field kept the focus.
  const shiftClickFocusedField = ClientFunction(row => {
    const input = document.querySelectorAll('#deckEditorTree .deckEditorObjectRow')[row].querySelector('.deckEditorPreviewText');
    input.focus();
    input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, shiftKey: true }));
    input.dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }));
    return document.activeElement == input;
  });
  const setSharedField = ClientFunction((label, value) => {
    const rows = document.querySelectorAll('#deckEditorSidebar .deckEditorObjectProperties .genericInput');
    for(let i = 0; i < rows.length; ++i) {
      if(rows[i].querySelector('label').textContent == label) {
        const input = rows[i].querySelector('input');
        const placeholder = input.placeholder;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return placeholder;
      }
    }
    return null;
  });

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    .click('#w_multiDeck') // selects the deck, showing the abbreviated Basic/Other properties panel
    .click('#propertiesOpenDeckEditor') // opens the full deck editor on it
    .click(objectRow.nth(0));
  // one object: the properties are sorted into the same blocks the Edit Widget sidebar uses
  await t
    .expect(groupTitles()).eql([ 'Content', 'Position', 'Size', 'Colors', 'Appearance' ])
    .expect(Selector('#deckEditorAlignLeft').hasAttribute('disabled')).ok(); // needs a second object

  await t
    .click(objectRow.nth(1), { modifiers: { ctrl: true } })
    .click(objectRow.nth(2), { modifiers: { ctrl: true } })
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(3)
    .expect(Selector('#deckEditorMain .deckEditorSelectedObject').count).eql(3)
    .expect(Selector('#deckEditorSidebar header h2').innerText).eql('3 face objects selected (1, 2, 3)')
    .expect(Selector('#deckEditorAlignLeft').hasAttribute('disabled')).notOk()
    .expect(Selector('#deckEditorDistributeV').hasAttribute('disabled')).notOk();

  // the three objects disagree about their color, so the row says so - and typing gives all of them the value
  await t.expect(setSharedField('color', '#cc0000')).eql('(mixed)');
  await t.wait(700); // let the debounced faceTemplates commit fire
  await t
    .click('#deckEditorAlignLeft')
    .click('#deckEditorDistributeV')
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(3); // the selection survives
  await t.wait(700); // let the alignment's commit reach the server
  const aligned = JSON.parse(await faceObjects());
  await t
    .expect(aligned[0].x).eql(aligned[1].x) // aligned left: one x for all three
    .expect(aligned[1].x).eql(aligned[2].x)
    // distributed vertically: equal gaps, i.e. equal steps since the three are equally tall (±1 for rounding)
    .expect(Math.abs((aligned[1].y - aligned[0].y) - (aligned[2].y - aligned[1].y)) <= 1).ok()
    .pressKey('ctrl+a') // Ctrl+A picks up the whole face, including the hidden object
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(4);

  // a hidden object has no box on screen, so aligning must leave it where it is instead of moving it to where
  // its zero-sized rectangle appears to be
  await t.click('#deckEditorAlignLeft');
  await t.expect(JSON.parse(await faceObjects())[3].x).eql(200);

  // ...and with nothing but that hidden object next to a single visible one there is nothing to align at all,
  // so the button has to be disabled instead of being clickable and doing nothing
  await t
    .click(objectRow.nth(0))
    .click(objectRow.nth(3), { modifiers: { ctrl: true } })
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(2)
    .expect(Selector('#deckEditorAlignLeft').hasAttribute('disabled')).ok()
    .click(objectRow.nth(1), { modifiers: { ctrl: true } }) // back to the whole face for the rows below
    .click(objectRow.nth(2), { modifiers: { ctrl: true } })
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(4);

  // display is set on the hidden object only, so its row is a "(mixed)" checkbox - not a text field, which
  // would write the string "false"/"true" into every object
  await t.expect(fieldOf('display')).eql('checkbox:mixed');
  const displayRow = Selector('#deckEditorSidebar .deckEditorObjectProperties .genericInput')
    .filter(node => node.querySelector('label').textContent == 'display');
  await t.click(displayRow.find('input'));
  await t.wait(700); // let the debounced faceTemplates commit fire
  const objects = JSON.parse(await faceObjects());
  await t
    .expect(objects.every(object => object.display === true)).ok() // booleans, not strings
    .expect(fieldOf('display')).eql('checkbox:common');

  // Shift+click makes the range the whole selection: an object picked up with ctrl before, but outside the
  // range, is dropped. Ctrl+shift+click is the additive version that keeps it.
  await t
    .click(objectRow.nth(0))
    .click(objectRow.nth(3), { modifiers: { ctrl: true } })
    .click(objectRow.nth(1), { modifiers: { shift: true } }) // range 2-4, so object 1 goes away
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(3)
    .expect(objectRow.nth(0).hasClass('selected')).notOk()
    .click(objectRow.nth(0), { modifiers: { ctrl: true, shift: true } })
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(4);

  // Inside the text field that is currently being typed in, shift+click is the field's own "extend the caret
  // selection" gesture: it must leave the object selection (and the focus) alone instead of rebuilding the tree.
  await t
    .click(objectRow.nth(1))
    .click(objectRow.nth(2), { modifiers: { ctrl: true } })
    .click(objectRow.nth(3), { modifiers: { ctrl: true } })
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(3)
    .expect(shiftClickFocusedField(3)).ok() // the field keeps the focus...
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(3); // ...and the selection stands

  // dragging one of the rows to a new position reorders the objects and carries the whole selection along
  // instead of dropping it
  await t
    .dragToElement(objectRow.nth(3), objectRow.nth(0))
    .expect(Selector('#deckEditorTree .deckEditorObjectRow.selected').count).eql(3)
    .pressKey('esc');
  await compareState(t, '101012d22e8e8d136d73d75bc4d4a5f7');
});

test('Line widget in edit mode', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t
    .click('#editButton')
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-line')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok()
    // "Add stop" opens the menu of the three ways to add one; the first is a new
    // widget inheriting from an existing stop, which the Add button then creates
    .click('#editorModules .lineAddStop')
    .click(Selector('#editorModules .lineAddStopMenuEntry').nth(0))
    .click('#editorModules .lineAddStopConfirm')
    .click(Selector('#editorModules .lineShapePreset').withAttribute('aria-label', 'Shallow curve'));
  const lineID = await ClientFunction(() => document.querySelector('.widget.line').id.slice(2))();

  // the drop limit constrains exactly those drops, so it is rendered with the
  // matches - and stays out of the way while the line accepts nothing
  const dropLimitInput = Selector('#editorModules .propertyInput').withText('Drop limit');
  await t.expect(dropLimitInput.visible).notOk();

  // "Target widgets" writes the line's dropTarget: each match is a widget type
  // plus any number of property/value conditions, several matches are an array
  await t
    .click('#editorModules .dropTargetAddMatch')
    .click('#editorModules .dropTargetType')
    .click(Selector('#editorModules .dropTargetType option').withAttribute('value', 'type:card'));
  const dropTarget = await ClientFunction(id => JSON.stringify(widgets.get(id).get('dropTarget')))(lineID);
  await t.expect(dropTarget).eql('{"type":"card"}');

  // a second match, narrowed down with a condition, and true stays a boolean
  await t
    .click('#editorModules .dropTargetAddMatch')
    .click(Selector('#editorModules .dropTargetAddCondition').nth(1))
    .typeText(Selector('#editorModules .dropTargetProperty').nth(0), 'movable')
    .typeText(Selector('#editorModules .dropTargetValue').nth(0), 'true')
    .pressKey('tab');
  const dropTargets = await ClientFunction(id => JSON.stringify(widgets.get(id).get('dropTarget')))(lineID);
  await t.expect(dropTargets).eql('[{"type":"card"},{"movable":true}]');

  // an empty field is "no limit", which the widget stores as -1
  const readDropLimit = ClientFunction(id => widgets.get(id).get('dropLimit'));
  await t
    .expect(dropLimitInput.visible).ok()
    .typeText(dropLimitInput.find('input[type=number]'), '3', { replace: true });
  const dropLimit = await readDropLimit(lineID);
  await t
    .expect(dropLimit).eql(3)
    .selectText(dropLimitInput.find('input[type=number]'))
    .pressKey('delete');
  const clearedDropLimit = await readDropLimit(lineID);
  await t.expect(clearedDropLimit).eql(-1);

  await t.click(Selector('#editorModules .dropTargetRemoveMatch').nth(1));

  await t
    .click('#editorToolbar > div > [icon=add]')
    .click('#add-line')
    .typeText('#editorModules .lineConnectStartID', lineID)
    .pressKey('tab');
  const connectedLine = await ClientFunction(() => {
    const connection = widgets.get(document.querySelector('.widget.line.selectedInEdit').id.slice(2)).get('connectStart');
    return connection && connection.line;
  })();
  await t.expect(connectedLine).eql(lineID);

  // dragging a handle moves it by browser-dependent pixels, so verify it in the
  // DOM and delete the dragged line again to keep the compared state stable
  // an end point handle is a ring with a hole in the middle (so the stop below
  // it stays clickable), so the drag grabs its left edge instead of its centre
  const endHandle = Selector('.widget.line.selectedInEdit .lineHandle').nth(1);
  const transformBefore = await endHandle.getStyleProperty('transform');
  const handleRect = await endHandle.boundingClientRect;
  await t
    .drag(endHandle, 90, 60, { offsetX: 1, offsetY: Math.round(handleRect.height/2) })
    .expect(endHandle.getStyleProperty('transform')).notEql(transformBefore)
    .click('#editorToolbar > div > [icon=delete_forever]');
  // the added stop's id is derived from the existing stops instead of being
  // random, so the compared state no longer depends on the seeded rand() stream
  await compareState(t, '36ca86d9cfcb0719b790feb13c387f65');
});

// A stop does not have to be a child of the line, and one that is not gets
// placed through global coordinates - which read the CSS transforms out of the
// DOM. Moving the city the route is connected to moves the line's box in the
// same batch, so without a flush the stops are laid out in the frame the line
// had before the move and end up off the path by exactly that move.
test('Line stops that are not children of the line', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    cityA: { id: 'cityA', type: 'basic', x: 100, y: 300, width: 40, height: 40 },
    cityB: { id: 'cityB', type: 'basic', x: 600, y: 300, width: 40, height: 40 },
    // the cars start out exactly where the line puts them: on the straight path
    // from city to city, at 33% and 67% of its length
    car1:  { id: 'car1',  type: 'basic', x: 255, y: 308, width: 60, height: 24, movable: false },
    car2:  { id: 'car2',  type: 'basic', x: 425, y: 308, width: 60, height: 24, movable: false },
    // a third car in a frame of its own: it is placed through the holder's
    // transform instead of the room's, at 50% of the path
    holder: { id: 'holder', type: 'basic', x: 200, y: 100, width: 400, height: 400, movable: false },
    car3:  { id: 'car3',  type: 'basic', parent: 'holder', x: 140, y: 208, width: 60, height: 24, movable: false },
    route: {
      id: 'route', type: 'line', autoSpaceStops: false,
      lineStart: { x: 120, y: 320 }, lineEnd: { x: 620, y: 320 },
      connectStart: { line: 'cityA', position: 0.5 },
      connectEnd: { line: 'cityB', position: 0.5 },
      stops: [ { widget: 'car1', position: 0.33 }, { widget: 'car3', position: 0.5 }, { widget: 'car2', position: 0.67 } ]
    },
    // a second line between the same two cities, without stops of its own: it is
    // only here to flush the delta in the middle of a batch, the way every
    // connected line does
    route2: {
      id: 'route2', type: 'line',
      lineStart: { x: 120, y: 340 }, lineEnd: { x: 620, y: 340 },
      connectStart: { line: 'cityA', position: 0.5 },
      connectEnd: { line: 'cityB', position: 0.5 }
    }
  });
  await ClientFunction(prepareClient)();
  await setName(t);
  // entering edit mode is what puts the engine on window for the checks below
  await t.click('#editButton');

  // every mouse event of a drag is one batch, so move the city as one: the delta
  // - and with it the line's new box - only reaches the DOM once it ends
  const moveCity = ClientFunction((dx, dy) => {
    const city = widgets.get('cityA');
    batchStart();
    return city.set('x', city.get('x')+dx)
      .then(_=>city.set('y', city.get('y')+dy))
      .then(_=>batchEnd());
  });

  // how far the stops sit from where the line's own layout puts them - the whole
  // point of a stop is that it rides on the path, so this has to stay 0
  const stopsOffPath = ClientFunction(() => {
    const line = widgets.get('route');
    return Math.max(...line.stopList().map(entry => {
      const stop = widgets.get(entry.widget);
      const p = line.stopCoordInParentFrame(stop, line.pointAtPosition(entry.position));
      return Math.max(
        Math.abs(Math.round(p.x - stop.get('width')/2) - stop.get('x')),
        Math.abs(Math.round(p.y - stop.get('height')/2) - stop.get('y'))
      );
    }));
  });

  // a routine can move the frame a stop lives in and re-lay out the line in the
  // same batch - then it is the holder's transform that is one event behind.
  // rotateStops is the cheapest property to re-lay out the stops with: it does
  // not touch the line's own geometry, so only the holder's frame goes stale.
  const moveHolderAndLayOutStops = ClientFunction((dx, dy, rotate) => {
    const holder = widgets.get('holder');
    batchStart();
    return holder.set('x', holder.get('x')+dx)
      .then(_=>holder.set('y', holder.get('y')+dy))
      .then(_=>widgets.get('route').set('rotateStops', rotate))
      .then(_=>batchEnd());
  });

  // the same, except the frame ends the batch where it started - with another
  // line flushing while it is displaced. Nothing about this line or the holder
  // has changed by the time the stops are laid out, but the DOM now holds the
  // displaced transform, so only asking the DOM catches it.
  const displaceHolderAndLayOutStops = ClientFunction((dx, dy, rotate) => {
    const holder = widgets.get('holder');
    batchStart();
    return holder.set('x', holder.get('x')+dx)
      .then(_=>holder.set('y', holder.get('y')+dy))
      .then(_=>widgets.get('route2').applyConnections())
      .then(_=>holder.set('x', holder.get('x')-dx))
      .then(_=>holder.set('y', holder.get('y')-dy))
      .then(_=>widgets.get('route').set('rotateStops', rotate))
      .then(_=>batchEnd());
  });

  // a stop can be the frame another stop is placed in, and then the transform
  // car3 is converted through is one the same pass has just written
  const holderBecomesAStop = ClientFunction(() => widgets.get('route').addStop('holder', 0.15));

  await t.expect(stopsOffPath()).eql(0);
  await moveCity(120, -90);
  await t.expect(stopsOffPath()).eql(0);
  await moveCity(-120, 90);
  await t.expect(stopsOffPath()).eql(0);
  await moveHolderAndLayOutStops(70, -40, false);
  await t.expect(stopsOffPath()).eql(0);
  await moveHolderAndLayOutStops(-70, 40, true);
  await t.expect(stopsOffPath()).eql(0);
  await displaceHolderAndLayOutStops(60, -30, false);
  await t.expect(stopsOffPath()).eql(0);
  await displaceHolderAndLayOutStops(-60, 30, true);
  await t.expect(stopsOffPath()).eql(0);
  await holderBecomesAStop();
  await t.expect(stopsOffPath()).eql(0);
  await moveCity(90, -60);
  await t.expect(stopsOffPath()).eql(0);
});

test('Enabling the Debug module while a routine waits for INPUT does not abort the routine', async t => {
  await setRoomState({
    button: {
      id: 'button',
      type: 'button',
      clickRoutine: [
        { func: 'LABEL', label: 'label', value: 'start' },
        { func: 'INPUT', header: 'Continue?', fields: [ { type: 'string', variable: 'answer', value: 'yes' } ] },
        { func: 'LABEL', label: 'label', value: 'done' }
      ]
    },
    label: { id: 'label', type: 'label', y: 100, text: '' }
  });
  await ClientFunction(prepareClient)();
  await setName(t);
  await ClientFunction(() => {
    window.debugToggleErrors = [];
    window.addEventListener('error', event => window.debugToggleErrors.push(String(event.error || event.message)));
    window.addEventListener('unhandledrejection', event => window.debugToggleErrors.push(String(event.reason)));
  })();

  // enter edit mode with the Debug module closed, then start the routine and let it suspend on INPUT
  await t
    .click('#editButton')
    .expect(Selector('#editorSidebar [icon=pest_control]').visible).ok(); // edit mode finished loading
  await ClientFunction(() => {
    widgets.get('button').evaluateRoutine('clickRoutine', {}, {});
  })();
  await t.expect(Selector('#buttonInputOverlay').visible).ok();

  // opening Debug now switches routine logging on in the middle of the suspended routine (#2672)
  await t
    .click('#editorSidebar [icon=pest_control]')
    .click('#buttonInputGo');

  await t.expect(await ClientFunction(() => widgets.get('label').get('text'))()).eql('done');
  await t.expect(await ClientFunction(() => window.debugToggleErrors)()).eql([]);
  // the running routine can not be logged retroactively - the log explains the gap instead
  await t.expect(Selector('#jeLog .jeLogNote').innerText).contains('could not be recorded');
  await compareState(t, 'ae64bb637f9aff6df4fe20773602a8e0');
});

// A "var" operation is the one kind of operation whose log entry is cut out of the string the
// operation came from, so logging it is the only place in the routine engine that reads that
// string again after the operation ran. This file is one of the two the production environment
// workflow drives against a minified client, which is where that reference is at risk: a minified
// name that shadows the operation string crashes the client instead of logging the wrong text.
// The assertions after the summaries pin down the rest of what the panel renders - the empty state,
// the failed marker, the problem text, the built-in variables and the Clear button.
test('the Debug module logs each operation of a routine with its result', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    button: {
      id: 'button',
      type: 'button',
      // randInt with a range of one, so the result is a fixed number. The three operations after it
      // are arithmetic that the operation regex does not match, so they go through the other branch,
      // which reads the operation string again next to the eval that evaluates the expression - once
      // without and once with a variable in the expression, which is what decides whether the
      // summary also shows the expression with the variables filled in, and once with an expression
      // the eval throws on. SELECT and SET fill the collections and the delta of an operation, and
      // the last one writes to a variable the engine puts into every routine by itself.
      clickRoutine: [
        'var roll = randInt 5 5',
        'var calc = (1 + 2) * 3',
        'var withVars = (${roll} + 2) * 3',
        'var broken = ${roll} / (1 - 1) *',
        { func: 'SELECT', property: 'id', value: 'button' },
        { func: 'SET', property: 'text', value: 'rolled' },
        'var thisID = 42'
      ]
    }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { Debug: 'editorModuleTopLeft' } });
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.pest_control').exists).ok();

  const emptyNote = Selector('.jeLogEmptyNote');
  const operation = Selector('#jeLog > .jeLog > .jeLogNested > .jeLogOperation');
  // the header of a logged operation is its own expander, the details are in its nested block
  const headerOf = op => op.child('div').nth(0);
  const detailsOf = (op, name) => op.child('div').nth(1).child('.jeLogDetails').withText(name);

  // a panel with nothing in it says how to fill it instead of showing an empty box
  await t.expect(emptyNote.visible).ok();

  await ClientFunction(() => {
    // awaited so the assertions below see the finished log, but not returned: the result of a
    // routine holds widget objects as soon as one fills the result collection
    return widgets.get('button').evaluateRoutine('clickRoutine', {}, {}).then(()=>{});
  })();

  await t
    .expect(emptyNote.visible).notOk()
    // the routine a log belongs to is named as "<widget> › <property>", and its expander turns red
    // because one of its operations failed
    .expect(Selector('#jeLog > .jeLog').child('div').nth(0).innerText).contains('button › clickRoutine')
    .expect(Selector('#jeLog > .jeLog').child('div.jeRedExpander').exists).ok();

  // the summary of a var operation is the operation with its leading "var " cut off, and the
  // result is the value the variable ended up with
  await t
    .expect(Selector('#jeLog .jeLogSummary').nth(0).innerText).eql('roll = randInt 5 5')
    .expect(Selector('#jeLog .jeLogResult').nth(0).innerText).eql('5')
    .expect(Selector('#jeLog .jeLogSummary').nth(1).innerText).eql('calc = (1 + 2) * 3')
    .expect(Selector('#jeLog .jeLogResult').nth(1).innerText).eql('9')
    .expect(Selector('#jeLog .jeLogSummary').nth(2).innerText).eql('withVars = (${roll} + 2) * 3 => (5 + 2) * 3')
    .expect(Selector('#jeLog .jeLogResult').nth(2).innerText).eql('21');

  // an operation that threw says so next to its result, so "null" does not read as the answer
  await t
    .expect(operation.nth(3).find('.jeLogFailed').innerText).eql('failed')
    .expect(operation.nth(3).find('.jeLogResult').innerText).eql('null')
    .expect(operation.nth(0).find('.jeLogFailed').exists).notOk();

  // its problem is one readable sentence rather than a JSON array of escaped strings - the wording
  // of the SyntaxError itself differs between browsers, so only the sentence around it is checked
  await t
    .click(headerOf(operation.nth(3)))
    .click(detailsOf(operation.nth(3), 'Problems').child('div').nth(0))
    .expect(operation.nth(3).find('.jeLogProblems').innerText)
      .match(/^The expression "5 \/ \(1 - 1\) \*" threw an exception: SyntaxError: .+\.$/);

  // the variables the engine puts into every routine are behind their own expander, so the pane
  // opens on the variables the routine itself works with
  const rollState = detailsOf(operation.nth(0), 'Variables, collections and delta afterwards');
  const builtInVariables = rollState.child('div').nth(1).child('.jeLogDetails').withText('Built-in variables');
  await t
    .click(headerOf(operation.nth(0)))
    .click(rollState.child('div').nth(0))
    .expect(rollState.child('div').nth(1).child('.jeLogVariables').innerText).eql('Variables afterwards\n  "roll": 5')
    .click(builtInVariables.child('div').nth(0))
    .expect(builtInVariables.find('.jeLogVariables').innerText).contains('playerName');

  // a block with nothing in it is left out instead of printing its heading over an empty pane: a
  // var operation touches no widget, so it has no delta, while the SET that follows it has one
  await t
    .expect(rollState.find('h3').withExactText('Variables afterwards').exists).ok()
    .expect(rollState.find('h3').withExactText('Delta afterwards').exists).notOk()
    .expect(detailsOf(operation.nth(5), 'Variables, collections and delta afterwards')
      .find('h3').withExactText('Delta afterwards').exists).ok();
  // a variable of an engine name that the routine assigned itself is one of the routine's own, so
  // it is in the block that opens rather than behind the Built-in variables expander
  const overriddenState = detailsOf(operation.nth(6), 'Variables, collections and delta afterwards');
  await t
    .click(headerOf(operation.nth(6)))
    .click(overriddenState.child('div').nth(0))
    .expect(overriddenState.child('div').nth(1).child('.jeLogVariables').innerText).contains('"thisID": 42');

  const emptyHeadings = await ClientFunction(() => {
    let count = 0;
    document.querySelectorAll('#jeLog h3').forEach(h=>{ if(h.textContent.trim() == '') ++count; });
    return count;
  })();
  await t.expect(emptyHeadings).eql(0);

  // the filter marks the operations whose summary contains what was typed and dims the rest
  await t
    .typeText('#jeLogFilter', 'withVars')
    .expect(headerOf(operation.nth(2)).hasClass('jeLogFilterMatch')).ok()
    .expect(headerOf(operation.nth(1)).hasClass('jeLogFilterNoMatch')).ok()
    .selectText('#jeLogFilter')
    .pressKey('delete')
    .expect(headerOf(operation.nth(2)).hasClass('jeLogFilterMatch')).notOk()
    .expect(headerOf(operation.nth(1)).hasClass('jeLogFilterNoMatch')).notOk();

  // the Clear button is disabled as long as the log clears itself, and says which of the two it is
  await t
    .expect(Selector('#clearLogButton').hasAttribute('disabled')).ok()
    .expect(Selector('#clearLogButton').getAttribute('title')).contains('cleared automatically')
    .click('#autoClearLog')
    .expect(Selector('#clearLogButton').hasAttribute('disabled')).notOk()
    .expect(Selector('#clearLogButton').getAttribute('title')).contains('Empty the log now')
    // emptying the log brings the note back - it is a sibling of the log, shown while that is empty
    .click('#clearLogButton')
    .expect(emptyNote.visible).ok();

  await setEditorState(null);
});

// Routine logging follows edit mode, not just the panel: it is switched off while the game is
// played so playing costs nothing, which leaves a Debug module that stays open across a round of
// playing logging nothing at all once edit mode comes back.
test('the Debug module logs again after edit mode was left and entered once more', async t => {
  await setRoomState({
    button: { id: 'button', type: 'button', clickRoutine: [ 'var roll = randInt 5 5' ] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { Debug: 'editorModuleTopLeft' } });
  await setName(t);

  const runClickRoutine = ClientFunction(() => {
    return widgets.get('button').evaluateRoutine('clickRoutine', {}, {}).then(()=>{});
  });
  const loggedOperations = Selector('#jeLog .jeLogSummary');

  await t
    .expect(Selector('#w_button').exists).ok('the room renders its widgets', { timeout: 30000 })
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.pest_control').exists).ok();

  await runClickRoutine();
  await t.expect(loggedOperations.count).eql(1);

  await t
    .click('#editorToolbar [icon=close]')
    .expect(Selector('body').hasClass('edit')).notOk();

  // nothing is logged while the game is played, however long the panel has been open
  await runClickRoutine();
  await t.expect(loggedOperations.count).eql(1);

  await t
    .click('#editButton')
    .expect(Selector('body').hasClass('edit')).ok()
    .expect(Selector('#editorModuleTopLeft.pest_control').exists).ok()
    // what is left on screen is older than the last thing the user did, so it says so
    .expect(Selector('#jeLog .jeLogNote').innerText).contains('Logging resumed');

  // another round of playing says nothing new about the same stale entries
  await t
    .click('#editorToolbar [icon=close]')
    .expect(Selector('body').hasClass('edit')).notOk()
    .click('#editButton')
    .expect(Selector('body').hasClass('edit')).ok()
    .expect(Selector('#jeLog .jeLogNote').withText('Logging resumed').count).eql(1);

  await runClickRoutine();

  await t
    .expect(Selector('.jeLogEmptyNote').visible).notOk()
    .expect(loggedOperations.nth(0).innerText).eql('roll = randInt 5 5');

  await setEditorState(null);
});

test('the Debug module does not keep unmarked entries when the JSON module clears the log', async t => {
  await setRoomState({
    button: { id: 'button', type: 'button', clickRoutine: [ 'var roll = randInt 5 5' ] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { Debug: 'editorModuleTopLeft', JSON: 'editorModuleBottomLeft' } });
  await setName(t);

  const runClickRoutine = ClientFunction(() => {
    return widgets.get('button').evaluateRoutine('clickRoutine', {}, {}).then(()=>{});
  });
  const loggedOperations = Selector('#jeLog .jeLogSummary');

  await t
    .expect(Selector('#w_button').exists).ok('the room renders its widgets', { timeout: 30000 })
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.pest_control').exists).ok()
    .expect(Selector('#editorModuleBottomLeft.data_object').exists).ok();

  await runClickRoutine();
  await t.expect(loggedOperations.count).eql(1);

  await t
    .click('#editorToolbar [icon=close]')
    .expect(Selector('body').hasClass('edit')).notOk();

  await runClickRoutine();

  // the JSON editor empties the log when edit mode toggles it, so nothing older is left behind to
  // be mistaken for the interaction that just happened
  await t
    .click('#editButton')
    .expect(Selector('body').hasClass('edit')).ok()
    .expect(loggedOperations.count).eql(0)
    .expect(Selector('.jeLogEmptyNote').visible).ok();

  await runClickRoutine();

  await t
    .expect(loggedOperations.count).eql(1)
    .expect(loggedOperations.nth(0).innerText).eql('roll = randInt 5 5');

  await setEditorState(null);
});

// drags a selection rectangle around the given widgets - the events go to the
// window, where the editor listens for them, so they need no element to start
// from. A rectangle around a single widget is treated like a click on it, which
// is why the callers put the widget being edited in the band as well.
const rubberBandOver = ClientFunction(selector => {
  const from = { x: Infinity, y: Infinity };
  const to = { x: -Infinity, y: -Infinity };
  document.querySelectorAll(selector).forEach(element=>{
    const rect = element.getBoundingClientRect();
    from.x = Math.min(from.x, rect.left - 20);
    from.y = Math.min(from.y, rect.top - 20);
    to.x = Math.max(to.x, rect.right + 20);
    to.y = Math.max(to.y, rect.bottom + 20);
  });
  const at = (type, point)=>document.body.dispatchEvent(new MouseEvent(type, { bubbles: true, button: 0, clientX: point.x, clientY: point.y }));
  at('mousedown', from);
  at('mousemove', to);
  at('mouseup', to);
});

test('A routine parameter popup goes away with the widget it belongs to', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    button: { id: 'button', type: 'button', x: 100, y: 100, clickRoutine: [ { func: 'MOVE', from: 'holder1', to: 'holder2' } ] },
    holder1: { id: 'holder1', type: 'holder', x: 300, y: 100 },
    holder2: { id: 'holder2', type: 'holder', x: 500, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const popup = Selector('.inline-popup');
  const fromChip = Selector('.routine-editor-operation [data-parameter=from]');
  const routineHeader = Selector('.events-editor-event-header').withText('clickRoutine');
  const openFromPopup = async _=>{
    await t.click('#w_button');
    if(await routineHeader.getAttribute('aria-expanded') == 'false')
      await t.click(routineHeader);
    await t.click(fromChip).expect(popup.exists).ok();
  };

  await t.click('#editButton').expect(propertiesModule.exists).ok();
  await openFromPopup();

  // The popup hangs off a chip of the routine of the widget being edited, so a
  // click that moves the editor on to another widget takes it along - without
  // this it stays on screen over an editor for a widget it has nothing to do
  // with. Its own "Pick in the room" is what makes a click in the room fill the
  // parameter instead, which is why nothing else ever closed it.
  await t
    .click('#w_holder2')
    .expect(popup.exists).notOk()
    .expect(Selector('#w_holder2').hasClass('selectedInEdit')).ok();

  // A rubber band is the other way to pick in the room, and the only one that
  // goes through the selection: it selects what it caught, and the picker puts
  // the widget it belongs to back afterwards - which is not the editor moving on
  // either. The property builder picks a single widget, so its picker is already
  // gone by the time that restore arrives.
  await openFromPopup();
  const propertySection = popup.find('.accordion-section').withAttribute('data-kind', 'property');
  await t
    .click(propertySection.find('h3'))
    .click(propertySection.find('.propertyExpandButton'))
    .click(propertySection.find('button[icon=colorize]'));
  await rubberBandOver('#w_button, #w_holder1');
  await t
    .expect(popup.exists).ok()
    .expect(propertySection.find('.popup-property-widget').value).eql('holder1')
    .expect(Selector('#w_button').hasClass('selectedInEdit')).ok();

  // with the picker armed the same click belongs to the popup, which stays open
  await t.click(popup.find('.popup-close'));
  await openFromPopup();
  await t
    .click(popup.find('button').withText('Pick in the room'))
    .click('#w_holder2')
    .expect(popup.exists).ok()
    .expect(popup.find('.widgetPickerEntry.selected').withText('holder2').exists).ok()
    .expect(Selector('#w_button').hasClass('selectedInEdit')).ok();

  // The route that reads as a pick least of all: the JSON editor, which selects
  // widgets in its own tree. Opening it also replaces the module the popup hangs
  // off, which takes the popup along by itself - either way nothing of the
  // editor for the other widget is left over the new one.
  const picking = Selector('body').hasClass('editorWidgetPicking');
  await t.click(popup.find('.popup-close'));
  await openFromPopup();
  await t
    .click(popup.find('button').withText('Pick in the room'))
    .expect(picking).ok()
    .click('#editorSidebar [icon=data_object]')
    .expect(popup.exists).notOk()
    .expect(picking).notOk()
    .click('.editorModule.data_object .selectionBar button[icon=account_tree]')
    .click(Selector('#jeTree .jeTreeWidget').find('.key').withExactText('holder2'))
    .expect(Selector('#w_holder2').hasClass('selectedInEdit')).ok();
  await setEditorState(null);
});

// An armed picker only explains the selection changes it makes itself - a click
// or a band in the room. Every other way to select another widget is the editor
// moving on, waiting picker or not: without that, arming the picker would leave
// the popup floating over whatever the editor moved on to, with the picker still
// armed for a widget that is not on screen any more. The sidebar has such a
// route of its own, so it does not even take another module: a widget attached
// to a line offers a way back to the line it rides on.
test('An armed picker does not keep a popup open when the sidebar moves the editor on', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    route: {
      id: 'route', type: 'line', lineStart: { x: 100, y: 300 }, lineEnd: { x: 600, y: 300 },
      stops: [ { widget: 'stop1', position: 0.5 } ]
    },
    stop1: {
      id: 'stop1', type: 'basic', parent: 'route', x: 340, y: 290, width: 40, height: 20,
      clickRoutine: [ { func: 'MOVE', from: 'holder1', to: 'holder2' } ]
    },
    holder1: { id: 'holder1', type: 'holder', x: 300, y: 100 },
    holder2: { id: 'holder2', type: 'holder', x: 500, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const popup = Selector('.inline-popup');
  const picking = Selector('body').hasClass('editorWidgetPicking');
  const routineHeader = Selector('.events-editor-event-header').withText('clickRoutine');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_stop1');
  if(await routineHeader.getAttribute('aria-expanded') == 'false')
    await t.click(routineHeader);
  await t
    .click(Selector('.routine-editor-operation [data-parameter=from]'))
    .expect(popup.exists).ok()
    .click(popup.find('button').withText('Pick in the room'))
    .expect(picking).ok();

  // "Edit line route" in the widget header selects the line - a selection change
  // that never touches the room, with the widget the picker belongs to still
  // there. It is the editor moving on all the same.
  await t
    .click(Selector('.widgetHeaderLineButton'))
    .expect(Selector('#w_route').hasClass('selectedInEdit')).ok()
    .expect(popup.exists).notOk()
    .expect(picking).notOk();

  // Leaving edit mode is the most complete way of moving on, and it goes past
  // the module being closed: the editor is only hidden, so a popup left open
  // lives on inside it and an armed picker keeps the crosshair over the whole
  // page while playing. An armed picker also makes the popup ignore the click on
  // the edit button itself, so nothing else takes it along.
  await t.click('#w_stop1');
  if(await routineHeader.getAttribute('aria-expanded') == 'false')
    await t.click(routineHeader);
  await t
    .click(Selector('.routine-editor-operation [data-parameter=from]'))
    .expect(popup.exists).ok()
    .click(popup.find('button').withText('Pick in the room'))
    .expect(picking).ok()
    .click('#editorToolbar button[icon=close]')
    .expect(Selector('body').hasClass('edit')).notOk()
    .expect(popup.exists).notOk()
    .expect(picking).notOk();
  await setEditorState(null);
});

test('An editor popup does not outlive the widget it belongs to without a click either', async t => {
  await t.resizeWindow(1280, 800);
  const roomState = {
    button: { id: 'button', type: 'button', x: 100, y: 100, clickRoutine: [ { func: 'CANVAS', mode: 'change', color: '#1f5ca6' } ] },
    holder: { id: 'holder', type: 'holder', x: 500, y: 100 }
  };
  await setRoomState(roomState);
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const popup = Selector('.inline-popup');
  const colorChip = Selector('.routine-editor-operation [data-parameter=color]');
  const routineHeader = Selector('.events-editor-event-header').withText('clickRoutine');
  const routineColor = ClientFunction(_=>widgets.get('button').get('clickRoutine')[0].color);
  const picking = Selector('body').hasClass('editorWidgetPicking');
  const notes = Selector('#editorNotes');
  const openColorPopup = async _=>{
    await t.click('#w_button');
    if(await routineHeader.getAttribute('aria-expanded') == 'false')
      await t.click(routineHeader);
    await t.click(colorChip).expect(popup.exists).ok();
  };
  const armRoomPicker = async _=>{
    const propertySection = popup.find('.accordion-section').withAttribute('data-kind', 'property');
    await t
      .click(propertySection.find('h3'))
      .click(propertySection.find('.propertyExpandButton'))
      .click(propertySection.find('button[icon=colorize]'))
      .expect(picking).ok();
  };

  await t.click('#editButton').expect(propertiesModule.exists).ok();
  await openColorPopup();

  // The color, icon and sound pickers only write their parameter when the popup
  // goes away, so closing it applies what was picked - to the widget the popup
  // belongs to, exactly as a click outside the popup would. That widget is off
  // screen by then, so the editor says what it wrote where: without that, having
  // kept the pick and having thrown it away look exactly the same.
  await t
    .click(popup.find('.propertyColorChip[data-value="#3cb44b"]'))
    .click('#w_holder')
    .expect(popup.exists).notOk()
    .expect(routineColor()).eql('#3cb44b')
    .expect(notes.innerText).contains('CANVAS color set to #3cb44b on button');

  // The routes without any click: the widget being edited is removed, which is
  // what a delete, an undo and a dissolving pile all arrive as. An armed room
  // picker keeps the popup through the selection changes it causes itself, but
  // not through this one - the widget it would write to is gone.
  await openColorPopup();
  await armRoomPicker();
  await ClientFunction(_=>removeWidgetLocal('button'))();
  await t
    .expect(popup.exists).notOk()
    .expect(ClientFunction(_=>widgets.has('button'))()).notOk()
    .expect(picking).notOk()
    // the crosshair over the room is all there is to see of an armed picker, so
    // it ending on its own is said out loud as well
    .expect(notes.innerText).contains('picking in the room ended: button is gone');

  // The other route without a click: a new state from the server, which replaces
  // every widget in the room. It usually brings the same ids back (an undo, the
  // same game loaded again), so the widget the popup belongs to can only be told
  // apart from its replacement by identity - going by the id alone would leave
  // the popup floating over an editor that has nothing selected at all.
  await setRoomState(roomState);
  await t.expect(ClientFunction(_=>widgets.has('button'))()).ok();
  await openColorPopup();
  await armRoomPicker();
  await setRoomState(roomState);
  await t
    .expect(popup.exists).notOk()
    .expect(ClientFunction(_=>widgets.has('button'))()).ok()
    .expect(picking).notOk();
  await setEditorState(null);
});

test('A property info tip goes away with the widget it explains', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    button: { id: 'button', type: 'button', x: 100, y: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const infoTip = Selector('#editor > .inline-popup');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_button')
    .click(Selector('#editorModules .collapsibleHeader').withText('CSS').find('.info-button'))
    .expect(infoTip.exists).ok();

  // An info tip hangs off a sidebar control just like the popups do. Its own
  // outside-click handler covers every route with a click in it, but not the
  // selection changing on its own - here the widget it explains is removed.
  await ClientFunction(_=>removeWidgetLocal('button'))();
  await t.expect(infoTip.exists).notOk();
  await setEditorState(null);
});

test('A routine offers the values and widgets that what started it hands over', async t => {
  await t.resizeWindow(1280, 800);
  const operation = { func: 'SET', collection: 'someWidgets', property: 'x', value: 0 };
  await setRoomState({
    holder: { id: 'holder', type: 'holder', x: 100, y: 100,
      // two CALLs of the same routine in one routine, one of them handing over an
      // argument the other does not - which of them hands a name over is what the
      // routine needs to know about it, so they count as two operations
      enterRoutine: [ { ...operation },
        { func: 'CALL', widget: 'label', routine: 'dealCardsRoutine', arguments: { amount: 5, faceUp: true } },
        { func: 'CALL', widget: 'label', routine: 'dealCardsRoutine', arguments: { amount: 3 } },
        // CALL runs a clickRoutine as readily as a custom routine, and hands it
        // the same arguments and caller - which that routine only has when a CALL
        // is what ran it, not when a player clicked the widget
        { func: 'CALL', widget: 'button', routine: 'clickRoutine', arguments: { from: 'the menu' } } ],
      clickRoutine: [
        { func: 'CALL', widget: 'label', routine: 'shuffleRoutine', arguments: { times: 2, reverse: true } },
        { func: 'CALL', widget: 'label', routine: 'shuffleRoutine', arguments: { times: 1 } } ]
    },
    // the cards of a deck run the routines in its cardDefaults, so a CALL in one
    // of them runs the routine as much as one written on a widget does
    deck: { id: 'deck', type: 'deck', x: 500, y: 100, cardDefaults: {
      // an argument may be named anything the game likes, "constructor" included
      clickRoutine: [ { func: 'CALL', widget: 'label', routine: 'dealCardsRoutine', arguments: { amount: 2, constructor: 'x' } } ]
    } },
    label: { id: 'label', type: 'label', x: 300, y: 100,
      // the GET stores value, which the routine is handed as well - from the
      // second operation on it is the GET result, not what changed
      textChangeRoutine: [ { func: 'GET', variable: 'value', property: 'foo' }, { ...operation } ],
      globalUpdateRoutine: [ { ...operation } ],
      // its second operation is two nested FOREACHes, so an operation inside them
      // has four groups of names to pick from - more than a short window can show
      dealCardsRoutine: [ { ...operation }, { func: 'FOREACH', in: [ 1, 2 ], loopRoutine: [
        { func: 'FOREACH', collection: 'someWidgets', loopRoutine: [ { ...operation } ] }
      ] } ],
      shuffleRoutine: [ { ...operation } ],
      // the loop hands its block what the round is for, over what the GET before
      // it stored - but a GET inside the block wins over the loop again
      enterRoutine: [ { func: 'GET', variable: 'value', property: 'foo' }, { func: 'FOREACH', in: [ 1, 2 ], loopRoutine: [
        { ...operation },
        { func: 'GET', variable: 'value', property: 'foo' },
        { ...operation }
      ] } ],
      clickRoutine: [ { func: 'FOREACH', collection: 'someWidgets', loopRoutine: [ { ...operation } ] } ],
      doubleClickRoutine: [ { func: 'FOREACH', collection: 'someWidgets', loopRoutine: [
        { func: 'FOREACH', in: [ 1, 2 ], loopRoutine: [ { ...operation } ] }
      ] } ],
      // a VAR inside the block writes over what the round is for, so the loop's
      // own names are among the ones it proposes
      leaveRoutine: [ { func: 'FOREACH', in: [ 1, 2 ], loopRoutine: [ { func: 'VAR', variables: { foo: 1, bar: 2 } } ] } ]
    },
    // the same routine name on another widget is another routine: the CALLs that
    // run this one hand their arguments to this one only
    label2: { id: 'label2', type: 'label', x: 700, y: 100,
      dealCardsRoutine: [ { ...operation } ],
      // a CALL without a widget of its own runs the routine on the widget it is
      // written on, so the first of these reaches label2 and the second label
      gameStartRoutine: [ { func: 'CALL', routine: 'dealCardsRoutine', arguments: { theme: 'dark' } },
        { func: 'CALL', widget: 'label', routine: 'dealCardsRoutine', arguments: { amount: 1 } } ]
    },
    button: { id: 'button', type: 'button', x: 900, y: 100, clickRoutine: [ { ...operation } ] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const popup = Selector('.inline-popup');
  // what the open popup offers, as "group: name" - which group an entry is in is
  // the whole point here: a name that comes with the routine is not one an
  // earlier operation stored
  const popupEntries = ClientFunction(kind => {
    const entries = [];
    let group = null;
    for(const child of document.querySelectorAll(`.inline-popup .accordion-section[data-kind=${kind}] .popup-value-group, .inline-popup .accordion-section[data-kind=${kind}] .popup-entry button`)) {
      if(child.classList.contains('popup-value-group'))
        group = child.textContent;
      else
        entries.push(`${group}: ${child.textContent}`);
    }
    return entries;
  });
  // one card open at a time, so the chip below can only be the one meant
  const openRoutine = async (widget, name)=>{
    await t.click(`#w_${widget}`);
    for(const header of [ 'enterRoutine', 'leaveRoutine', 'textChangeRoutine', 'globalUpdateRoutine', 'gameStartRoutine', 'dealCardsRoutine', 'shuffleRoutine', 'clickRoutine', 'doubleClickRoutine' ]) {
      const dom = Selector('.events-editor-event-header').withText(header);
      if(await dom.exists && await dom.getAttribute('aria-expanded') == (header == name ? 'false' : 'true'))
        await t.click(dom);
    }
  };
  const openChip = async parameter=>await t.click(Selector(`.routine-editor-operation [data-parameter=${parameter}]`)).expect(popup.exists).ok();
  // the heading of a section carries an info button which swallows a click that
  // lands on it, so the heading is clicked at its left edge where its title is -
  // and clicking an open section leaves it open, so trying again costs nothing
  const openSection = async kind=>{
    const section = Selector(`.inline-popup .accordion-section[data-kind=${kind}]`);
    for(let attempt = 0; attempt < 3 && !await section.hasClass('open'); attempt++)
      await t.click(section.find('h3'), { offsetX: 8, offsetY: 8 });
    await t.expect(section.hasClass('open')).ok();
  };
  // what the entry the pointer is on holds, on the line at the foot of its section
  const hoverEntry = async (kind, label)=>{
    await openSection(kind);
    await t.hover(Selector(`.inline-popup .accordion-section[data-kind=${kind}] .popup-entry button`).withExactText(label));
    return Selector(`.inline-popup .accordion-section[data-kind=${kind}] .popup-entry-description`).innerText;
  };
  // a name the routine only sometimes has is dimmed rather than only explained
  const entryIsPartial = async (kind, label)=>{
    await openSection(kind);
    return Selector(`.inline-popup .accordion-section[data-kind=${kind}] .popup-entry button`).withExactText(label).hasClass('popup-entry-partial');
  };

  await t.click('#editButton').expect(propertiesModule.exists).ok();

  await openRoutine('holder', 'enterRoutine');
  await openChip('value');
  await t.expect(popupEntries('variable')).contains('In every enterRoutine: oldParentID');
  await t.click(popup.find('.popup-close'));
  await openChip('collection');
  await t.expect(popupEntries('collection')).contains('In every enterRoutine: child');
  await t.click(popup.find('.popup-close'));

  // a routine named after a property hears about that property only, so its
  // value/oldValue are worded with it and there is no property variable
  await openRoutine('label', 'textChangeRoutine');
  await openChip('property');
  await t
    .expect(popupEntries('variable')).contains('In every textChangeRoutine: value')
    .expect(popupEntries('variable')).contains('In every textChangeRoutine: oldValue')
    .expect(popupEntries('variable')).notContains('In every textChangeRoutine: property');
  await t.click(popup.find('.popup-close'));

  // what the routine is handed is there before the first operation, so the GET
  // above wins over it from the second operation on - the other way round than
  // for a FOREACH, which starts its round after everything outside the block
  await t.click(Selector('.routine-editor-operation').nth(1).find('[data-parameter=value]')).expect(popup.exists).ok();
  await t
    .expect(popupEntries('variable')).contains('From earlier operations: value')
    .expect(popupEntries('variable')).notContains('In every textChangeRoutine: value')
    .expect(popupEntries('variable')).contains('In every textChangeRoutine: oldValue');
  // and says so, instead of being the one entry in the list without an
  // explanation of what it holds
  await t.expect(await hoverEntry('variable', 'value'))
    .eql('stored by an earlier operation - it replaced the value the textChangeRoutine hands over');
  await t.click(popup.find('.popup-close'));

  await openRoutine('label', 'globalUpdateRoutine');
  await openChip('collection');
  await t
    .expect(popupEntries('variable')).contains('In every globalUpdateRoutine: property')
    .expect(popupEntries('collection')).contains('In every globalUpdateRoutine: widget');
  await t.click(popup.find('.popup-close'));

  // a custom routine only ever runs through CALL, which hands it its caller and
  // the arguments the CALLs that run it list - an argument only one of them
  // hands over says which one that is. One of the three CALLs is in the
  // cardDefaults of a deck, i.e. in a routine its cards run, and one of them
  // hands over an argument named like something every object has
  await openRoutine('label', 'dealCardsRoutine');
  await openChip('collection');
  await t
    .expect(popupEntries('collection')).contains('In every dealCardsRoutine: caller')
    .expect(popupEntries('variable')).contains('From the operations that run it: amount')
    .expect(popupEntries('variable')).contains('From the operations that run it: faceUp')
    .expect(popupEntries('variable')).contains('From the operations that run it: constructor')
    // the argument of the same-named routine on the other widget is not one of
    // this routine's, and the CALL handing it over is not one of its callers
    .expect(popupEntries('variable')).notContains('From the operations that run it: theme');
  await t.expect(await hoverEntry('variable', 'faceUp'))
    .eql('handed over by the CALL in enterRoutine of holder - not by the other 3 operations that run this routine');
  await t.expect(await hoverEntry('variable', 'constructor'))
    .eql('handed over by the CALL in clickRoutine of the cards of deck - not by the other 3 operations that run this routine');
  // more callers than a line can name are named as far as it goes and counted
  // from there on
  await t.expect(await hoverEntry('variable', 'amount'))
    .eql('handed over by the CALLs in enterRoutine of holder, clickRoutine of the cards of deck and 1 more');
  await t
    .expect(await entryIsPartial('variable', 'faceUp')).ok()
    .expect(await entryIsPartial('variable', 'amount')).notOk();
  await t.click(popup.find('.popup-close'));

  // the same routine name on another widget hears about its own CALLs only - and
  // a CALL with no widget of its own runs the routine on the widget it is on
  await openRoutine('label2', 'dealCardsRoutine');
  await openChip('collection');
  await t
    .expect(popupEntries('variable')).contains('From the operation that runs it: theme')
    .expect(popupEntries('variable')).notContains('From the operation that runs it: amount')
    .expect(popupEntries('variable')).notContains('From the operation that runs it: faceUp');
  await t.expect(await hoverEntry('variable', 'theme'))
    .eql('handed over by the CALL in gameStartRoutine of label2');
  await t.click(popup.find('.popup-close'));

  // a routine a player triggers can be run by CALL as well, and then it has the
  // arguments and the caller that CALL hands over - only then, which is what the
  // group says and why the names are dimmed
  await openRoutine('button', 'clickRoutine');
  await openChip('collection');
  await t
    .expect(popupEntries('variable')).contains('Only when a CALL runs it: from')
    .expect(popupEntries('collection')).contains('Only when a CALL runs it: caller')
    .expect(await entryIsPartial('variable', 'from')).ok();
  await t.expect(await hoverEntry('collection', 'caller'))
    .eql('the widget whose routine used CALL to run this one');
  await t.click(popup.find('.popup-close'));

  // two CALLs in one routine are two operations that run it: an argument only
  // one of them hands over is one the routine does not always have
  await openRoutine('label', 'shuffleRoutine');
  await openChip('collection');
  await t
    .expect(popupEntries('variable')).contains('From the operations that run it: times')
    .expect(popupEntries('variable')).contains('From the operations that run it: reverse');
  await t.expect(await hoverEntry('variable', 'reverse'))
    .eql('handed over by the CALL in clickRoutine of holder - not by the other operation that runs this routine');
  await t.expect(await hoverEntry('variable', 'times'))
    .eql('handed over by the CALLs in clickRoutine of holder');
  await t.click(popup.find('.popup-close'));

  // the block of a FOREACH gets what the round it runs is for on top of that
  await openRoutine('label', 'clickRoutine');
  await t.click(Selector('.routine-editor .routine-editor .routine-editor-operation [data-parameter=collection]')).expect(popup.exists).ok();
  await t
    .expect(popupEntries('variable')).contains('In this loopRoutine: widgetID')
    .expect(popupEntries('collection')).contains('In this loopRoutine: DEFAULT')
    // the CALL of a clickRoutine in the room runs the one on the button, so this
    // clickRoutine hears nothing of its argument
    .expect(popupEntries('variable')).notContains('Only when a CALL runs it: from');
  await t.click(popup.find('.popup-close'));

  // a round of the loop starts after everything outside the block, so what it is
  // for wins over the GET before the FOREACH...
  await openRoutine('label', 'enterRoutine');
  const inLoop = Selector('.routine-editor .routine-editor .routine-editor-operation');
  await t.click(inLoop.nth(0).find('[data-parameter=value]')).expect(popup.exists).ok();
  await t
    .expect(popupEntries('variable')).contains('In this loopRoutine: value')
    .expect(popupEntries('variable')).notContains('From earlier operations: value');
  await t.click(popup.find('.popup-close'));
  // ...while an operation inside the block runs after the round started, so from
  // there on the name is what that operation stored, not what the round is for
  await t.click(inLoop.nth(2).find('[data-parameter=value]')).expect(popup.exists).ok();
  await t
    .expect(popupEntries('variable')).contains('From earlier operations: value')
    .expect(popupEntries('variable')).notContains('In this loopRoutine: value')
    .expect(popupEntries('variable')).contains('In this loopRoutine: key');
  await t.expect(await hoverEntry('variable', 'value'))
    .eql('stored by an earlier operation - it replaced the value this loopRoutine hands over');
  await t.click(popup.find('.popup-close'));

  // a FOREACH inside a FOREACH: which loop hands a value over is in the name of
  // the group, the inner one wins where both use the same name, and the loop the
  // block is in is listed before the one around it
  await openRoutine('label', 'doubleClickRoutine');
  await t.click(Selector('.routine-editor .routine-editor .routine-editor .routine-editor-operation [data-parameter=collection]')).expect(popup.exists).ok();
  await t
    .expect(popupEntries('variable')).contains('In this loopRoutine: value')
    .expect(popupEntries('variable')).contains('In the loopRoutine around it: widgetID')
    .expect(popupEntries('collection')).contains('In the loopRoutine around it: DEFAULT')
    .expect((await popupEntries('variable')).indexOf('In this loopRoutine: value'))
      .lt((await popupEntries('variable')).indexOf('In the loopRoutine around it: widgetID'));
  await t.click(popup.find('.popup-close'));

  // writing over what the round is for is what an operation inside the block may
  // well want to do, so the names it can be given include the loop's own - they
  // are not in "From earlier operations" inside the block, which is where the
  // list of names to write to used to come from in full
  await openRoutine('label', 'leaveRoutine');
  await t.click(Selector('.routine-editor .routine-editor .routine-editor-operation [data-parameter=variables]')).expect(popup.exists).ok();
  // spread over a NodeList does not survive into the browser here, so the list
  // is copied the way the rest of this file does it
  const suggestedNames = ClientFunction(_=>[].slice.call(document.querySelectorAll('.inline-popup .popup-key-value-add option')).map(option=>option.value));
  await t
    .expect(suggestedNames()).contains('value')
    .expect(suggestedNames()).contains('key');
  await t.click(popup.find('.popup-close'));

  // a section with several groups in it is taller than a short window, and the
  // line that says what a name holds is at its foot - so it sticks to the bottom
  // of the popup instead of being scrolled out of sight exactly while the
  // pointer is on a name near the top of the list
  await t.resizeWindow(1280, 320);
  await openRoutine('label', 'dealCardsRoutine');
  await t.click(Selector('.routine-editor .routine-editor .routine-editor .routine-editor-operation [data-parameter=collection]')).expect(popup.exists).ok();
  await openSection('variable');
  await t.hover(Selector('.inline-popup .accordion-section[data-kind=variable] .popup-entry button').withExactText('amount'));
  const descriptionInView = await ClientFunction(_=>{
    const popup = document.querySelector('.inline-popup');
    const section = popup.querySelector('.accordion-section[data-kind=variable]');
    const description = section.querySelector('.popup-entry-description');
    // the section scrolled to its top, which is where the name the pointer is on
    // puts it - the foot of the section is a screenful further down from there
    popup.scrollTop = section.offsetTop;
    const popupRect = popup.getBoundingClientRect(), descriptionRect = description.getBoundingClientRect();
    return {
      sectionTallerThanPopup: section.getBoundingClientRect().height > popupRect.height,
      descriptionInPopup: descriptionRect.top >= popupRect.top && descriptionRect.bottom <= popupRect.bottom + 1,
      describes: description.textContent.substr(0, 24)
    };
  })();
  await t.expect(descriptionInView).eql({ sectionTallerThanPopup: true, descriptionInPopup: true, describes: 'handed over by the CALLs' });
  await t.click(popup.find('.popup-close'));
  await setEditorState(null);
});

test('A long list of widget ids shrinks instead of pushing the apply button out of the popup', async t => {
  await t.resizeWindow(1280, 500);
  const roomState = {
    button: { id: 'button', type: 'button', x: 100, y: 100, clickRoutine: [ { func: 'MOVE', from: 'holder1', to: 'holder2' } ] }
  };
  // more holders than the list of ids can show, so it wants to be at its tallest
  for(let i=1; i<=30; ++i)
    roomState[`holder${i}`] = { id: `holder${i}`, type: 'holder', x: 300+i%6*60, y: 100+Math.floor(i/6)*60 };
  await setRoomState(roomState);
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const popup = Selector('.inline-popup');
  const routineHeader = Selector('.events-editor-event-header').withText('clickRoutine');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_button');
  if(await routineHeader.getAttribute('aria-expanded') == 'false')
    await t.click(routineHeader);
  await t
    .click(Selector('.routine-editor-operation [data-parameter=from]'))
    .expect(popup.exists).ok()
    .expect(popup.find('.widgetPickerList').exists).ok();

  // The button that applies the picked widgets is the last thing in the section,
  // so a list of ids that is taller than the popup has room for pushes it out of
  // sight - and a popup that scrolls says nothing about there being more below
  // it. The list scrolls anyway, so it is what gives way.
  const fit = await ClientFunction(_=>{
    const popup = document.querySelector('.inline-popup');
    const apply = popup.querySelector('button.primary'); // "Use these widgets"
    const popupRect = popup.getBoundingClientRect(), applyRect = apply.getBoundingClientRect();
    const list = popup.querySelector('.widgetPickerList');
    return {
      popupScrollsBy: popup.scrollHeight - popup.clientHeight,
      applyInPopup: applyRect.top >= popupRect.top && applyRect.bottom <= popupRect.bottom + 1,
      listScrolls: list.scrollHeight > list.clientHeight
    };
  })();
  await t.expect(fit).eql({ popupScrollsBy: 0, applyInPopup: true, listScrolls: true });
  await setEditorState(null);
});

// Two widgets that cannot be clicked and look like any other from the outside:
// one whose game switches pointer events off in its css, and one that is only
// invisible because an ancestor is - the class that hides it sits on the parent,
// so the widget itself carries no sign of why it cannot be seen.
// testcafe cannot press a function key, so the very event the bar's handler takes
// is dispatched by hand - what matters is whether it is taken at all
const pressFunctionKey = ClientFunction(key => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});

test('The stack list reaches widgets with no pointer events and names the ancestor that hides one', async t => {
  await t.resizeWindow(1280, 800);
  // the marker is the one widget of the five that can be hovered at all: the
  // testcafe cursor cannot be put on any of the others, which is the point
  await setRoomState({
    board:  { id: 'board',  type: 'basic', x: 0,   y: 0,   width: 1600, height: 1000, layer: -4 },
    hider:  { id: 'hider',  type: 'basic', x: 300, y: 200, width: 300,  height: 300, display: false },
    chip:   { id: 'chip',   type: 'basic', x: 40,  y: 40,  width: 120,  height: 120, parent: 'hider' },
    ghost:  { id: 'ghost',  type: 'basic', x: 300, y: 200, width: 300,  height: 300, z: 30, css: 'pointer-events: none' },
    marker: { id: 'marker', type: 'basic', x: 380, y: 280, width: 40,   height: 40,  z: 40 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');
  const coords = bar.find('.selectionBarCoords');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_marker')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_marker')
    .expect(stackRows.count).eql(5)
    // the coordinates the panel this list replaces used to show are back in the
    // bar, following the pointer itself rather than where it came to rest
    .expect(coords.textContent).match(/^\d+, \d+$/)
    // the widget that is invisible because its parent is says which parent
    .expect(stackRows.withText('chip').textContent).contains('inside hider, hidden')
    // a widget that takes no pointer events is in the list rather than nowhere,
    // and clicking its row is the only way to select it at all
    .expect(stackRows.withText('ghost').exists).ok()
    // the keys jump from F3 to F6: F4 and F5 belong to the browser, and edit
    // mode is where F5 has to go on reloading the page
    .expect(stackRows.nth(2).find('.selectionBarStackKey').textContent).eql('F3')
    .expect(stackRows.nth(3).find('.selectionBarStackKey').textContent).eql('F6')
    .expect(pressFunctionKey('F5')).notOk()
    .expect(pressFunctionKey('F6')).ok()
    .expect(stackRows.nth(3).hasClass('selected')).ok()
    .click(stackRows.withText('ghost'))
    .expect(Selector('#w_ghost').hasClass('selectedInEdit')).ok()
    // ... and the readout is empty while the pointer is not in the room at all
    .expect(coords.textContent).eql('');
  await setEditorState(null);
});

// The stack of widgets under the pointer used to be eleven function-key rows that
// only existed while the JSON module was open. It is part of the selection bar
// now, which Edit Widgets mounts too - so a widget that lies underneath another
// one is reachable from the panel that edits widgets.
test('The selection bar reaches a widget that is covered by another one', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400, classes: 'transparent' },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    // the list follows the pointer while it is over the room and freezes once it
    // is not, which is what makes its rows clickable at all
    .hover('#w_checker')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_checker')
    .expect(stackRows.count).eql(3)
    .expect(stackRows.nth(0).textContent).contains('checker')
    .expect(stackRows.nth(1).textContent).contains('point')
    .expect(stackRows.nth(2).textContent).contains('board')
    // the way to a row leads across the room, so the list has to stand still
    // while the pointer travels to it - one that followed every pixel would be
    // down to the board, or to nothing at all, by the time it is clicked
    .hover(bar.find('.selectionBarStackHeader'))
    .expect(stackRows.count).eql(3)
    .click(stackRows.nth(2))
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    // the breadcrumbs of the covered holder name the chain it hangs in
    .click(stackRows.nth(0))
    .expect(bar.find('.selectionBarCrumbs').textContent).contains('point')
    .click(bar.find('button[icon=layers]'));

  // The bar is built with the panel and outlives the selections it is used to
  // change: an open tree keeps the DOM it is in - and with it its scroll
  // position - instead of being thrown away and rebuilt on every pick.
  const markTree = ClientFunction(() => {
    const treeContainer = document.querySelector('#editorModuleTopLeft .selectionBarTree');
    treeContainer.dataset.kept = 'yes';
    return !!treeContainer.querySelector('#jeTree');
  });
  await t
    .click(bar.find('button[icon=account_tree]'))
    .expect(markTree()).ok()
    .click('#w_checker')
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok()
    .expect(Selector('#editorModuleTopLeft .selectionBarTree[data-kept="yes"] #jeTree').exists).ok()
    .click(bar.find('button[icon=account_tree]'));

  // Alt+click drills down through the same stack without any panel at all, and
  // Alt+Shift+click walks back up
  await t
    .click('#w_checker')
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok()
    .click('#w_checker', { modifiers: { alt: true } })
    .expect(Selector('#w_point').hasClass('selectedInEdit')).ok()
    .click('#w_checker', { modifiers: { alt: true } })
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    .click('#w_checker', { modifiers: { alt: true, shift: true } })
    .expect(Selector('#w_point').hasClass('selectedInEdit')).ok()
    // a plain click ends the drill and takes the topmost widget again
    .click('#w_checker')
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok();

  // back and forward walk the widgets that were selected, whichever way they were
  await t
    .click(bar.find('button[icon=arrow_back]'))
    .expect(Selector('#w_point').hasClass('selectedInEdit')).ok()
    .click(bar.find('button[icon=arrow_forward]'))
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok();
  await setEditorState(null);
});

// The bar's mousemove and F-key listeners are on the window and never come off,
// and a module is not closed when the editor is - leaving edit mode only hides
// the panel. So both have to go quiet by hand: otherwise the F keys go on moving
// a selection nobody can see and a hit test of the whole document runs every
// frame for someone who is only playing the game.
test('The selection bar goes quiet while the game is played', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400, classes: 'transparent' },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackCount = bar.find('.selectionBarStackCount');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_checker')
    .expect(stackCount.textContent).eql('3')
    .expect(pressFunctionKey('F3')).ok()
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()

    // closing the editor: no scan, and F keys belong to the browser again
    .click('#editorToolbar button[icon=close]')
    .hover('#w_checker')
    .expect(stackCount.textContent).eql('')
    .expect(pressFunctionKey('F3')).notOk()
    .expect(pressFunctionKey('F1')).notOk()
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).notOk()
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()

    // and both come back with the editor
    .click('#editButton')
    .hover('#w_checker')
    .expect(stackCount.textContent).eql('3')
    .expect(pressFunctionKey('F1')).ok()
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok();
  await setEditorState(null);
});

// A dropdown covers the module it hangs in, so it needs a way out that is not
// the mouse, and a way to walk it that is not the ten function keys the panel
// this replaces was built around. Escape is what closes every other popup in the
// editor - and main.js takes the same key to close the module, so an Escape that
// closed a dropdown has to stop there.
test('The keyboard walks an open dropdown and Escape closes it', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400, classes: 'transparent' },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');
  const tree = Selector('#editorModuleTopLeft .selectionBarTree #jeTree');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_checker')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_checker')
    .expect(stackRows.count).eql(3)
    // off the room, so the list is frozen and no scan is pending
    .hover(bar.find('.selectionBarStackHeader'))

    // the arrow keys step through the list and wrap at its end, the way the
    // Alt+click drill through the same stack does
    .pressKey('down')
    .expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok()
    // the row the keyboard is on is outlined in the room as well - the list
    // alone does not say which of a stack of look-alikes it means
    .expect(Selector('#w_checker').hasClass('selectionBarHover')).ok()
    .pressKey('down')
    .pressKey('down')
    .expect(stackRows.nth(2).hasClass('selectionBarKeyRow')).ok()
    .pressKey('down')
    .expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok()
    .pressKey('up')
    .expect(stackRows.nth(2).hasClass('selectionBarKeyRow')).ok()
    // the pointer settling on the same spot scans it again - and a scan that
    // finds the same stack must leave the row somebody stepped to alone
    .hover('#w_checker')
    .expect(stackRows.nth(2).hasClass('selectionBarKeyRow')).ok()
    // ... and Enter picks the row they are on
    .pressKey('enter')
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()

    // Escape closes the dropdown and nothing else, and takes the outline with it
    .pressKey('esc')
    .expect(bar.hasClass('stackVisible')).notOk()
    .expect(propertiesModule.exists).ok()
    .expect(Selector('#w_checker').hasClass('selectionBarHover')).notOk()

    // the same keys in the tree, which has branches to open and close as well.
    // It opens on the widget the editor is on - the keyboard cursor of a leaf
    // sits on its <li>, that of a branch on the expander inside it.
    .click(bar.find('button[icon=account_tree]'))
    .expect(tree.exists).ok()
    .expect(tree.find('li[data-id=board].selectionBarKeyRow').exists).ok()
    .pressKey('down')
    .expect(tree.find('li[data-id=point] > .selectionBarKeyRow').exists).ok()
    .pressKey('left')
    .expect(tree.find('li[data-id=point] > .jeTreeExpander-down').exists).notOk()
    .pressKey('right')
    .expect(tree.find('li[data-id=point] > .jeTreeExpander-down').exists).ok()
    // → steps into the branch it just opened, ← comes back out of it
    .pressKey('right')
    .expect(tree.find('li[data-id=checker].selectionBarKeyRow').exists).ok()
    .pressKey('left')
    .expect(tree.find('li[data-id=point] > .selectionBarKeyRow').exists).ok()
    .pressKey('enter')
    .expect(Selector('#w_point').hasClass('selectedInEdit')).ok()
    .pressKey('esc')
    .expect(tree.exists).notOk()
    .expect(propertiesModule.exists).ok()
    // the tree goes back to the JSON editor it is borrowed from
    .expect(Selector('#jeEditArea #jeTree').exists).ok()

    // and with no dropdown left to close, Escape closes the module again
    .pressKey('esc')
    .expect(propertiesModule.exists).notOk();
  await setEditorState(null);
});

// The list is a click away and takes the stack where the pointer came to rest,
// which the panel it replaces did not: that one stood permanently in the JSON
// editor and followed every mouse move. Holding Ctrl is that panel back.
// testcafe cannot hold a key down across other actions, so the two events the
// peek is built on are dispatched by hand - together with the modifier state a
// real browser would carry into whatever is pressed in between.
const holdPeekKey = ClientFunction(down => {
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: 'Control', ctrlKey: down, bubbles: true, cancelable: true }));
});

test('The selection bar tolerates a key event without modifier methods', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({ widget: { id: 'widget', type: 'basic', x: 200, y: 200 } });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);
  await t.click('#editButton').expect(propertiesModule.exists).ok();
  await ClientFunction(() => {
    const event = new Event('keydown');
    event.key = 'a';
    window.dispatchEvent(event);
  })();
  await t.expect(Selector('body.edit').exists).ok();
  await setEditorState(null);
});

// A real browser carries the modifier state into the mouse events as well, which
// is what opens the list when the key went down before the pointer ever reached
// the room. The move is dispatched on the element it lands on, since testcafe
// cannot hold a key down across a hover either. Given several selectors the
// pointer travels over them one frame at a time: the list takes the stack of
// every spot on the way, and no spot is held long enough to count as the pointer
// having come to rest on it - which is the trip to a row of the list, and which
// a hover cannot do either since it moves at a speed of its own.
const movePointerWithPeekKey = ClientFunction(selectors => {
  const move = selector => {
    const rect = document.querySelector(selector).getBoundingClientRect();
    const x = Math.round(rect.left + rect.width/2), y = Math.round(rect.top + rect.height/2);
    document.elementFromPoint(x, y).dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, ctrlKey: true, bubbles: true }));
  };
  const frame = _=>new Promise(resolve=>requestAnimationFrame(_=>requestAnimationFrame(resolve)));
  return [].concat(selectors).reduce((chain, selector)=>chain.then(_=>{ move(selector); return frame(); }), Promise.resolve());
});
const pressKeyWithoutPeekKey = ClientFunction(key => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});
const pressKeyWithPeekKey = ClientFunction(key => {
  const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});
// The list must not be there in the same tick the key goes down: a chord starts
// with the same key, and a dropdown the width of the panel flashing over it for
// the length of a keystroke is what the hold has to be told apart from.
const peekKeyDownOpensListAtOnce = ClientFunction(_=>{
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, bubbles: true, cancelable: true }));
  return document.querySelector('#editorModuleTopLeft .selectionBar').classList.contains('stackVisible');
});
const pressEscapeWithPeekKey = ClientFunction(_=>{
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', ctrlKey: true, bubbles: true, cancelable: true }));
});
const pressFunctionKeyWithPeekKey = ClientFunction((key, shift) => {
  const event = new KeyboardEvent('keydown', { key, ctrlKey: true, shiftKey: !!shift, bubbles: true, cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
});
// A turn of the wheel where the pointer is, dispatched on the element under it
// so it travels the same way a real one does - the room's zoom-to-cursor listens
// on #roomArea on the way back up. Returns whether the event was used up.
const turnWheel = ClientFunction((selector, deltaY, withPeekKey) => {
  const rect = document.querySelector(selector).getBoundingClientRect();
  const x = Math.round(rect.left + rect.width/2), y = Math.round(rect.top + rect.height/2);
  const event = new WheelEvent('wheel', { deltaY, ctrlKey: withPeekKey, clientX: x, clientY: y, bubbles: true, cancelable: true });
  document.elementFromPoint(x, y).dispatchEvent(event);
  return event.defaultPrevented;
});
// A click of the middle button where the pointer is, dispatched on the element
// under it the way the wheel turn above is. The release goes with it, or a press
// the room did get to see would leave the widget latched into a drag. Returns
// whether the list took the press: the room's own input handling listens on the
// window on the way back up, so a press the list used up never gets there - and
// the room preventDefault()s everything it does see, which makes the default the
// wrong thing to ask about here.
const pressMiddleButton = ClientFunction((selector, withPeekKey, shift) => {
  const rect = document.querySelector(selector).getBoundingClientRect();
  const x = Math.round(rect.left + rect.width/2), y = Math.round(rect.top + rect.height/2);
  const options = { button: 1, buttons: 4, ctrlKey: withPeekKey, shiftKey: !!shift, clientX: x, clientY: y, bubbles: true, cancelable: true };
  const target = document.elementFromPoint(x, y);
  let reachedRoom = false;
  const spy = _=>{ reachedRoom = true; };
  window.addEventListener('mousedown', spy);
  target.dispatchEvent(new MouseEvent('mousedown', options));
  window.removeEventListener('mousedown', spy);
  target.dispatchEvent(new MouseEvent('mouseup', Object.assign({}, options, { buttons: 0 })));
  return !reachedRoom;
});
const roomZoom = ClientFunction(_=>getComputedStyle(document.documentElement).getPropertyValue('--zoom').trim());
const storedStackOpen = ClientFunction(_=>{
  const state = JSON.parse(localStorage.getItem('editorState') || '{}');
  return !!(state.selectionBar || {}).stackOpen;
});
const storedTreeOpen = ClientFunction(_=>{
  const state = JSON.parse(localStorage.getItem('editorState') || '{}');
  return !!(state.selectionBar || {}).treeOpen;
});

test('Holding Ctrl opens the stack list and has it follow the pointer', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400, classes: 'transparent' },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');
  const tree = Selector('#editorModuleTopLeft .selectionBarTree #jeTree');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_checker')
    .expect(bar.hasClass('stackVisible')).notOk()
    // the key says "what is under the pointer", so it does nothing while the
    // pointer is not in the room - a dropdown covers the panel it hangs in, and
    // a Ctrl+click in the sidebar must not have the list drop onto it
    .hover(bar.find('.selectionBarCrumbs'));
  await holdPeekKey(true);
  await t.expect(bar.hasClass('stackVisible')).notOk();
  await holdPeekKey(false);

  // the same key starts Ctrl+Z, Ctrl+J and every other chord of the editor, so
  // it has to be held to mean the list: nothing drops over the panel in the tick
  // the key goes down
  await t.hover('#w_checker');
  await t
    .expect(peekKeyDownOpensListAtOnce()).notOk()
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(stackRows.count).eql(3)
    // nothing else holds the keyboard here, so the arrows and Enter reach the
    // list and the help line offers them
    .expect(bar.find('.selectionBarStackHelp').textContent).contains('step through the list')
    // and it follows the pointer while the key is down instead of standing on
    // the spot the pointer last came to rest on
    .hover('#w_board', { offsetX: 20, offsetY: 20 })
    .expect(stackRows.count).eql(1)
    .expect(stackRows.nth(0).textContent).contains('board')
    .hover('#w_checker')
    .expect(stackRows.count).eql(3)
    // the key that holds the list open is not read as a modifier while it does,
    // so the keys of the rows mean what the rows say they mean: the key of a row
    // selects it, and Shift with that key adds it to the selection
    .expect(pressFunctionKeyWithPeekKey('F3')).ok()
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).notOk()
    .expect(pressFunctionKeyWithPeekKey('F1', true)).ok()
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok();

  await holdPeekKey(false);
  await t
    .expect(bar.hasClass('stackVisible')).notOk()
    // a list that only stood while the key was down is not the dropdown that
    // comes back with the module the next time it is opened
    .expect(storedStackOpen()).notOk();

  // a chord is the key plus a key the list knows nothing about, and it leaves
  // the list away for the rest of the hold rather than opening it once the chord
  // is over. The letter stands for Ctrl+Z, Ctrl+J and the rest of them - it is
  // one the editor has no shortcut on, so the room it is typed over is left
  // exactly as it was.
  await t.hover('#w_checker');
  await holdPeekKey(true);
  await pressKeyWithPeekKey('q');
  await t
    .wait(600)
    .expect(bar.hasClass('stackVisible')).notOk();
  // the list stays away, but the stack behind it goes on being taken where the
  // pointer rests: the count on the button and the widget an F key addresses are
  // the ones under the pointer now, not the ones it was over when the chord was
  // typed. The move carries the key that is still held, the way a real one does.
  await movePointerWithPeekKey('#w_board');
  await t
    .expect(bar.find('.selectionBarStackCount').textContent).eql('1')
    .expect(pressFunctionKeyWithPeekKey('F1')).ok()
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).notOk()
    .expect(bar.hasClass('stackVisible')).notOk();
  await holdPeekKey(false);
  // pressed again, on its own, it opens as before
  await holdPeekKey(true);
  await t.expect(bar.hasClass('stackVisible')).ok();

  // Escape puts a peeked list away like any other, and the key that is still
  // held must not bring it straight back
  await pressEscapeWithPeekKey();
  await t.expect(bar.hasClass('stackVisible')).notOk();
  await movePointerWithPeekKey('#w_checker');
  await t
    .wait(600)
    .expect(bar.hasClass('stackVisible')).notOk();
  await holdPeekKey(false);

  // an OS-level menu or shortcut can take the keyup without ever blurring the
  // window, which would leave the list latched open and scanning every frame -
  // the next keystroke says the key is not down after all
  await t.hover('#w_checker');
  await holdPeekKey(true);
  await t.expect(bar.hasClass('stackVisible')).ok();
  await pressKeyWithoutPeekKey('Control');
  await t.expect(bar.hasClass('stackVisible')).notOk();

  // a list somebody opened themselves is only made live by the key, and stays
  // open when it is let go
  await t
    .click(bar.find('button[icon=layers]'))
    .hover('#w_checker')
    .expect(stackRows.count).eql(3);
  await holdPeekKey(true);
  await holdPeekKey(false);
  await t
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(storedStackOpen()).ok()
    .click(bar.find('button[icon=layers]'));

  // the tree is the other dropdown and they share the space below the bar, so
  // showing the list where the tree is would mean taking the tree down - which
  // is somebody's filter box, keyboard and scroll position. The key leaves it
  // standing and only makes the stack follow the pointer.
  await t
    .click(bar.find('button[icon=account_tree]'))
    .expect(tree.exists).ok()
    .expect(activeElementID()).eql('jeWidgetSearchBox')
    .hover('#w_checker');
  await holdPeekKey(true);
  await t
    // with no list on screen the button the stack belongs to is what says the
    // key is doing anything
    .expect(bar.find('button[icon=layers]').hasClass('peeking')).ok()
    .expect(tree.exists).ok()
    .expect(bar.hasClass('stackVisible')).notOk()
    // so a capital typed into the filter box still goes into it
    .expect(activeElementID()).eql('jeWidgetSearchBox')
    .expect(storedTreeOpen()).ok();
  await holdPeekKey(false);
  await t
    .expect(bar.find('button[icon=layers]').hasClass('peeking')).notOk()
    .expect(tree.exists).ok()
    .expect(storedTreeOpen()).ok()
    .click(bar.find('button[icon=account_tree]'));
  await setEditorState(null);
});

// Reading a widget's name off the room while the caret sits in the JSON text
// area is what the panel this list replaces was there for, so the key works
// with the keyboard in a text field - it takes nothing away from it.
test('The peek key works with the caret in the JSON text area', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic', x: 0,  y: 0,  width: 1600, height: 1000, layer: -4, movableInEdit: false },
    checker: { id: 'checker', type: 'basic', x: 40, y: 60, width: 100,  height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_checker')
    .click('#jeText')
    .expect(activeElementID()).eql('jeText')
    .hover('#w_checker');
  await holdPeekKey(true);
  await t
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(stackRows.count).eql(2)
    // the caret stays where it was: the list is a dropdown of the bar, not
    // something that takes the keyboard off what is being typed in
    .expect(activeElementID()).eql('jeText')
    // ... and the keys of the list reach it all the same while the key holds it
    // open, which is the whole posture: caret in a line of JSON, pointer on a
    // widget. The arrows step the rows and the caret stays where it is.
    .expect(bar.find('.selectionBarStackHelp').textContent).contains('or the wheel step through the list');
  await t.expect(await pressKeyWithPeekKey('ArrowDown')).ok();
  await t
    .expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok()
    .expect(activeElementID()).eql('jeText');
  await pressKeyWithPeekKey('ArrowDown');
  await t.expect(stackRows.nth(1).hasClass('selectionBarKeyRow')).ok();
  await pressKeyWithPeekKey('ArrowUp');
  await t
    .expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok()
    .expect(activeElementID()).eql('jeText')
    .hover('#w_board', { offsetX: 20, offsetY: 20 })
    .expect(stackRows.count).eql(1);
  await holdPeekKey(false);
  await t
    .expect(bar.hasClass('stackVisible')).notOk()
    .expect(activeElementID()).eql('jeText')
    .expect(storedStackOpen()).notOk();

  // Putting the caret on a line leaves the pointer over the editor, so in this
  // module the key is normally down before the pointer gets anywhere near the
  // room: the pointer arriving there has to open the list just as the key going
  // down does.
  await t.hover(bar.find('.selectionBarCrumbs'));
  await holdPeekKey(true);
  await t.expect(bar.hasClass('stackVisible')).notOk();
  await movePointerWithPeekKey('#w_checker');
  await t
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(stackRows.count).eql(2)
    .expect(activeElementID()).eql('jeText');
  await holdPeekKey(false);
  await t.expect(bar.hasClass('stackVisible')).notOk();
  await setEditorState(null);
});

// Getting to a row of the list means taking the pointer off the widget it was
// read on and across the rest of the room, and a list that followed it all the
// way out would be showing whatever it crossed by the time the pointer arrived -
// the row that was aimed at gone from under the click.
test('The peeked list stops on the stack the pointer last rested on', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic', x: 0,  y: 0,  width: 1600, height: 1000, layer: -4, movableInEdit: false },
    checker: { id: 'checker', type: 'basic', x: 40, y: 60, width: 100,  height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_checker');
  await holdPeekKey(true);
  await t
    .expect(stackRows.count).eql(2)
    .expect(stackRows.nth(0).find('.selectionBarStackId').textContent).eql('checker');

  // the trip to a row: across the middle of the board, where the checker is not,
  // and out of the room. The list takes the board on the way, and is back on the
  // stack it was read at by the time the pointer is out
  await movePointerWithPeekKey([ '#w_board', '#editorModuleTopLeft .selectionBarCrumbs' ]);
  await t
    .expect(stackRows.count).eql(2)
    .expect(stackRows.nth(0).find('.selectionBarStackId').textContent).eql('checker')
    .expect(bar.find('.selectionBarStackHelp').textContent).notContains('Following the pointer');
  await holdPeekKey(false);
  await setEditorState(null);
});

// The hand that holds the key is on the mouse, so the wheel walks the list the
// way the arrow keys do - and the room's zoom-to-cursor, which is what a turn of
// the wheel means there otherwise, gives way for as long as the key is held.
test('The wheel steps the peeked list instead of zooming the room', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400, classes: 'transparent' },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_checker');
  const zoom = await roomZoom();
  await holdPeekKey(true);
  await t
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(stackRows.count).eql(3);

  await t.expect(await turnWheel('#w_checker', 120, true)).ok();
  await t
    .expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok()
    // the row the wheel is on is outlined in the room, the way the arrows do it
    .expect(Selector('#w_checker').hasClass('selectionBarHover')).ok()
    .expect(roomZoom()).eql(zoom);
  await turnWheel('#w_checker', 120, true);
  await turnWheel('#w_checker', 120, true);
  await t.expect(stackRows.nth(2).hasClass('selectionBarKeyRow')).ok();
  // it wraps at the end of the list and turns back the other way
  await turnWheel('#w_checker', 120, true);
  await t.expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok();
  await turnWheel('#w_checker', -120, true);
  await t.expect(stackRows.nth(2).hasClass('selectionBarKeyRow')).ok();
  await holdPeekKey(false);

  // with the list gone the wheel is the room zoom again
  await t.expect(bar.hasClass('stackVisible')).notOk();
  await t.expect(await turnWheel('#w_checker', -120, false)).ok();
  await t.expect(roomZoom()).notEql(zoom);
  await setEditorState(null);
});

// Stepping the list with the wheel leaves the hand on the mouse, so the middle
// button takes the row it landed on - the same thing Enter does on it, and the
// half of the gesture that keeps the pointer on the widget being read.
test('The middle mouse button takes the row the wheel stepped to', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400, classes: 'transparent' },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_board')
    .hover('#w_checker');
  await holdPeekKey(true);
  await t
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(stackRows.count).eql(3)
    // the help line names the button next to the key that does the same thing
    .expect(bar.find('.selectionBarStackHelp').textContent).contains('Enter or the middle mouse button selects');

  // a press that no key and no wheel has aimed at a row is left where it was:
  // in edit mode the middle button is what plays a widget
  await t.expect(await pressMiddleButton('#w_checker', true)).notOk();
  await t.expect(Selector('#w_checker').hasClass('selectedInEdit')).notOk();

  await turnWheel('#w_checker', 120, true);
  await turnWheel('#w_checker', 120, true);
  await t.expect(stackRows.nth(1).hasClass('selectionBarKeyRow')).ok();
  await t.expect(await pressMiddleButton('#w_checker', true)).ok();
  await t
    .expect(Selector('#w_point').hasClass('selectedInEdit')).ok()
    .expect(Selector('#w_board').hasClass('selectedInEdit')).notOk();

  // Shift with it adds the row to the selection, the way it does with Enter
  await turnWheel('#w_checker', 120, true);
  await t.expect(stackRows.nth(2).hasClass('selectionBarKeyRow')).ok();
  await t.expect(await pressMiddleButton('#w_checker', true, true)).ok();
  await t
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    .expect(Selector('#w_point').hasClass('selectedInEdit')).ok();

  // out on a row of the list the pointer has a row of its own to click, so the
  // button is left to whatever it means in the editor
  await movePointerWithPeekKey([ '#editorModuleTopLeft .selectionBarCrumbs' ]);
  await t.expect(await pressMiddleButton('#editorModuleTopLeft .selectionBarStackRow', true)).notOk();
  await holdPeekKey(false);

  // and with nothing holding the list open the button is the room's again
  await t
    .expect(bar.hasClass('stackVisible')).notOk()
    .hover('#w_checker');
  await t.expect(await pressMiddleButton('#w_checker', false)).notOk();
  await setEditorState(null);
});

// The list only has the arrow keys for as long as the key is held: they belong
// to whatever owns the keyboard, and with the caret in a line of JSON that is
// the text area. A keystroke that reports the key as up hands them back - which
// is also what puts a list away whose keyup went to an OS-level shortcut.
test('The arrow keys go back to the caret when the peek key is let go of', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic', x: 0,  y: 0,  width: 1600, height: 1000, layer: -4, movableInEdit: false },
    checker: { id: 'checker', type: 'basic', x: 40, y: 60, width: 100,  height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_checker')
    .click('#jeText')
    .hover('#w_checker');
  await holdPeekKey(true);
  await t.expect(bar.hasClass('stackVisible')).ok();
  await t.expect(await pressKeyWithPeekKey('ArrowDown')).ok();
  await t.expect(stackRows.nth(0).hasClass('selectionBarKeyRow')).ok();

  await t.expect(await pressKeyWithoutPeekKey('ArrowDown')).notOk();
  await t
    .expect(bar.hasClass('stackVisible')).notOk()
    .expect(activeElementID()).eql('jeText');
  await setEditorState(null);
});

// Pasting the id of a row into the JSON text is what Ctrl has always meant here,
// and it is now also the key that holds the peeked list open. Which of the two it
// is is decided by where the pointer is: from a row of the list - or anywhere
// else outside the room - it is the modifier, whether the list was opened by hand
// or is being held open by the key.
test('Ctrl pastes the id of a row into the JSON text from outside the room', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic', x: 0,  y: 0,  width: 1600, height: 1000, layer: -4, movableInEdit: false },
    checker: { id: 'checker', type: 'basic', x: 40, y: 60, width: 100,  height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_checker')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_checker')
    .expect(stackRows.count).eql(2)
    // the rows say so themselves while the JSON editor is what an id would go into
    .expect(stackRows.nth(1).getAttribute('title')).contains('Ctrl+click pastes the id')
    // travelling to the list takes the pointer out of the room, which is where
    // the key goes back to being the modifier
    .hover(stackRows.nth(1));
  await putCursorBehind('"width": 100');
  await t
    .expect(pressFunctionKeyWithPeekKey('F2')).ok()
    .expect(jsonEditorText()).contains('"width": 100board')
    // the row the key names pastes the same id when it is clicked with Ctrl
    .expect(Selector('#w_board').hasClass('selectedInEdit')).notOk();
  await putCursorBehind('"width": 100');
  await t
    .click(stackRows.nth(0), { modifiers: { ctrl: true } })
    .expect(jsonEditorText()).contains('"width": 100checker')
    .expect(Selector('#w_checker').hasClass('selectedInEdit')).ok();

  // a list the key is holding open is no different once the pointer is on one of
  // its rows: it stopped following the pointer when that left the room, and it
  // says so rather than going on claiming to follow it
  await t.hover('#w_checker');
  await holdPeekKey(true);
  await t
    .expect(bar.hasClass('stackVisible')).ok()
    .expect(bar.find('.selectionBarStackHelp').textContent).contains('Following the pointer')
    .hover(stackRows.nth(0))
    .expect(bar.find('.selectionBarStackHelp').textContent).notContains('Following the pointer');
  // the list stops on the stack the pointer set out from, but a hover travels at
  // a speed of its own and can come to rest again on the way, so which widget the
  // top row names is read off the list rather than assumed
  const rowID = await stackRows.nth(0).find('.selectionBarStackId').textContent;
  await putCursorBehind('"width": 100');
  await t
    .click(stackRows.nth(0), { modifiers: { ctrl: true } })
    .expect(jsonEditorText()).contains(`"width": 100${rowID}`);
  await holdPeekKey(false);
  await setEditorState(null);
});

// What the panel paints under an open dropdown. A widget preview is a real
// widget, so it carries the widget's own z-index ((layer + 10) * 100000 + z) -
// which, off the table, beats everything the module draws around it. The seat
// style presets came out on top of the dropdown that was covering them.
const coversDropdown = ClientFunction(selector => {
  const dropdown = document.querySelector(`#editorModuleTopLeft ${selector}`);
  const r = dropdown.getBoundingClientRect();
  const hits = [];
  for(let fy = 0.1; fy <= 0.91; fy += 0.1)
    for(let fx = 0.1; fx <= 0.91; fx += 0.1) {
      const top = document.elementFromPoint(r.left + r.width*fx, r.top + r.height*fy);
      const name = top && !dropdown.contains(top) ? String(top.className || top.tagName) : null;
      if(name && hits.indexOf(name) == -1)
        hits.push(name);
    }
  return hits.join(', ');
});

// Scrolls the presets up under the open dropdown - the bar sticks to the top of
// the panel while its content moves - and answers how much of them ends up
// behind it, so the check below cannot pass on a panel that never overlapped.
const presetsBehindDropdown = ClientFunction(selector => {
  const presets = document.querySelector('#editorModuleTopLeft .seatPresetRow');
  presets.scrollIntoView({ block: 'start' });
  const dropdown = document.querySelector(`#editorModuleTopLeft ${selector}`).getBoundingClientRect();
  const row = presets.getBoundingClientRect();
  return Math.min(dropdown.bottom, row.bottom) - Math.max(dropdown.top, row.top);
});

test('Widget previews stay in their box instead of covering the selection bar', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board: { id: 'board', type: 'basic', x: 0,   y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    seat:  { id: 'seat',  type: 'seat',  x: 300, y: 200, width: 150,  height: 40, index: 1 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    // the seat, whose editor draws the three style presets as live seat widgets
    .click('#w_seat')
    .expect(Selector('#editorModuleTopLeft .seatPresetRow .widgetSelectionButton').count).eql(3)
    // a stack under the pointer, so the list has rows to fill the dropdown with
    .hover('#w_seat')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_seat')
    .expect(bar.find('.selectionBarStackRow').count).eql(2)
    // off the room, so the list stands still while the panel is scrolled
    .hover(bar.find('.selectionBarStackHeader'))
    .expect(presetsBehindDropdown('.selectionBarStackList')).gt(20)
    .expect(coversDropdown('.selectionBarStackList')).eql('')

    .click(bar.find('button[icon=account_tree]'))
    .expect(presetsBehindDropdown('.selectionBarTree')).gt(20)
    .expect(coversDropdown('.selectionBarTree')).eql('')
    .click(bar.find('button[icon=account_tree]'));
  await setEditorState(null);
});

// Cards go to the end of the list however they are stacked in the room, so a
// stack containing one is where paint order and the order the bar shows differ -
// and the drill has to walk the list, not the paint order, or the badge counts
// widgets in an order nothing on screen shows.
test('Alt+click drills in the order the stack list shows', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck:  { id: 'deck',  type: 'deck',  cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
    board: { id: 'board', type: 'basic', x: 0,   y: 0,   width: 1600, height: 1000, layer: -4 },
    card:  { id: 'card',  type: 'card',  deck: 'deck', cardType: 'a', x: 300, y: 200, z: 10 },
    cover: { id: 'cover', type: 'basic', x: 300, y: 200, width: 100,  height: 100, z: 20, classes: 'transparent' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');
  const drillBadge = Selector('#editorDrillBadge');
  const drillReadout = bar.find('.selectionBarDrill');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_cover')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_cover')
    // the card is under the cover in the room but last in the list
    .expect(stackRows.count).eql(3)
    .expect(stackRows.nth(0).textContent).contains('cover')
    .expect(stackRows.nth(1).textContent).contains('board')
    .expect(stackRows.nth(2).textContent).contains('card')

    .click('#w_cover')
    .expect(Selector('#w_cover').hasClass('selectedInEdit')).ok()
    .click('#w_cover', { modifiers: { alt: true } })
    .expect(Selector('#w_board').hasClass('selectedInEdit')).ok()
    .expect(drillBadge.textContent).contains('2/3')
    // the badge fades, so the bar keeps saying where the drill is - on the one
    // strip the dropdowns do not cover, and counting the same stack the open
    // list does rather than one from another spot
    .expect(drillReadout.textContent).eql('2/3')
    .expect(bar.find('.selectionBarStackHeader').textContent).contains('3 under the pointer')
    .click('#w_cover', { modifiers: { alt: true } })
    .expect(Selector('#w_card').hasClass('selectedInEdit')).ok()
    .expect(drillBadge.textContent).contains('3/3')
    .expect(drillReadout.textContent).eql('3/3')
    // a plain click is not a drill any more
    .click('#w_cover')
    .expect(drillReadout.textContent).eql('');
  await setEditorState(null);
});

// A real tap, the way a tablet sends one. TestCafe's own actions are mouse
// actions in a desktop browser, so the touch path has to be driven by hand.
// Desktop Firefox has neither the Touch nor the TouchEvent constructor, so the
// event is assembled from a plain one carrying the touch lists the handlers read
// - none of them cares what the event was constructed as.
const tapWidget = ClientFunction(id => {
  const target = document.querySelector(id);
  const rect = target.getBoundingClientRect();
  const touch = { identifier: 1, target, clientX: rect.left + rect.width/2, clientY: rect.top + rect.height/2 };
  const dispatch = (type, touches, changedTouches) => {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches, targetTouches: touches, changedTouches });
    target.dispatchEvent(event);
  };
  dispatch('touchstart', [ touch ], [ touch ]);
  dispatch('touchend', [], [ touch ]);
});

// A finger never hovers, and the room's own input handler calls preventDefault()
// on touchstart, so no mouse event follows a tap: the list this bar is built
// around stayed empty on iOS Safari, which left a tablet no way at all to the
// widget under the one it tapped - the Alt+click drill needs a mouse and a
// modifier key. The tap has to fill the list itself.
test('A tap fills the stack list, which is the only way to a covered widget on a tablet', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board: { id: 'board', type: 'basic',  x: 0,    y: 0,   width: 1600, height: 1000, layer: -4, movableInEdit: false },
    lid:   { id: 'lid',   type: 'holder', x: 300,  y: 200, width: 300,  height: 300, classes: 'transparent' },
    chip:  { id: 'chip',  type: 'basic',  x: 60,   y: 60,  width: 120,  height: 120, parent: 'lid' },
    far:   { id: 'far',   type: 'basic',  x: 1100, y: 700, width: 100,  height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const stackRows = bar.find('.selectionBarStackRow');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    // a stack the mouse took, so a list that never changes again would still
    // have rows in it - the tap below has to replace them
    .hover('#w_far')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_far')
    .expect(stackRows.count).eql(2)
    // and off the room, so nothing the mouse does can touch the list from here on
    .hover(bar.find('.selectionBarStackHeader'));

  await tapWidget('#w_chip');

  await t
    .expect(stackRows.count).eql(3)
    .expect(stackRows.nth(0).textContent).contains('chip')
    .expect(stackRows.nth(1).textContent).contains('lid')
    .expect(stackRows.nth(2).textContent).contains('board')
    .expect(bar.find('.selectionBarStackCount').textContent).eql('3')
    // nothing is "under the pointer" on a device that has none, and the keys and
    // modifiers the help line offers a mouse are not there either
    .expect(bar.find('.selectionBarStackHeader').textContent).eql('3 where you tapped, topmost first')
    .expect(bar.find('.selectionBarStackHelp').textContent).eql('Tap a row to select that widget.')
    // and the row of the widget underneath is reachable, which is the point
    .click(stackRows.nth(1))
    .expect(Selector('#w_lid').hasClass('selectedInEdit')).ok()
    // a laptop with a touchscreen is both, so the mouse taking the next stack
    // takes the wording back with it
    .hover('#w_far')
    .expect(bar.find('.selectionBarStackHeader').textContent).eql('2 under the pointer, topmost first')
    .click(bar.find('button[icon=layers]'));
  await setEditorState(null);
});

// Which columns of the stack list fit into the panel they are in. scrollWidth is
// no use for that: an ellipsized flex item reports it equal to clientWidth. What
// the ellipsis really reacts to is the box being even a fraction of a pixel
// narrower than the text - which is exactly what a proportional flex-shrink
// leaves, and it costs three characters - so the text is measured on a clone that
// may be as wide as it wants.
const stackRowFit = ClientFunction(() => {
  const isCut = el => {
    const clone = el.cloneNode(true);
    clone.style.cssText = 'position:absolute;visibility:hidden;left:-9999px;width:max-content;max-width:none;min-width:0;white-space:nowrap';
    el.parentNode.appendChild(clone);
    const need = clone.getBoundingClientRect().width;
    clone.remove();
    return need > el.getBoundingClientRect().width + 0.01;
  };
  const list = document.querySelector('#editorModuleTopLeft .selectionBarStackList');
  const rowElements = list.querySelectorAll('.selectionBarStackRow');
  const rows = [];
  for(let i = 0; i < rowElements.length; i++)
    rows.push({
      id: rowElements[i].querySelector('.selectionBarStackId').textContent,
      idCut: isCut(rowElements[i].querySelector('.selectionBarStackId')),
      notesCut: isCut(rowElements[i].querySelector('.selectionBarStackNotes'))
    });
  return { rows, overflow: list.scrollWidth - list.clientWidth };
});

// A row is picked by its id, so a panel too narrow for the whole row has to take
// the notes off it rather than the id: "ba..." names no widget at all, while a
// cut note still reads as "there is something about this one" - and the row's
// tooltip carries the whole note anyway. An id longer than the row itself is the
// one that is cut, and even then it must not widen the list.
test('A narrow panel cuts the notes of a stack row, never the widget id', async t => {
  await t.resizeWindow(500, 900);
  await setRoomState({
    board:       { id: 'board', type: 'basic', x: 0, y: 0, width: 1600, height: 1000, layer: -4, movableInEdit: false },
    playerAid40: { id: 'playerAid40', type: 'holder', x: 300, y: 200, width: 300, height: 300, classes: 'transparent', layer: 6, movableInEdit: false },
    scoreCardForPlayerFour: { id: 'scoreCardForPlayerFour', type: 'basic', parent: 'playerAid40', x: 40, y: 40, width: 200, height: 200, layer: 10, movableInEdit: false, classes: 'transparent' },
    aVeryLongWidgetIdNoPanelWillEverShowInFull: { id: 'aVeryLongWidgetIdNoPanelWillEverShowInFull', type: 'basic', parent: 'playerAid40', x: 60, y: 60, width: 160, height: 160, layer: 11 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .hover('#w_aVeryLongWidgetIdNoPanelWillEverShowInFull')
    .click(bar.find('button[icon=layers]'))
    .hover('#w_aVeryLongWidgetIdNoPanelWillEverShowInFull')
    .expect(bar.find('.selectionBarStackRow').count).eql(4);

  const fit = await stackRowFit();
  // the panel has to be too narrow for these rows, or the test proves nothing
  await t.expect(fit.rows.filter(row => row.notesCut).length).gt(0, 'the notes give way first');
  await t.expect(fit.rows.filter(row => row.id.length < 30 && row.idCut).length).eql(0, 'no id that fits at all is cut');
  await t.expect(fit.overflow).lte(1, 'the id that fits nowhere is cut instead of widening the list');
  // and what a narrow row cannot show is still one hover away
  await t
    .expect(bar.find('.selectionBarStackRow').nth(3).getAttribute('title')).contains('board - on layer -4 · locked in edit mode')
    .click(bar.find('button[icon=layers]'));
  await setEditorState(null);
});

// Two modules that edit the selection are two bars, and the room tree is a single
// DOM node they take turns holding - so it has to be handed over rather than
// duplicated, and handed back when the module holding it is closed.
test('Two docked modules each get a selection bar and take turns holding the tree', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { 'Edit Widgets': 'editorModuleTopLeft', JSON: 'editorModuleBottomLeft' } });
  await setName(t);

  const propertiesBar = Selector('#editorModuleTopLeft .selectionBar');
  const jsonBar = Selector('#editorModuleBottomLeft .selectionBar');
  const treeInProperties = Selector('#editorModuleTopLeft .selectionBarTree #jeTree');
  const treeInJson = Selector('#editorModuleBottomLeft .selectionBarTree #jeTree');

  await t
    .click('#editButton')
    .expect(propertiesBar.exists).ok()
    .expect(jsonBar.exists).ok()
    // the tree is where it was last opened, and opening it in the other bar takes
    // it along instead of leaving an empty dropdown behind
    .click(propertiesBar.find('button[icon=account_tree]'))
    .expect(treeInProperties.exists).ok()
    .click(jsonBar.find('button[icon=account_tree]'))
    .expect(treeInJson.exists).ok()
    .expect(treeInProperties.exists).notOk()
    .expect(propertiesBar.find('button[icon=account_tree].active').exists).notOk()
    // closing the module that holds it gives it back to the JSON editor it belongs to
    .click('#editorSidebar button[icon=data_object]')
    .expect(jsonBar.exists).notOk()
    .expect(Selector('#jeEditArea #jeTree').exists).ok()
    // and the bar of the module that stayed open still works
    .click(propertiesBar.find('button[icon=account_tree]'))
    .expect(treeInProperties.exists).ok()
    // the tree works exactly like the list of widgets under the pointer: picking
    // a widget in it selects that widget and leaves the dropdown standing, and
    // only its own button closes it again. There is no pin.
    .expect(propertiesBar.find('button.selectionBarPin').exists).notOk()
    .click(treeInProperties.find('.jeTreeWidget').withText('widget'))
    .expect(Selector('#w_widget').hasClass('selectedInEdit')).ok()
    .expect(treeInProperties.exists).ok()
    .click(propertiesBar.find('button[icon=account_tree]'))
    .expect(treeInProperties.exists).notOk();
  await setEditorState(null);
});

// Everything the tree does is worth nothing if a branch cannot be folded away,
// and it could not: the filter marks every branch that holds a match so it stays
// open whatever its collapsed state is - and an empty filter matches everything.
// So a filter that had been typed and taken out again pinned the whole tree open
// for the rest of the session, with the arrow and the keys still flipping the
// glyph and nothing below it ever going away.
test('A branch of the tree still folds away after the filter box has been used', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4 },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400 },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const tree = Selector('#editorModuleTopLeft .selectionBarTree #jeTree');
  const checkerRow = tree.find('li[data-id=checker]');

  await t
    .click('#editButton')
    .click(bar.find('button[icon=account_tree]'))
    .expect(checkerRow.visible).ok()

    // type a filter and take it out again
    .typeText(tree.find('#jeWidgetSearchBox'), 'checker')
    .expect(tree.find('li[data-id=board]').visible).notOk()
    .selectText(tree.find('#jeWidgetSearchBox')).pressKey('delete')
    .expect(tree.find('li[data-id=board]').visible).ok()

    // the keys still fold the branch away, and the arrow still does too. Nothing
    // is selected here, so the keyboard starts above the first row.
    .pressKey('down')
    .pressKey('down')
    .expect(tree.find('li[data-id=point] > .selectionBarKeyRow').exists).ok()
    .pressKey('left')
    .expect(checkerRow.visible).notOk()
    .pressKey('right')
    .expect(checkerRow.visible).ok()
    .click(tree.find('li[data-id=point] > .jeTreeExpander'), { offsetX: 5 })
    .expect(checkerRow.visible).notOk();
  await setEditorState(null);
});

// The filter opens the branches that hold a match, but that has to stay a
// suggestion: a branch the user folds away has to go away, filter or no filter.
test('A branch folds away while the filter box still holds text', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4 },
    point:   { id: 'point',   type: 'holder', x: 300, y: 200, width: 200,  height: 400 },
    checker: { id: 'checker', type: 'basic',  x: 40,  y: 60,  width: 100,  height: 100, parent: 'point' },
    stack:   { id: 'stack',   type: 'pile',   x: 700, y: 200 },
    checkerB:{ id: 'checkerB',type: 'basic',  x: 700, y: 200, width: 100,  height: 100, parent: 'stack' }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const tree = Selector('#editorModuleTopLeft .selectionBarTree #jeTree');
  const checkerRow = tree.find('li[data-id=checker]');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click(bar.find('button[icon=account_tree]'))
    .typeText(tree.find('#jeWidgetSearchBox'), 'checker')
    .expect(tree.find('li[data-id=board]').visible).notOk()
    .expect(checkerRow.visible).ok()

    // a pile starts out collapsed - the filter opens it, and says so with its arrow
    .expect(tree.find('li[data-id=checkerB]').visible).ok()
    .expect(tree.find('li[data-id=stack] > .jeTreeExpander-down').exists).ok()

    // the arrow folds the branch away although the filter still stands
    .click(tree.find('li[data-id=point] > .jeTreeExpander'), { offsetX: 5 })
    .expect(checkerRow.visible).notOk()
    .click(tree.find('li[data-id=point] > .jeTreeExpander'), { offsetX: 5 })
    .expect(checkerRow.visible).ok()

    // and so does the arrow key. Nothing is selected here, so the keyboard
    // starts above the first row - which the filter has cut down to the branch.
    .pressKey('down')
    .expect(tree.find('li[data-id=point] > .selectionBarKeyRow').exists).ok()
    .pressKey('left')
    .expect(checkerRow.visible).notOk()
    .pressKey('right')
    .expect(checkerRow.visible).ok();
  await setEditorState(null);
});

// A dropdown covers the panel it hangs in, so a click on that panel is a click on
// something the dropdown is hiding. The room is the exception: the stack list is
// filled from there, and picking a widget must not take the list of what lies
// under it away.
test('Clicking the sidebar next to a dropdown closes it, clicking the room does not', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    board:   { id: 'board',   type: 'basic',  x: 0,   y: 0,   width: 1600, height: 1000, layer: -4 },
    checker: { id: 'checker', type: 'basic',  x: 300, y: 200, width: 100,  height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const tree = Selector('#editorModuleTopLeft .selectionBarTree #jeTree');

  await t
    .click('#editButton')
    .click(bar.find('button[icon=account_tree]'))
    .expect(tree.exists).ok()
    // a click inside the dropdown is not a click next to it
    .click(tree.find('#jeWidgetSearchBox'))
    .expect(tree.exists).ok()
    .click(propertiesModule, { offsetX: 100, offsetY: 500 })
    .expect(tree.exists).notOk()

    // the stack list goes the same way, but survives working in the room
    .hover('#w_checker')
    .click(bar.find('button[icon=layers]'))
    .expect(bar.hasClass('stackVisible')).ok()
    .click('#w_checker')
    .expect(bar.hasClass('stackVisible')).ok()
    .click(propertiesModule, { offsetX: 100, offsetY: 500 })
    .expect(bar.hasClass('stackVisible')).notOk();
  await setEditorState(null);
});

// The outline the selected widgets wear is about the selection, so its switch
// belongs on the bar that is about the selection - it used to be a button of the
// JSON editor's command pane, out of reach of everyone who never opens that. It
// also has to stay switched off when the editor moves on to another widget.
test('The selection bar switches the outline of the selected widgets off and on', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 400, y: 200, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');
  const highlight = bar.find('button[icon=flashlight_on]');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_one')
    .expect(Selector('#w_one').hasClass('selectedInEdit')).ok()
    .expect(highlight.hasClass('active')).ok()
    .click(highlight)
    .expect(Selector('#w_one').hasClass('selectedInEdit')).notOk()
    .expect(highlight.hasClass('active')).notOk()
    // moving on to another widget must not switch it back on behind the user's back
    .click('#w_two')
    .expect(Selector('#w_two').hasClass('selectedInEdit')).notOk()
    .click(highlight)
    .expect(Selector('#w_two').hasClass('selectedInEdit')).ok()
    .expect(highlight.hasClass('active')).ok();
  await setEditorState(null);
});

// Holding a key that is not a modifier is not something pressKey() can do in
// every browser: Chrome is driven through the browser's own automation and holds
// the Tab down, Firefox is driven by events TestCafe builds itself and lets go of
// it again before the next key. So the chord is built here, out of plain
// KeyboardEvents - the window listener behind it sees no difference.
const pressTabChord = ClientFunction(key => {
  const send = (type, k) => document.body.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true }));
  send('keydown', 'Tab');
  send('keydown', key);
  send('keyup', 'Tab');
});

// The two arrows name Tab+Left and Tab+Right in their tooltip, and the gesture
// only ever existed inside the JSON text area - so in Edit Widgets, the module
// edit mode opens by default, they promised a shortcut that did nothing.
test('Tab and an arrow key walk the widget history outside the JSON editor', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 400, y: 200, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);

  const back = Selector('#editorModuleTopLeft .selectionBar button[icon=arrow_back]');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click('#w_one')
    .expect(Selector('#w_one').hasClass('selectedInEdit')).ok()
    .click('#w_two')
    .expect(Selector('#w_two').hasClass('selectedInEdit')).ok()
    // two widgets in the history, so there is something to go back to
    .expect(back.hasAttribute('disabled')).notOk();
  await pressTabChord('ArrowLeft');
  await t.expect(Selector('#w_one').hasClass('selectedInEdit')).ok();
  await pressTabChord('ArrowRight');
  await t.expect(Selector('#w_two').hasClass('selectedInEdit')).ok();
  await setEditorState(null);
});

// Going back to a widget restores the scroll position and the cursor it was left
// with, which is no use if the keyboard has been left somewhere else by then: the
// JSON module blurs its text area on every selection change, so the arrows have
// to hand it back to what the user was working in.
const activeElementID = ClientFunction(() => document.activeElement && document.activeElement.id);

test('Back and forward give the keyboard back to the JSON editor', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 400, y: 200, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  const bar = Selector('#editorModuleTopLeft .selectionBar');

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one')
    .expect(Selector('#w_one').hasClass('selectedInEdit')).ok()
    .click('#w_two')
    .expect(Selector('#w_two').hasClass('selectedInEdit')).ok()
    .expect(bar.find('button[icon=arrow_back]').hasAttribute('disabled')).notOk()
    .click('#jeText')
    .expect(activeElementID()).eql('jeText')
    .click(bar.find('button[icon=arrow_back]'))
    .expect(Selector('#w_one').hasClass('selectedInEdit')).ok()
    .expect(activeElementID()).eql('jeText')
    .click(bar.find('button[icon=arrow_forward]'))
    .expect(Selector('#w_two').hasClass('selectedInEdit')).ok()
    .expect(activeElementID()).eql('jeText');
  await setEditorState(null);
});

// A command with options does not run on the click that opens it: it runs when its Go button is
// clicked, by which time the selection lives in the button, not in the editor. The offsets
// getSelection() reports then say nothing about the editor, so the command has to work on the line
// the cursor was left on - otherwise it applies to whatever the top of the JSON happens to be.
// TestCafe drives Chrome natively but Firefox through synthetic events, and a synthetic click
// does not place the caret in a contenteditable - so the cursor goes onto the line through the
// selection API, followed by the mouseup the editor picks its context up on.
const putCursorBehind = ClientFunction(needle => {
  const editor = document.querySelector('#jeText');
  const position = editor.textContent.indexOf(needle) + needle.length;
  editor.focus();
  getSelection().setBaseAndExtent(editor.firstChild, position, editor.firstChild, position);
  editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
});
const widgetProperty = ClientFunction((id, property) => widgets.get(id).get(property));
const jsonEditorText = ClientFunction(() => document.querySelector('#jeText').textContent);

test('A CALL opens its target routine in the visual editor without running it', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    button: { id: 'button', type: 'button', x: 100, y: 100, clickRoutine: [ { func: 'CALL', widget: 'ctl', routine: 'backTurnRoutine' } ] },
    ctl: { id: 'ctl', type: 'button', x: 300, y: 100, text: 'Not run', backTurnRoutine: [ { func: 'SET', property: 'text', value: 'Ran' }, { func: 'CALL' } ], clickRoutine: [] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(propertiesModuleOpen);
  await setName(t);
  await t.click('#editButton').expect(propertiesModule.exists).ok().click('#w_button');
  const clickHeader = Selector('.events-editor-event-header').withText('clickRoutine');
  if(await clickHeader.getAttribute('aria-expanded') == 'false')
    await t.click(clickHeader);
  await t
    .click('.routine-editor-open-call')
    .expect(Selector('#w_ctl').hasClass('selectedInEdit')).ok()
    .expect(Selector('.events-editor-event-header').withText('backTurnRoutine').getAttribute('aria-expanded')).eql('true')
    .expect(widgetProperty('ctl', 'text')).eql('Not run')
    // CALL with neither widget nor routine set opens this widget's clickRoutine.
    .click('.routine-editor-open-call')
    .expect(clickHeader.getAttribute('aria-expanded')).eql('true')
    .expect(widgetProperty('ctl', 'text')).eql('Not run');
  await setEditorState(null);
});

test('The JSON editor opens the routine targeted by a nested CALL', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    button: { id: 'button', type: 'button', x: 100, y: 100, clickRoutine: [ { func: 'IF', condition: true, thenRoutine: [ { func: 'CALL', widget: 'ctl', routine: 'backTurnRoutine' } ] } ] },
    ctl: { id: 'ctl', type: 'button', x: 300, y: 100, text: 'Not run', backTurnRoutine: [ { func: 'SET', property: 'text', value: 'Ran' } ] }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_button')
    .expect(jsonEditorText()).contains('"routine": "backTurnRoutine"');
  await putCursorBehind('"routine": "backTurnRoutine"');
  await t
    .click('#je_openCalledRoutine')
    .expect(Selector('#w_ctl').hasClass('selectedInEdit')).ok()
    .expect(ClientFunction(() => getSelection().toString())()).eql('"backTurnRoutine"')
    .expect(widgetProperty('ctl', 'text')).eql('Not run');
  await setEditorState(null);
});

test('The shift command offsets the property the cursor was left on', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 200, y: 400, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    // both widgets share the x the command is about to shift, so the editor shows it as one value
    .expect(jsonEditorText()).contains('"x": 200');

  await putCursorBehind('"x": 200');
  await t
    .click('#je_multiShift')
    .typeText('#je_multiShift_Offset', '50', { replace: true })
    .click(Selector('#jeCommandOptions button').withExactText('Go'))
    .expect(widgetProperty('one', 'x')).eql(250)
    .expect(widgetProperty('two', 'x')).eql(250);
  await setEditorState(null);
});

test('The align command aligns the property the cursor was left on', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 400, y: 600, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    // the widgets differ in y, so the editor lists it per widget instead of showing a single value
    .expect(jsonEditorText()).contains('"y": {');

  await putCursorBehind('"y"');
  await t
    .click('#jeMultiAlign')
    .click(Selector('#jeCommandOptions button').withExactText('Go'))
    .expect(widgetProperty('one', 'y')).eql(200)
    .expect(widgetProperty('two', 'y')).eql(200)
    // aligning y leaves x alone - picking the wrong property up would move these
    .expect(widgetProperty('one', 'x')).eql(200)
    .expect(widgetProperty('two', 'x')).eql(400);
  await setEditorState(null);
});

// A selection that is dragged out of the editor reports its two ends in different nodes, so the
// offsets it gives are not a position in the JSON and must not replace the one the editor is at.
const selectOutOfEditor = ClientFunction(needle => {
  const editor = document.querySelector('#jeText');
  const position = editor.textContent.indexOf(needle) + needle.length;
  editor.focus();
  getSelection().setBaseAndExtent(editor.firstChild, position, document.querySelector('#jeCommands'), 0);
});

test('A command ignores a selection that reaches out of the editor', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 200, y: 400, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    .expect(jsonEditorText()).contains('"x": 200');

  await putCursorBehind('"x": 200');
  await selectOutOfEditor('"x": 200');
  await t
    .click('#je_multiShift')
    .typeText('#je_multiShift_Offset', '50', { replace: true })
    .click(Selector('#jeCommandOptions button').withExactText('Go'))
    .expect(widgetProperty('one', 'x')).eql(250)
    .expect(widgetProperty('two', 'x')).eql(250);
  await setEditorState(null);
});

// Applying a command rewrites the line the cursor sits on, so the editor has nothing to match that
// line by afterwards and used to drop the cursor - which sent the next command to the top of the
// JSON although the panel still offered the commands of the property the cursor came from.
test('A second command in a row still runs on the same line as the first', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 200, y: 400, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    .expect(jsonEditorText()).contains('"x": 200');

  await putCursorBehind('"x": 200');
  for(const expected of [ 250, 300 ])
    await t
      .click('#je_multiShift')
      .typeText('#je_multiShift_Offset', '50', { replace: true })
      .click(Selector('#jeCommandOptions button').withExactText('Go'))
      .expect(widgetProperty('one', 'x')).eql(expected)
      .expect(widgetProperty('two', 'x')).eql(expected);
  await setEditorState(null);
});

// A widget one of the option-bearing commands is aimed at can change while its dialog is open -
// another player moving it, a routine, a timer. The editor rebuilds its content for that, and
// restoring the cursor afterwards must not take the keyboard away from the dialog: the next
// keystroke would go into the JSON instead of into the field it was meant for.
const changeSelectedWidgetElsewhere = ClientFunction(() => widgets.get('one').set('y', 250));
const markedCommandLine = Selector('#jeTextHighlight .jeCommandLine');

test('A change to a selected widget leaves the keyboard in the command options', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 200, y: 400, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    .expect(jsonEditorText()).contains('"x": 200');

  await putCursorBehind('"x": 200');
  await t
    .click('#je_multiShift')
    .typeText('#je_multiShift_Offset', '5', { replace: true });

  await changeSelectedWidgetElsewhere();
  await t
    .expect(activeElementID()).eql('je_multiShift_Offset')
    // the marked line survives the recolorizing the change causes, so the dialog still shows what
    // it is about to act on
    .expect(markedCommandLine.textContent).contains('"x": 200')
    // the keystroke completes the offset instead of being typed into the JSON
    .pressKey('0')
    .expect(jsonEditorText()).contains('"x": 200')
    .click(Selector('#jeCommandOptions button').withExactText('Go'))
    .expect(widgetProperty('one', 'x')).eql(250)
    .expect(widgetProperty('two', 'x')).eql(250);
  await setEditorState(null);
});

// The list of commands scrolls, so options opening below a button near its bottom edge would have
// their Go and Cancel buttons cut off with nothing scrolling them into view.
const scrollCommandToBottom = ClientFunction(() => {
  const list = document.querySelector('#jeContextButtons');
  const button = document.querySelector('#je_multiShift');
  list.scrollTop = button.offsetTop + button.offsetHeight - list.clientHeight;
});
const optionsFitInList = ClientFunction(() => {
  const list = document.querySelector('#jeContextButtons').getBoundingClientRect();
  const options = document.querySelector('#jeCommandOptions').getBoundingClientRect();
  return options.top >= list.top - 1 && options.bottom <= list.bottom + 1;
});

test('The options of a command are visible even at the bottom of the command list', async t => {
  await t.resizeWindow(1280, 500);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 200, y: 400, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    .expect(jsonEditorText()).contains('"x": 200');

  await putCursorBehind('"x": 200');
  await scrollCommandToBottom();
  await t
    .click('#je_multiShift')
    .expect(optionsFitInList()).ok();
  await setEditorState(null);
});

// The options of a command open below the button that was clicked, so that the list of commands
// does not move away from under the pointer, and the line they will act on is marked - it is the
// remembered one, which shows no caret while the dialog holds the selection.
test('A command shows which button and which line it belongs to', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 200, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 200, y: 400, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  const shiftButton = Selector('#je_multiShift');
  const buttonTop = ClientFunction(() => document.querySelector('#je_multiShift').getBoundingClientRect().top);
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one', { modifiers: { ctrl: true } })
    .click('#w_two', { modifiers: { ctrl: true, shift: true } })
    .expect(jsonEditorText()).contains('"x": 200');

  await putCursorBehind('"x": 200');
  const positionBeforeClick = await buttonTop();
  await t
    .click(shiftButton)
    // the list of commands has to stay where it is, or the click that opens the options moves the
    // next command under the pointer
    .expect(buttonTop()).eql(positionBeforeClick)
    .expect(shiftButton.nextSibling(0).id).eql('jeCommandOptions')
    .expect(shiftButton.hasClass('jeCommandOwner')).ok()
    .expect(Selector('#jeCommandOptions b').textContent).eql('shift options:')
    .expect(Selector('#jeTextHighlight .jeCommandLine').textContent).contains('"x": 200');
  await setEditorState(null);
});

// What is in the widget buffer is written by whichever game it was copied out of, so pasting it
// into a game with different legacy modes asks first. The dialog it asks in hides every other
// overlay - including the one a sidebar module is opened into with shift+click - so answering it
// has to give that module back.
const setWidgetBuffer = ClientFunction(buffer => {
  if(buffer)
    localStorage.setItem('widgetBuffer', JSON.stringify(buffer));
  else
    localStorage.removeItem('widgetBuffer');
});

test('Pasting the widget buffer across legacy modes asks, and keeps the module it asks from', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    widget: { id: 'widget', type: 'basic', x: 200, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  // a holder that draws an image itself: what disableHolderImageWidget switches, so the mode can
  // reach these widgets and the difference is worth telling the user about
  await setWidgetBuffer({
    legacyModes: { disableHolderImageWidget: true },
    widgets: [ { id: 'legacyHolder', type: 'holder', image: '/i/box.svg', x: 100, y: 100 } ]
  });
  await setName(t);

  const toolboxButton = Selector('#editorSidebar button[icon=home_repair_service]');
  const moduleInOverlay = Selector('#editorModuleInOverlay');
  const confirmDialog = Selector('#confirmOverlay');

  await t
    .click('#editButton')
    .expect(propertiesModule.exists).ok()
    .click(toolboxButton, { modifiers: { shift: true } })
    .expect(moduleInOverlay.hasClass('active')).ok()
    .expect(moduleInOverlay.find('.legacyModeWarning').innerText).contains('Disable holder image support')
    .click(moduleInOverlay.find('#loadWidgetsFromBuffer'))
    .expect(confirmDialog.visible).ok()
    .expect(confirmDialog.innerText).contains('These widgets were saved in a game with different legacy modes')
    .click(confirmDialog.find('.buttons button').nth(1))
    .expect(Selector('#w_legacyHolder').exists).ok()
    // the panel the question was asked from is still open, and its sidebar button still says so
    .expect(Selector('#editorModuleOverlay').visible).ok()
    .expect(moduleInOverlay.hasClass('active')).ok()
    .expect(toolboxButton.hasClass('active')).ok();

  await setWidgetBuffer(null);
  await setEditorState(null);
});

test('Send feedback', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState();
  await ClientFunction(prepareClient)();
  await setName(t);
  await t
    .click('#statesButton')
    .click('#feedbackButton')
    .expect(Selector('#feedbackOverlay').visible).ok()
    .expect(Selector('#statesButton').hasClass('active')).notOk()
    .typeText('#feedbackOverlay textarea', 'TestCafe feedback test', { replace: true })
    .click('#feedbackOverlay button[icon=check]')
    .expect(Selector('#feedbackOverlay .feedbackThanks').visible).ok()
    // after the thanks message, the previously open overlay and its active tab come back
    .expect(Selector('#statesOverlay').visible).ok({ timeout: 5000 })
    .expect(Selector('#feedbackOverlay').visible).notOk()
    .expect(Selector('#statesButton').hasClass('active')).ok();
});

// A parent that names no widget in the room is refused for a single widget, and
// a selection of several of them is no different: writing it through would ask a
// parent that does not exist to take the widgets in, and the next edit would ask
// the same of the one they came from.
const jsonError = ClientFunction(() => {
  const error = document.querySelector('#jeCommands .error');
  return error ? error.textContent.trim() : '';
});
const faceCountOf = ClientFunction(id => document.querySelectorAll(`#w_${id} .cardFace`).length);
// the board coordinates of a band around the given widgets, wherever their holder put them
const bandAround = ClientFunction(ids => {
  const surface = document.querySelector('#topSurface').getBoundingClientRect();
  const scale = surface.width/1600;
  const boxes = ids.map(id => document.querySelector(`#w_${id}`).getBoundingClientRect());
  return {
    x1: (Math.min(...boxes.map(b=>b.left)) - surface.left)/scale - 10,
    y1: (Math.min(...boxes.map(b=>b.top)) - surface.top)/scale - 10,
    x2: (Math.max(...boxes.map(b=>b.right)) - surface.left)/scale + 10,
    y2: (Math.max(...boxes.map(b=>b.bottom)) - surface.top)/scale + 10
  };
});

test('A multi-widget selection is not given a parent that does not exist', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    holder: { id: 'holder', type: 'holder', x: 100, y: 100, width: 600, height: 400 },
    target: { id: 'target', type: 'holder', x: 800, y: 100, width: 300, height: 300 },
    one: { id: 'one', type: 'basic', parent: 'holder', x: 100, y: 200, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', parent: 'holder', x: 350, y: 200, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);
  await ClientFunction(() => {
    window.jsonEditErrors = [];
    window.addEventListener('error', event => window.jsonEditErrors.push(String(event.error || event.message)));
    // set() is not awaited anywhere in the editor, so a throw inside it arrives as a rejected promise
    window.addEventListener('unhandledrejection', event => window.jsonEditErrors.push(String(event.reason)));
  })();

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok();

  const band = await bandAround([ 'one', 'two' ]);
  await bandSelect(t, band.x1, band.y1, band.x2, band.y2);
  await t
    .expect(jsonEditorText()).contains('"widgets"');

  const selection = JSON.parse(await jsonEditorText());
  await t
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { parent: 'nope' }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Parent nope does not exist.')
    .expect(widgetProperty('one', 'parent')).eql('holder')
    .expect(widgetProperty('two', 'parent')).eql('holder')
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([])
    // with one parent per widget the message names the widget it belongs to
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { parent: { one: 'nope', two: 'holder' } }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Parent nope does not exist (widget "one").')
    // a key that names no selected widget makes the whole object the parent, which
    // is not an id either - naming a value as the missing one would be a guess
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { parent: { one: 'holder', twoo: 'holder' } }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Parent has to be a widget ID, or an object with one entry per selected widget.')
    // one key per widget but a value that is not an id points at that widget
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { parent: { one: 'holder', two: { holder: true } } }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Parent has to be a widget ID (widget "two").')
    // the commands that would fix it stay reachable while the message is up
    .expect(Selector('#jeContextButtons button').withText('enter new parent ID').exists).ok()
    // a parent that does exist still goes to every widget of the selection
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { parent: 'target' }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('')
    .expect(widgetProperty('one', 'parent')).eql('target')
    .expect(widgetProperty('two', 'parent')).eql('target');
  await setEditorState(null);
});

// The widgets array holds the search terms of the selection, so while it is
// being edited the parent values still belong to the widgets selected before.
const caretAfter = ClientFunction(needle => {
  const root = document.querySelector('#jeText');
  const index = root.textContent.indexOf(needle) + needle.length;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let seen = 0, node;
  while(node = walker.nextNode()) {
    if(seen + node.length >= index) {
      const range = document.createRange();
      range.setStart(node, index - seen);
      range.collapse(true);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return true;
    }
    seen += node.length;
  }
  return false;
});

test('Editing the widgets array of a selection with different parents works', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    container: { id: 'container', type: 'basic', x: 0, y: 0, width: 40, height: 40 },
    one: { id: 'one', type: 'basic', parent: 'container', x: 200, y: 300, width: 100, height: 100 },
    two: { id: 'two', type: 'basic', x: 500, y: 300, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok();

  const band = await bandAround([ 'one', 'two' ]);
  await bandSelect(t, band.x1, band.y1, band.x2, band.y2);
  await t
    .expect(jsonEditorText()).contains('"parent": {')
    .click('#jeText');

  await t.expect(caretAfter('"one')).ok();
  await t
    .pressKey('x')
    .expect(jsonError()).eql('')
    .expect(ClientFunction(() => JSON.parse(document.querySelector('#jeText').textContent))()).contains({ parent: null })
    .expect(widgetProperty('one', 'parent')).eql('container');
  await setEditorState(null);
});

// A parent that names no widget is refused by the editor, but a state that already
// contains one has to arrive somewhere the creator can find and fix it.
test('A widget whose parent does not exist is loaded into limbo', async t => {
  await t.resizeWindow(1280, 800);
  // the child comes before its parent so the load has to follow the chain instead of
  // relying on the order the widgets happen to be stored in
  await setRoomState({
    box: { id: 'box', type: 'basic', x: 100, y: 100, width: 600, height: 400 },
    child: { id: 'child', type: 'basic', parent: 'orphan', x: 10, y: 10, width: 50, height: 50 },
    orphan: { id: 'orphan', type: 'basic', parent: 'ghost', x: 700, y: 300, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#w_orphan').hasClass('limbo')).ok()
    // a widget below one in limbo comes along and keeps its own parent
    .expect(Selector('#w_child').exists).ok()
    .expect(Selector('#w_child').hasClass('limbo')).notOk()
    .expect(widgetProperty('child', 'parent')).eql('orphan');

  // giving it a real parent takes it out of limbo where it stands
  await ClientFunction(() => widgets.get('orphan').set('parent', 'box'))();
  await t
    .expect(Selector('#w_orphan').hasClass('limbo')).notOk()
    .expect(widgetProperty('orphan', 'parent')).eql('box')
    .expect(ClientFunction(() => widgets.get('orphan').get('x'))()).eql(600);
});

// A widget a delta could not add waits for its parent for as long as the room stands.
// The state that arrives on a reconnect or a load describes another room, in which it
// may well be there - so what is left waiting has to go with the room it waited in.
const widgetNodeCount = ClientFunction(id => document.querySelectorAll(`[id="w_${id}"]`).length);
test('A widget a delta left waiting is not added a second time by a state', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    box: { id: 'box', type: 'basic', x: 100, y: 100, width: 600, height: 400 }
  });
  await ClientFunction(prepareClient)();
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorSidebar').exists).ok();

  // the delta another client sends after deleting the parent this one still has
  await ClientFunction(() => sendRawDelta({ s: { orphan: { id: 'orphan', type: 'basic', parent: 'ghost', x: 700, y: 300, width: 100, height: 100 } } }))();
  await t.expect(widgetNodeCount('orphan')).eql(0);

  await setRoomState({
    box: { id: 'box', type: 'basic', x: 100, y: 100, width: 600, height: 400 },
    orphan: { id: 'orphan', type: 'basic', parent: 'ghost', x: 700, y: 300, width: 100, height: 100 }
  });
  await t
    .expect(Selector('#w_orphan').hasClass('limbo')).ok()
    .expect(widgetNodeCount('orphan')).eql(1);

  // and a state that healed the room leaves nothing of it behind
  await setRoomState({
    box: { id: 'box', type: 'basic', x: 100, y: 100, width: 600, height: 400 }
  });
  await t
    .expect(widgetNodeCount('orphan')).eql(0)
    .expect(Selector('#w_box').exists).ok();
});

// A deck that names no widget throws while the card builds its DOM, and unlike a bad
// parent it is written out before that happens - so the card is gone on the next load.
test('A multi-widget selection is not given a deck that does not exist', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    deck: { id: 'deck', type: 'deck', parent: 'holder', cardTypes: { a: {} }, faceTemplates: [ { objects: [] } ] },
    holder: { id: 'holder', type: 'holder', x: 100, y: 100, width: 600, height: 400 },
    one: { id: 'one', type: 'card', deck: 'deck', cardType: 'a', parent: 'holder', x: 100, y: 200 },
    two: { id: 'two', type: 'card', deck: 'deck', cardType: 'a', parent: 'holder', x: 350, y: 200 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);
  await ClientFunction(() => {
    window.jsonEditErrors = [];
    window.addEventListener('error', event => window.jsonEditErrors.push(String(event.error || event.message)));
    window.addEventListener('unhandledrejection', event => window.jsonEditErrors.push(String(event.reason)));
  })();

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok();

  const band = await bandAround([ 'one', 'two' ]);
  await bandSelect(t, band.x1, band.y1, band.x2, band.y2);
  await t
    .expect(jsonEditorText()).contains('"widgets"');

  const selection = JSON.parse(await jsonEditorText());
  await t
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { deck: 'nope' }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Deck nope does not exist.')
    .expect(widgetProperty('one', 'deck')).eql('deck')
    .expect(widgetProperty('two', 'deck')).eql('deck')
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([])
    // a widget that exists but is no deck cannot hold cards either
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { deck: 'holder' }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql(`Given widget holder is not a deck or doesn't define cardTypes.`)
    .expect(widgetProperty('one', 'deck')).eql('deck')
    .expect(widgetProperty('two', 'deck')).eql('deck')
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([]);

  // deleting the deck leaves the card without one, which the next load drops just the same
  await t
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { deck: null }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Deck null does not exist.')
    .expect(widgetProperty('one', 'deck')).eql('deck')
    .expect(widgetProperty('two', 'deck')).eql('deck');

  // a command that applies its own change instead of leaving that to the editor does not
  // get to hand the state over either
  await t
    .typeText('#jeText', JSON.stringify(Object.assign({}, selection, { deck: 'nope', icon: { name: 'star' } }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Deck nope does not exist.');
  await putCursorBehind('"star"');
  await t
    .click('#je_iconToString')
    .expect(jsonEditorText()).contains('"icon": "star"')
    .expect(jsonError()).eql('Deck nope does not exist.')
    .expect(widgetProperty('one', 'deck')).eql('deck')
    .expect(widgetProperty('two', 'deck')).eql('deck')
    .expect(widgetProperty('one', 'icon')).notOk()
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([]);

  // a routine reaches the same property without going through the editor, so the card
  // has to survive it there too - without faces until it names a deck again
  await ClientFunction(() => widgets.get('one').set('deck', 'nope'))();
  await t
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([])
    .expect(Selector('#w_one').exists).ok()
    .expect(faceCountOf('one')).eql(0);
  // a widget that is no deck cannot give the card faces either, and says so instead
  // of throwing where the deck it came from is already gone
  await ClientFunction(() => widgets.get('one').set('deck', 'holder'))();
  await t
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([])
    .expect(Selector('#w_one').exists).ok()
    .expect(faceCountOf('one')).eql(0);
  await ClientFunction(() => widgets.get('one').set('deck', 'deck'))();
  await t
    .expect(ClientFunction(() => window.jsonEditErrors)()).eql([])
    .expect(faceCountOf('one')).eql(1);
  await setEditorState(null);
});

// The message says the state cannot be handed to the room yet, not that the editor is
// out of order - the commands that write the property the message asks for keep working.
test('The context commands still insert while a semantic error is shown', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    holder: { id: 'holder', type: 'holder', x: 100, y: 100, width: 600, height: 400 },
    one: { id: 'one', type: 'basic', parent: 'holder', x: 100, y: 200, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState({ modules: { JSON: 'editorModuleTopLeft' } });
  await setName(t);

  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .click('#w_one')
    .expect(jsonEditorText()).contains('"id": "one"');

  const state = JSON.parse(await jsonEditorText());
  await t
    .typeText('#jeText', JSON.stringify(Object.assign({}, state, { parent: 'nope' }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('Parent nope does not exist.')
    .expect(Selector('#widget_basic_layer').exists).ok()
    .click('#widget_basic_layer')
    .expect(jsonEditorText()).contains('"layer"')
    // the room only takes it once the parent names a widget again
    .expect(widgetProperty('one', 'parent')).eql('holder')
    .expect(widgetProperty('one', 'layer')).eql(1);

  const inserted = JSON.parse(await jsonEditorText());
  inserted.layer = 2;
  await t
    .typeText('#jeText', JSON.stringify(Object.assign({}, inserted, { parent: 'holder' }), null, '  '), { replace: true, paste: true })
    .pressKey('end')
    .expect(jsonError()).eql('')
    .expect(widgetProperty('one', 'layer')).eql(2);
  await setEditorState(null);
});

// A recording is opened through a file picker, which a test cannot drive - so the file is handed to
// loadTraceFile() the way the picker hands it over. Everything downstream of the picker is the same.
const loadTrace = ClientFunction(content => loadTraceFile({ name: 'testcafe.trace', content }).then(_=>'', e=>e.message));

// A recording as the server writes it: one JSON record per line, each followed by a comma, and the
// array closed only when the room unloads - so a file taken while the room is still open has none.
function traceFile(records, roomUnloaded) {
  return `[\n${records.map(record=>`  ${JSON.stringify(record)}`).join(',\n')}${roomUnloaded ? '\n]' : ',\n'}`;
}

// Two widgets that turn their own text on click, and a delta that removes one of them.
function traceRecords(meta) {
  const recorded = (id, x) => ({ id, type: 'basic', x, y: 200, width: 100, height: 100, text: 'One', clickRoutine: [ { func: 'SET', collection: 'thisButton', property: 'text', value: 'CLICKED' } ] });
  return [
    { source: 'init', servertime: 1000, initialState: { _meta: { version: meta.version, deltaID: 0, gameSettings: {} }, recA: recorded('recA', 200), recB: recorded('recB', 400) } },
    { source: 'broadcast', func: 'delta', servertime: 11000, args: { s: { recB: null }, c: 'Bob removed recB' } }
  ];
}

test('A recorded trace opens in the editor and replays without changing what it shows', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 100, y: 100, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const records = traceRecords(await getMeta());
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();
  // the file of a room that is still open ends in a comma instead of ']', which is the usual way to
  // get hold of a recording - it opens like any other
  await t.expect(await loadTrace(traceFile(records, false))).eql('');

  await t
    // the recording docks into the JSON module, whichever module edit mode was showing
    .expect(Selector('#editorModuleTopLeft.data_object').exists).ok()
    .expect(Selector('body.trace').exists).ok()
    .expect(Selector('#traceUI').visible).ok()
    .expect(Selector('#traceClose').visible).ok()
    .expect(Selector('#traceInput').clientWidth).gt(100)
    .expect(Selector('#traceSummary').textContent).eql('record 0 / 1')
    .expect(Selector('#w_recA').exists).ok()
    .expect(Selector('#w_recB').exists).ok()
    // the deltas are applied on top of the state the recording opened with
    .click('#je_traceNextDelta')
    .expect(Selector('#traceSummary').textContent).eql('record 1 / 1')
    .expect(Selector('#w_recB').exists).notOk()
    .expect(Selector('#traceDetail').textContent).contains('Bob removed recB');

  // A recording is a playback with no server behind it, so the game must not run in it - not even
  // once the editor has been closed, which is the natural thing to do to see the whole board.
  await t.click('#editorSidebar button[icon=data_object]');
  await ClientFunction(() => toggleEditMode())();
  await t
    .expect(Selector('body.edit').exists).notOk()
    .click('#w_recA')
    .expect(widgetProperty('recA', 'text')).eql('One')
    .expect(Selector('body.trace').exists).ok();
  await setEditorState(null);
});

test('A file that is no recording is rejected without dropping the recording that is open', async t => {
  await t.resizeWindow(1280, 800);
  await setRoomState({
    one: { id: 'one', type: 'basic', x: 100, y: 100, width: 100, height: 100 }
  });
  await ClientFunction(prepareClient)();
  await setEditorState(null);
  await setName(t);

  const records = traceRecords(await getMeta());
  await t
    .click('#editButton')
    .expect(Selector('#editorModuleTopLeft.tune').exists).ok();
  await t.expect(await loadTrace(traceFile(records, true))).eql('');

  // a file that is not JSON at all is a different problem from a JSON file that is no recording
  await t.expect(await loadTrace('not json at all')).contains('could not be read');
  await t.expect(await loadTrace('[ { "id": "one" } ]')).eql('testcafe.trace is not a VirtualTabletop trace recording.');
  await t
    // and neither of them takes the recording that is open away
    .expect(Selector('#traceSummary').textContent).eql('record 0 / 1')
    .expect(Selector('#w_recA').exists).ok();
  await setEditorState(null);
});
