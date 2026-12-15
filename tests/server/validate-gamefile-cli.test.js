import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

import { validateGameFile } from '../../validator/validate_gamefile.js';

// The library check on a pull request tells findings and a broken validator apart by
// looking at stderr: everything it can say about a game file goes to stdout, so anything
// on stderr means the validator stopped without a verdict. A file it cannot read or
// parse is a problem with the file, so it has to come out as a finding like any other.
const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../validator/validate_gamefile_node.js');
let directory = null;

function validate(content) {
  const filename = `${directory}/game.json`;
  fs.writeFileSync(filename, content);
  const result = spawnSync('node', [ cli, filename ], { encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout.trim(), stderr: result.stderr };
}

beforeEach(function() {
  directory = fs.mkdtempSync(os.tmpdir() + '/vtt-validate-cli-');
});

afterEach(function() {
  fs.rmSync(directory, { recursive: true, force: true });
});

describe('validator/validate_gamefile_node.js', function() {
  test('reports invalid JSON as a finding', function() {
    const result = validate('{ invalid json');
    expect(result.stdout).toMatch(/^\[\]: Not valid JSON: /);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
  });

  test('reports a file that is not an object as a finding', function() {
    const result = validate('null');
    expect(result.stdout).toBe('[]: Game file must be a JSON object');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
  });

  test('reports a missing file as a finding', function() {
    const result = spawnSync('node', [ cli, `${directory}/nothing.json` ], { encoding: 'utf8' });
    expect(result.stdout.trim()).toMatch(/^\[\]: ENOENT/);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
  });

  test('reports what is wrong with a game file', function() {
    const result = validate(JSON.stringify({ b: { id: 'b', type: 'button' } }));
    expect(result.stdout).toBe('[_meta]: Missing required _meta object');
    expect(result.stderr).toBe('');
    expect(result.status).toBe(1);
  });
});

describe.each([
  ['cardDefaults', properties => ({ cardDefaults: properties }), ['cardDefaults']],
  ['cardTypes', properties => ({ cardTypes: { token: properties } }), ['cardTypes', 'token']]
])('validator routines in deck %s', function(name, deckProperties, propertyPath) {
  function game(properties, claimSuitRoutine = []) {
    return {
      code: { id: 'code', type: 'button', claimSuitRoutine },
      deck: { id: 'deck', type: 'deck', cardTypes: { token: {} }, faceTemplates: [], ...deckProperties(properties) },
      token: { id: 'token', type: 'card', deck: 'deck', cardType: 'token' }
    };
  }

  test('follows calls from a drag handler with its arguments', function() {
    const state = game({
      draggingChangeRoutine: [{
        func: 'IF', operand1: '${value}', relation: '!=', operand2: null,
        thenRoutine: [{ func: 'CALL', widget: 'code', routine: 'claimSuitRoutine', arguments: { card: '${thisID}' } }]
      }]
    }, [{ func: 'SET', collection: ['${card}'], property: 'color', value: 'red' }]);
    const original = JSON.stringify(state);
    expect(validateGameFile(state, false)).toEqual([]);
    expect(JSON.stringify(state)).toBe(original);
  });

  test('reports invalid handler operations at their deck property path', function() {
    expect(validateGameFile(game({ clickRoutine: [{ func: 'INVALID' }] }), false)).toContainEqual({
      widget: 'deck', property: [...propertyPath, 'clickRoutine', 0],
      message: expect.stringContaining('INVALID is not a valid function')
    });
  });

  test('follows calls to a custom card routine and validates its body', function() {
    const state = game({
      clickRoutine: [{ func: 'CALL', routine: 'cardRoutine', arguments: { card: '${thisID}' } }],
      cardRoutine: [
        { func: 'SET', collection: ['${card}'], property: 'color', value: 'red' },
        { func: 'INVALID' }
      ]
    });
    expect(validateGameFile(state, false).filter(problem => problem.widget === 'deck')).toEqual([{
      widget: 'deck', property: [...propertyPath, 'cardRoutine', 1],
      message: expect.stringContaining('INVALID is not a valid function')
    }]);
  });

  test('still reports a custom card routine with no caller', function() {
    expect(validateGameFile(game({ unusedRoutine: [] }), false)).toContainEqual({
      widget: 'deck', property: [...propertyPath, 'unusedRoutine'], message: 'Routine is not being called'
    });
  });

  test.each([0, 3])('validates a called deck definition once with %i cards in play', function(cardCount) {
    const state = game({
      cardRoutine: [
        { func: 'SET', collection: ['${card}'], property: 'color', value: 'red' },
        { func: 'INVALID' }
      ]
    });
    delete state.code.claimSuitRoutine;
    state.code.clickRoutine = [{ func: 'CALL', routine: 'cardRoutine', arguments: { card: 'code' } }];
    for(let i = 1; i < cardCount; i++)
      state[`token${i}`] = { ...state.token, id: `token${i}` };
    if(cardCount === 0)
      delete state.token;
    const original = JSON.stringify(state);
    expect(validateGameFile(state, false).filter(problem => problem.property.includes('cardRoutine'))).toEqual([{
      widget: 'deck', property: [...propertyPath, 'cardRoutine', 1],
      message: expect.stringContaining('INVALID is not a valid function')
    }]);
    expect(JSON.stringify(state)).toBe(original);
  });

  test('preserves the variables and collections supplied to inherited enter handlers', function() {
    const state = game({
      enterRoutine: [{
        func: 'IF', operand1: '${oldParentID}', relation: '!=', operand2: null,
        thenRoutine: [{ func: 'SET', collection: 'child', property: 'color', value: 'red' }]
      }]
    });
    delete state.code;
    expect(validateGameFile(state, false)).toEqual([]);
  });
});
