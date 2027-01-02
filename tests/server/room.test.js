import fs from 'fs';
import os from 'os';
import path from 'path';
import * as fflate from 'fflate';
import { jest } from '@jest/globals'; // the ES module build has no globals of its own

import Room from '../../server/room.mjs';
import Config from '../../server/config.mjs';
import Statistics from '../../server/statistics.mjs';
import { VERSION } from '../../server/fileupdater.mjs';

let directory = null;
let source = null;
let saveDirectory = null;

const moveFile = (from, to)=>Room.prototype.moveFile.call(null, from, to);

const player = { name: 'Player' };

// a room that keeps its games in the temporary directory and talks to nobody
function roomWithStates(states) {
  const room = Object.create(Room.prototype);
  room.state = { _meta: { states } };
  room.variantFilename = (stateID, variantID)=>path.join(directory, `${stateID}-${variantID}.json`);
  room.sendMetaUpdate = ()=>{};
  return room;
}

// a room that loads the given games from a file in the temporary directory, like a real room load
function roomLoadingStates(states) {
  const room = roomWithStates({});
  room.id = 'room';
  room.roomFilename = ()=>path.join(directory, 'room.json');
  room.getPublicLibraryGames = ()=>({});
  room.broadcast = ()=>{};
  fs.writeFileSync(room.roomFilename(), JSON.stringify({ _meta: { version: VERSION, metaVersion: 2, players: {}, starred: {}, states } }));
  return room;
}

// a room that applies deltas and talks to nobody
function roomReceivingDeltas(state) {
  const room = Object.create(Room.prototype);
  room.state = state;
  room.deltaID = 0;
  room.broadcast = ()=>{};
  return room;
}

// a room that traces into the temporary directory and talks to nobody
function tracingRoom(meta) {
  const room = Object.create(Room.prototype);
  room.id = 'room';
  room.deltaID = 0;
  room.players = [];
  room.state = { _meta: meta };
  return room;
}

function readTraceFile() {
  const files = fs.readdirSync(directory).filter(f=>f.match(/\.trace$/));
  expect(files.length).toEqual(1);
  return JSON.parse(fs.readFileSync(path.join(directory, files[0]), 'utf8'));
}

function writeVariantFiles(stateID, count) {
  for(let i=0; i<count; ++i)
    fs.writeFileSync(path.join(directory, `${stateID}-${i}.json`), `{"variant":${i}}`);
}

// a zip of the given files, the way an uploaded game file reaches addState
function gameFile(files) {
  const entries = {};
  for(const [ filename, content ] of Object.entries(files))
    entries[filename] = fflate.strToU8(typeof content == 'string' ? content : JSON.stringify(content));
  return Buffer.from(fflate.zipSync(entries));
}

beforeEach(function() {
  directory = fs.mkdtempSync(path.join(os.tmpdir(), 'vtt-room-'));
  source = path.join(directory, '0.json');
  fs.writeFileSync(source, '{"a":1}');
  saveDirectory = process.env.VTT_SAVE_DIR;
  process.env.VTT_SAVE_DIR = directory;
});

afterEach(function() {
  if(saveDirectory === undefined)
    delete process.env.VTT_SAVE_DIR;
  else
    process.env.VTT_SAVE_DIR = saveDirectory;
  fs.rmSync(directory, { recursive: true, force: true });
});

describe('server/room.mjs', function() {
  describe('moving starred public-library games', function() {
    let oldConfig, oldStatistics;
    let rooms;

    beforeEach(function() {
      oldConfig = Config.config;
      oldStatistics = Statistics.data;
      Config.config = { ...oldConfig, allowPublicLibraryEdits: true,
        directories: { ...oldConfig.directories, library: path.join(directory, 'library') },
        libraries: { Games: 'games', 'In Development': 'development' }
      };
      Statistics.data = { starsPerState: { 'games/Game': 2 }, timePerState: { 'games/Game': { 2: 15 } } };
      jest.spyOn(Statistics, 'writeToFilesystem').mockImplementation(()=>{});
      const gameDirectory = path.join(directory, 'library/games/Game');
      fs.mkdirSync(gameDirectory, { recursive: true });
      fs.writeFileSync(path.join(gameDirectory, '0.json'), JSON.stringify({ _meta: { version: VERSION, info: { name: 'Game' } } }));
      delete Room.publicLibrary;
      rooms = [];
    });

    afterEach(function() {
      Config.config = oldConfig;
      Statistics.data = oldStatistics;
      jest.restoreAllMocks();
      delete Room.publicLibrary;
    });

    function openRoom(starred) {
      const room = roomWithStates({});
      room.state._meta.starred = { ...starred };
      room.publicLibraryUpdatedCallback = (...args)=>rooms.forEach(r=>r.reloadPublicLibraryGames(...args));
      rooms.push(room);
      room.reloadPublicLibraryGames();
      return room;
    }

    function move(room, library, category) {
      const id = Object.keys(room.state._meta.states)[0];
      room.moveStateWithinPublicLibrary(player, { id, newLibrary: library, newCategory: category });
    }

    test('keeps stars in every open room and preserves popularity', function() {
      const editor = openRoom({ 'games/Game': 1 });
      const other = openRoom({ 'games/Game': true, 'games/Other': 1 });
      const unstarred = openRoom({});

      move(editor, 'development', 'In Development');

      expect(editor.state._meta.starred).toEqual({ 'development/Game': 1 });
      expect(other.state._meta.starred).toEqual({ 'development/Game': true, 'games/Other': 1 });
      expect(unstarred.state._meta.starred).toEqual({});
      expect(Object.values(other.state._meta.states)[0].stars).toBe(2);
      expect(Statistics.data.starsPerState).toEqual({ 'development/Game': 2 });
      expect(Statistics.data.timePerState).toEqual({ 'development/Game': { 2: 15 } });
    });

    test('keeps another starred room autosaving and saving the active game after a move', async function() {
      const editor = openRoom({});
      const other = openRoom({ 'games/Game': 1 });
      other.players = [ player ];
      other.deltaID = 1;
      other.lastStatisticsDeltaID = 0;
      other.roomFilename = ()=>path.join(directory, 'active-room.json');
      other.state._meta.activeState = { stateID: 'PL:games:Game', variantID: 0 };
      other.state.widget = { id: 'widget', type: 'basic', x: 100 };

      move(editor, 'development', 'In Development');

      expect(other.state._meta.activeState.stateID).toBe('PL:development:Game');
      expect(other.state._meta.starred).toEqual({ 'development/Game': 1 });
      other.updateTimeStatistics();
      expect(Statistics.data.timePerState).toEqual({ 'development/Game': { 1: 1, 2: 15 } });
      expect(other.lastStatisticsDeltaID).toBe(other.deltaID);
      await other.writeToFilesystemAsync();
      const autosave = JSON.parse(fs.readFileSync(other.roomFilename()));
      expect(autosave._meta.activeState.stateID).toBe('PL:development:Game');
      expect(autosave.widget.x).toBe(100);

      other.saveState(player, 'Player', false);
      const savedID = other.state._meta.activeState.saveStateID;
      expect(other.state._meta.states[savedID].saveState).toBe('PL:development:Game');
      expect(JSON.parse(fs.readFileSync(other.variantFilename(savedID, 0))).widget.x).toBe(100);
    });

    test('migrates an offline room on load and persists its progress', async function() {
      const offline = roomLoadingStates({});
      const saved = JSON.parse(fs.readFileSync(offline.roomFilename()));
      saved._meta.starred = { 'games/Game': 1 };
      fs.writeFileSync(offline.roomFilename(), JSON.stringify(saved));
      move(openRoom({}), 'development', 'In Development');

      await offline.load();
      expect(offline.state._meta.starred).toEqual({ 'development/Game': 1 });
      offline.writeToFilesystem();
      expect(JSON.parse(fs.readFileSync(offline.roomFilename()))._meta.publicLibraryMoveIndex).toBe(1);
      delete offline.state._meta.starred['development/Game'];
      offline.writeToFilesystem();
      await offline.load();
      expect(offline.state._meta.starred).toEqual({});
    });

    test('supports repeated moves and never restores a removed star', function() {
      const room = openRoom({ 'games/Game': 1 });
      move(room, 'development', 'In Development');
      delete room.state._meta.starred['development/Game'];
      move(room, 'games', 'Games');
      expect(room.state._meta.starred).toEqual({});

      const offline = openRoom({ 'games/Game': 1 });
      expect(offline.state._meta.starred).toEqual({ 'games/Game': 1 });
      move(room, 'development', 'In Development');
      expect(offline.state._meta.starred).toEqual({ 'development/Game': 1 });
    });

    test('leaves stars and statistics alone when a move fails or is a no-op', function() {
      const room = openRoom({ 'games/Game': 1 });
      move(room, 'games', 'Games');
      fs.mkdirSync(path.join(directory, 'library/development/Game'), { recursive: true });
      fs.writeFileSync(path.join(directory, 'library/development/Game/occupied'), 'occupied');
      expect(()=>move(room, 'development', 'In Development')).toThrow();
      expect(room.state._meta.starred).toEqual({ 'games/Game': 1 });
      expect(Statistics.data.publicLibraryMoves).toBeUndefined();
      expect(Statistics.writeToFilesystem).not.toHaveBeenCalled();
    });
  });

  describe('public library game discovery', function() {
    let config, publicLibrary;

    beforeEach(function() {
      config = Config.config;
      publicLibrary = Room.publicLibrary;
      Config.config = { ...config, libraries: { Published: 'games', 'In Development': 'dev', Unused: 'unused' }, directories: { ...config.directories, library: directory } };
      delete Room.publicLibrary;
    });

    afterEach(function() {
      Config.config = config;
      Room.publicLibrary = publicLibrary;
    });

    test.each([ 'games', 'dev', 'unused' ])('keeps differently named variants in one %s game entry', function(library) {
      const gameDirectory = path.join(directory, library, 'Game');
      fs.mkdirSync(gameDirectory, { recursive: true });
      for(const [ variant, name ] of [ 'Game', 'Game (alternate)' ].entries())
        fs.writeFileSync(path.join(gameDirectory, `${variant}.json`), JSON.stringify({ _meta: { info: { name, variant: String(variant) } } }));

      const room = Object.create(Room.prototype);
      const games = room.getPublicLibraryGames();
      const id = `PL:${library}:Game`;

      expect(Object.keys(games)).toEqual([ id ]);
      expect(games[id].name).toEqual('Game');
      expect(games[id].publicLibrary).toEqual(`${library}/Game`);
      expect(games[id].variants.map(v=>v.variant)).toEqual([ '0', '1' ]);
      for(let variant=0; variant<2; ++variant)
        expect(room.variantFilename(id, variant)).toEqual(path.join(gameDirectory, `${variant}.json`));
      expect(room.getPublicLibraryGames()).toBe(games);
    });

    test('ignores JSON files that are not numbered variants', function() {
      const gameDirectory = path.join(directory, 'dev/Game');
      fs.mkdirSync(gameDirectory, { recursive: true });
      for(const [ file, name ] of [ [ '0.json', 'Game' ], [ 'backup.json', 'Game (backup)' ], [ 'oldjson', 'Game (old)' ] ])
        fs.writeFileSync(path.join(gameDirectory, file), JSON.stringify({ _meta: { info: { name } } }));

      const room = Object.create(Room.prototype);
      const games = room.getPublicLibraryGames();

      expect(Object.keys(games)).toEqual([ 'PL:dev:Game' ]);
      expect(Object.keys(games['PL:dev:Game'].variants)).toEqual([ '0' ]);
    });
  });

  describe('moving public library games', function() {
    let config, publicLibrary, publicLibraryAssets, statistics, rooms;

    beforeEach(function() {
      config = Config.config;
      statistics = Statistics.data;
      Statistics.data = { starsPerState: {}, timePerState: {} };
      jest.spyOn(Statistics, 'writeToFilesystem').mockImplementation(()=>{});
      publicLibrary = Room.publicLibrary;
      publicLibraryAssets = Config.publicLibraryAssets;
      Config.config = { ...config, allowPublicLibraryEdits: true, libraries: { First: 'first', Second: 'second' }, directories: { ...config.directories, library: directory } };
      delete Room.publicLibrary;
      delete Config.publicLibraryAssets;

      fs.mkdirSync(path.join(directory, 'first/Game/assets'), { recursive: true });
      fs.writeFileSync(path.join(directory, 'first/Game/assets/123_5'), 'image');
      for(let variant=0; variant<2; ++variant)
        fs.writeFileSync(path.join(directory, `first/Game/${variant}.json`), JSON.stringify({ _meta: { info: { name: 'Game', variant: String(variant) } }, image: '/assets/123_5' }));

      rooms = [ 0, 1 ].map(i=>{
        const room = Object.create(Room.prototype);
        room.id = `move-${i}`;
        room.state = { _meta: { states: { ...room.getPublicLibraryGames() } } };
        room.sendMetaUpdate = jest.fn();
        room.publicLibraryUpdatedCallback = (...args)=>rooms.forEach(r=>r.reloadPublicLibraryGames(...args));
        return room;
      });
    });

    afterEach(function() {
      Config.config = config;
      Statistics.data = statistics;
      jest.restoreAllMocks();
      Room.publicLibrary = publicLibrary;
      Config.publicLibraryAssets = publicLibraryAssets;
    });

    test('keeps cached assets and variants available in every room after moving and moving back', function() {
      expect(Config.resolveAsset('123_5')).toEqual(path.join(directory, 'first/Game/assets/123_5'));

      for(const [ from, to, category ] of [ [ 'first', 'second', 'Second' ], [ 'second', 'first', 'First' ] ]) {
        rooms[0].moveStateWithinPublicLibrary(player, { id: `PL:${from}:Game`, newLibrary: to, newCategory: category });

        const asset = Config.resolveAsset('123_5');
        expect(asset).toEqual(path.join(directory, `${to}/Game/assets/123_5`));
        expect(fs.readFileSync(asset, 'utf8')).toEqual('image');
        expect(fs.existsSync(path.join(directory, `${from}/Game`))).toBe(false);
        for(const room of rooms) {
          expect(room.state._meta.states[`PL:${from}:Game`]).toBeUndefined();
          expect(room.state._meta.states[`PL:${to}:Game`].publicLibraryCategory).toEqual(category);
          expect(room.sendMetaUpdate).toHaveBeenCalled();
          for(let variant=0; variant<2; ++variant) {
            const filename = room.variantFilename(`PL:${to}:Game`, variant);
            expect(filename).toEqual(path.join(directory, `${to}/Game/${variant}.json`));
            expect(JSON.parse(fs.readFileSync(filename))._meta.info.variant).toEqual(String(variant));
          }
        }
      }
    });

    test('keeps active games, saves and library links usable after moving and moving back', async function() {
      const updateStatistics = jest.spyOn(Statistics, 'updateTimeStatistics').mockImplementation(()=>{});
      try {
        fs.mkdirSync(path.join(directory, 'rooms'));
        fs.mkdirSync(path.join(directory, 'states'));
        for(const [ i, room ] of rooms.entries()) {
          room.players = [ player ];
          room.deltaID = 1;
          room.lastStatisticsDeltaID = 0;
          room.state._meta.activeState = { stateID: 'PL:first:Game', variantID: i };
          if(i == 1)
            room.state._meta.activeState.linkStateID = 'PL:first:Game';
          room.state.widget = { id: 'widget', type: 'basic', x: 100 };
          room.state._meta.states.link = { name: 'Link', variants: [ { plStateID: 'PL:first:Game', plVariantID: i } ] };
        }

        for(const [ from, to, category ] of [ [ 'first', 'second', 'Second' ], [ 'second', 'first', 'First' ] ]) {
          rooms[0].moveStateWithinPublicLibrary(player, { id: `PL:${from}:Game`, newLibrary: to, newCategory: category });

          for(const [ i, room ] of rooms.entries()) {
            expect(room.state._meta.activeState.stateID).toEqual(`PL:${to}:Game`);
            expect(room.state._meta.activeState.variantID).toEqual(i);
            if(i == 1)
              expect(room.state._meta.activeState.linkStateID).toEqual(`PL:${to}:Game`);
            expect(room.state._meta.states.link.variants[0].plStateID).toEqual(`PL:${to}:Game`);
            if(room.state._meta.activeState.saveStateID)
              expect(room.state._meta.states[room.state._meta.activeState.saveStateID].saveState).toEqual(`PL:${to}:Game`);

            room.updateTimeStatistics();
            expect(updateStatistics).toHaveBeenLastCalledWith(`${to}/Game`, 1);
            expect(room.lastStatisticsDeltaID).toEqual(room.deltaID);
            await room.writeToFilesystemAsync();
            const autosave = JSON.parse(fs.readFileSync(room.roomFilename()));
            expect(autosave._meta.activeState.stateID).toEqual(`PL:${to}:Game`);
            expect(autosave.widget.x).toEqual(100);

            room.saveState(player, 'Player', false);
            const savedID = room.state._meta.activeState.saveStateID;
            expect(room.state._meta.states[savedID].saveState).toEqual(`PL:${to}:Game`);
            expect(room.state._meta.states[savedID].saveVariant).toEqual(i);
            if(i == 1)
              expect(room.state._meta.states[savedID].saveLinkState).toEqual(`PL:${to}:Game`);
            expect(JSON.parse(fs.readFileSync(room.variantFilename(savedID, 0))).widget.x).toEqual(100);
            ++room.deltaID;
          }
        }
      } finally {
        updateStatistics.mockRestore();
      }
    });
  });

  describe('public library stars', function() {
    let statistics;

    beforeEach(function() {
      statistics = Statistics.data;
      Statistics.data = { starsPerState: {}, timePerState: {} };
    });

    afterEach(function() {
      Statistics.data = statistics;
    });

    test.each([ [ 12, 12 ], [ '12', 12 ], [ 0, 0 ], [ '0', 0 ], [ undefined, 0 ], [ '1-11-11', 0 ], [ 'Infinity', 0 ] ])('lists a numeric star count for %p', function(savedStars, expectedStars) {
      Statistics.data.starsPerState['games/Game'] = savedStars;
      const states = { game: { publicLibrary: 'games/Game' } };

      Statistics.updateDataInsideStates(states);

      expect(states.game.stars).toBe(expectedStars);
    });

    test.each([ [ '12', 12 ], [ undefined, 0 ], [ '1-11-11', 0 ] ])('star and unstar use the statistics count %p for every matching tile', function(savedStars, expectedStars) {
      Statistics.data.starsPerState['games/Game'] = savedStars;
      const states = {
        game: { publicLibrary: 'games/Game', stars: '1-11-11' },
        copy: { publicLibrary: 'games/Game', stars: '99' },
        other: { publicLibrary: 'games/Other', stars: 3 }
      };
      const room = roomWithStates(states);
      room.state._meta.starred = {};

      room.toggleStateStar(player, 'games/Game');

      expect(Statistics.data.starsPerState['games/Game']).toBe(expectedStars + 1);
      expect(states.game.stars).toBe(expectedStars + 1);
      expect(states.copy.stars).toBe(expectedStars + 1);
      expect(room.state._meta.starred['games/Game']).toBe(1);

      room.toggleStateStar(player, 'games/Game');

      expect(Statistics.data.starsPerState['games/Game']).toBe(expectedStars);
      expect(states.game.stars).toBe(expectedStars);
      expect(states.copy.stars).toBe(expectedStars);
      expect(states.other.stars).toBe(3);
      expect(room.state._meta.starred['games/Game']).toBeUndefined();
    });
  });

  test('moveFile moves a file to its new name', function() {
    moveFile(source, path.join(directory, '1.json'));
    expect(fs.readdirSync(directory)).toEqual([ '1.json' ]);
    expect(fs.readFileSync(path.join(directory, '1.json'), 'utf8')).toEqual('{"a":1}');
  });

  test('moveFile keeps the file when source and target are the same', function() {
    moveFile(source, source);
    expect(fs.readFileSync(source, 'utf8')).toEqual('{"a":1}');
  });

  test('editState removes the game when its last variant is deleted', function() {
    const states = { game: { name: 'Game', variants: [ {} ] } };
    const room = roomWithStates(states);
    writeVariantFiles('game', 1);

    room.editState(player, 'game', states.game, [], [ { operation: 'delete', variantID: 0 } ]);

    expect(states.game).toBeUndefined();
    expect(fs.existsSync(path.join(directory, 'game-0.json'))).toBe(false);
  });

  test('editState keeps the game when a variant is left', function() {
    const states = { game: { name: 'Game', variants: [ {}, {} ] } };
    const room = roomWithStates(states);
    writeVariantFiles('game', 2);

    room.editState(player, 'game', states.game, [ {} ], [ { operation: 'delete', variantID: 0 } ]);

    expect(states.game.variants.length).toEqual(1);
    expect(fs.readFileSync(path.join(directory, 'game-0.json'), 'utf8')).toEqual('{"variant":1}');
  });

  test('removeInvalidPublicLibraryLinks removes a game whose links are all gone', function() {
    const states = {
      'PL:games/Alive': { name: 'Alive', variants: [ {} ] },
      linksOnly:        { name: 'Links', variants: [ { plStateID: 'PL:games/Gone', plVariantID: 0 } ] },
      mixed:            { name: 'Mixed', variants: [ { plStateID: 'PL:games/Alive', plVariantID: 0 }, { plStateID: 'PL:games/Gone', plVariantID: 0 } ] }
    };
    const room = roomWithStates(states);

    room.removeInvalidPublicLibraryLinks();

    expect(states.linksOnly).toBeUndefined();
    expect(states.mixed.variants.length).toEqual(1);
    expect(states['PL:games/Alive']).toBeDefined();
  });

  test('removeInvalidPublicLibraryLinks removes several dead links and keeps the surviving variant', function() {
    const states = {
      'PL:games/Alive': { name: 'Alive', variants: [ {} ] },
      several:          { name: 'Several', variants: [ { plStateID: 'PL:games/Gone', plVariantID: 0 }, { plStateID: 'PL:games/AlsoGone', plVariantID: 0 }, {} ] }
    };
    const room = roomWithStates(states);
    writeVariantFiles('several', 3);

    room.removeInvalidPublicLibraryLinks();

    expect(states.several.variants).toEqual([ {} ]);
    expect(fs.readFileSync(path.join(directory, 'several-0.json'), 'utf8')).toEqual('{"variant":2}');
  });

  test('load repairs games with dead public library links and games without variants', async function() {
    const room = roomLoadingStates({
      mixed:     { name: 'Mixed', variants: [ { plStateID: 'PL:games/Gone', plVariantID: 0 }, { plStateID: 'PL:games/AlsoGone', plVariantID: 0 }, {} ] },
      linksOnly: { name: 'Links', variants: [ { plStateID: 'PL:games/Gone', plVariantID: 0 } ] },
      empty:     { name: 'Empty', variants: [] },
      filled:    { name: 'Filled', variants: [ {} ] }
    });
    writeVariantFiles('mixed', 3);

    await room.load();

    expect(room.state._meta.states.mixed.variants).toEqual([ {} ]);
    expect(fs.readFileSync(path.join(directory, 'mixed-0.json'), 'utf8')).toEqual('{"variant":2}');
    expect(room.state._meta.states.linksOnly).toBeUndefined();
    expect(room.state._meta.states.empty).toBeUndefined();
    expect(room.state._meta.states.filled).toBeDefined();
  });

  test('removeStatesWithoutVariants removes games that have no variant left', function() {
    const states = {
      empty:            { name: 'Empty', variants: [] },
      filled:           { name: 'Filled', variants: [ {} ] },
      'PL:games/Empty': { name: 'Library', variants: [] }
    };
    const room = roomWithStates(states);

    room.removeStatesWithoutVariants();

    expect(states.empty).toBeUndefined();
    expect(states.filled).toBeDefined();
    expect(states['PL:games/Empty']).toBeDefined();
  });

  // the tile the client shows while the file is uploading is named after the file the same way,
  // so a game that is named after its file here must not rename itself once this answers
  test('addState names a game after its file without the extension', async function() {
    const room = roomWithStates({});
    const noMeta = { '0.json': { _meta: { version: 8 } } };

    await room.addState('a', 'file', gameFile(noMeta), 'My Game.vtt');
    await room.addState('b', 'file', gameFile(noMeta), 'My Game.VTTS');
    await room.addState('c', 'file', gameFile(noMeta), 'My Game v1.2.vtt');
    await room.addState('d', 'file', gameFile(noMeta), 'My Game.data');

    expect(Object.values(room.state._meta.states).map(state=>state.name)).toEqual([ 'My Game', 'My Game', 'My Game v1.2', 'My Game.data' ]);
  });

  // metadata written by hand or by another tool can hold anything, and assigning something that
  // is not an object into the game spreads it in one property per character or element
  test('addState reads the metadata of a variant only when it is an object', async function() {
    const room = roomWithStates({});

    await room.addState('a', 'file', gameFile({ '0.json': { _meta: { version: 8, info: 'bad metadata' } } }), 'Odd.vtt');
    await room.addState('b', 'file', gameFile({ '0.json': { _meta: { version: 8, info: [ 'bad', 'metadata' ] } } }), 'Odd.vtt');
    await room.addState('c', 'file', gameFile({ '0.json': { _meta: { version: 8, info: { name: 'Good', variant: 'Advanced' } } } }), 'Odd.vtt');

    expect(room.state._meta.states.a.name).toEqual('Odd');
    expect(Object.keys(room.state._meta.states.a)).not.toContain('0');
    expect(room.state._meta.states.a.variants).toEqual([ { players: '', language: '', variant: '', variantImage: undefined } ]);

    expect(room.state._meta.states.b.name).toEqual('Odd');
    expect(Object.keys(room.state._meta.states.b)).not.toContain('0');

    expect(room.state._meta.states.c.name).toEqual('Good');
    expect(room.state._meta.states.c.variants[0].variant).toEqual('Advanced');
  });

  // a client whose optimistic variant rows got ahead of the game sends input for a variant that
  // does not exist - dropping the rest of the edit over that loses everything the user typed
  test('editState ignores input for a variant that does not exist', function() {
    const room = roomWithStates({});
    room.state._meta.states.a = { name: 'Game', variants: [ { variant: '' } ] };

    room.editState(player, 'a', { name: 'Renamed' }, [ { variant: 'Basic' }, { variant: 'Ghost' } ], []);

    expect(room.state._meta.states.a.name).toEqual('Renamed');
    expect(room.state._meta.states.a.variants).toEqual([ { variant: 'Basic' } ]);
  });

  test('writes room autosaves asynchronously without public library state', async function() {
    const room = roomWithStates({
      game: { name: 'Game', variants: [ {} ] },
      'PL:games/Library': { name: 'Library', variants: [ {} ] }
    });
    room.state.widget = { id: 'widget', type: 'basic' };
    room.roomFilename = ()=>path.join(directory, 'autosave.json');

    await room.writeToFilesystemAsync();

    const autosave = JSON.parse(fs.readFileSync(room.roomFilename(), 'utf8'));
    expect(autosave.widget).toEqual(room.state.widget);
    expect(autosave._meta.states).toEqual({ game: room.state._meta.states.game });
  });

  test('keeps the event loop running while writing a room autosave', async function() {
    const room = roomWithStates({});
    room.state.widget = { text: 'x'.repeat(8 * 1024 * 1024) };
    room.roomFilename = ()=>path.join(directory, 'autosave.json');
    let ticks = 0;
    const ticker = setInterval(()=>++ticks, 1);

    await room.writeToFilesystemAsync();
    clearInterval(ticker);

    expect(ticks).toBeGreaterThan(0);
  });

  test('an older autosave does not replace a newer synchronous room save', async function() {
    const room = roomWithStates({});
    room.state.widget = { text: 'x'.repeat(8 * 1024 * 1024) };
    room.roomFilename = ()=>path.join(directory, 'autosave.json');
    const autosave = room.writeToFilesystemAsync();

    room.state.widget = { text: 'new' };
    room.writeToFilesystem();
    await autosave;

    expect(JSON.parse(fs.readFileSync(room.roomFilename())).widget.text).toEqual('new');
    expect(fs.readdirSync(directory).sort()).toEqual([ '0.json', 'autosave.json' ]);
  });

  test('a failed autosave leaves no temporary room file behind', async function() {
    const room = roomWithStates({});
    room.roomFilename = ()=>path.join(directory, 'autosave.json');
    fs.mkdirSync(room.roomFilename());

    await expect(room.writeToFilesystemAsync()).rejects.toThrow();

    expect(fs.readdirSync(directory).sort()).toEqual([ '0.json', 'autosave.json' ]);
  });

  test('destroying an empty room cancels its pending autosave', async function() {
    const room = roomWithStates({});
    room.id = 'room';
    room.state._meta.starred = {};
    room.state._meta.padding = 'x'.repeat(8 * 1024 * 1024);
    room.roomFilename = ()=>path.join(directory, 'autosave.json');
    room.unloadCallback = ()=>{};
    fs.writeFileSync(room.roomFilename(), 'old');
    const autosave = room.writeToFilesystemAsync();

    room.unload();
    await autosave;

    expect(fs.existsSync(room.roomFilename())).toBe(false);
    expect(fs.readdirSync(directory)).toEqual([ '0.json' ]);
  });

  test('room filenames cannot escape the rooms directory', function() {
    const room = Object.create(Room.prototype);
    room.id = '../outside';

    expect(()=>room.roomFilename()).toThrow('Invalid room ID');
  });

  test('trace opens a trace file for a room that was loaded with tracing already enabled', function() {
    const room = tracingRoom({ tracingEnabled: true });

    room.trace('unload', {});

    const trace = readTraceFile();
    expect(trace.map(entry=>entry.source)).toEqual([ 'init', 'unload' ]);
    expect(trace[0].initialState).toEqual(room.state);
  });

  test('trace writes into the file that was opened when tracing was switched on', function() {
    const room = tracingRoom({});

    room.traceIsEnabled(true);
    room.trace('unload', {});

    const trace = readTraceFile();
    expect(trace.map(entry=>entry.source)).toEqual([ 'init', 'broadcast', 'unload' ]);
    expect(trace[0].initialState).toEqual(room.state);
  });

  test('the unload timeout waits for a room that is still loading', function() {
    jest.useFakeTimers();
    const room = Object.create(Room.prototype);
    room.id = 'room';
    room.players = [];
    room.isLoading = true;
    room.unload = jest.fn();

    room.startUnloadTimeout();
    jest.advanceTimersByTime(20000);
    expect(room.unload).not.toHaveBeenCalled();

    room.isLoading = false;
    jest.advanceTimersByTime(5000);
    expect(room.unload).toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('receiveDelta does not store null properties of a widget it creates', function() {
    const room = roomReceivingDeltas({ _meta: {} });
    const delta = { s: { card1: { id: 'card1', type: 'card', x: null, y: null, z: 3 } } };

    room.receiveDelta(player, delta);

    expect(room.state.card1).toEqual({ id: 'card1', type: 'card', z: 3 });
    // the delta is kept by the other players to detect conflicts, so later property
    // writes to the room state must not reach through into it
    expect(room.state.card1).not.toBe(delta.s.card1);
  });

  test('receiveDelta removes null properties of a widget that already exists', function() {
    const room = roomReceivingDeltas({ _meta: {}, card1: { id: 'card1', type: 'card', x: 10, z: 3 } });

    room.receiveDelta(player, { s: { card1: { x: null, z: 4 } } });

    expect(room.state.card1).toEqual({ id: 'card1', type: 'card', z: 4 });
  });
});
