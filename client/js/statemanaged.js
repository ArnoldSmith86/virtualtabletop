import { dropTargets } from './main.js';
import { sendPropertyUpdate } from './serverstate.js';
import { tracingEnabled } from './tracing.js';

const NUMERIC_PROPERTIES = new Set([ 'x', 'y', 'z', 'layer', 'width', 'height' ]);
const NON_INHERITED_PROPERTIES = new Set([ 'id', 'type', 'deck', 'cardType', 'lineOriginalRotation' ]);

function isPrimitive(value) {
  return value === null || typeof value !== 'object';
}

function valuesEqual(a, b) {
  if(a === b)
    return true;
  if(isPrimitive(a) || isPrimitive(b))
    return false;
  return JSON.stringify(a) === JSON.stringify(b);
}

function coerceProperty(property, value) {
  return NUMERIC_PROPERTIES.has(property) ? +value : value;
}

function syncLegacyInheritArray(sourceID) {
  const set = StateManaged.sourceToInheritors.get(sourceID);
  StateManaged.inheritFromMapping[sourceID] = set ? Array.from(set) : [];
}

export class StateManaged {
  constructor() {
    this.defaults = {};
    this.state = {};
    this.unalteredState = {};
    this._inherited = Object.create(null);
    this._parentKey = null;
  }

  addDefaults(defaults) {
    Object.assign(this.defaults, defaults);
  }

  applyDelta(delta) {
    const deltaForDOM = {};
    let ownChanged = false;
    for(const i in delta) {
      if(delta[i] === null) {
        delete this.unalteredState[i];
        delete this.state[i];
        deltaForDOM[i] = this.get(i);
        ownChanged = true;
      } else {
        deltaForDOM[i] = this.unalteredState[i] = this.state[i] = delta[i];
        delete this._inherited[i];
        ownChanged = true;
      }
    }

    if(delta.parent !== undefined)
      this.registerParent(this.get('parent'));

    if(delta.inheritFrom !== undefined) {
      this.inheritFromUnregister();
      this.inheritFromRegister();
      const inheritDelta = this.recomputeInherited();
      for(const key in inheritDelta)
        if(deltaForDOM[key] === undefined)
          deltaForDOM[key] = inheritDelta[key];
    } else if(ownChanged && this.state.inheritFrom !== undefined) {
      // When an own property is removed (delta[k] === null), re-expose any inherited value
      let needRecompute = false;
      for(const i in delta)
        if(delta[i] === null) { needRecompute = true; break; }
      if(needRecompute) {
        const inheritDelta = this.recomputeInherited();
        for(const key in inheritDelta)
          deltaForDOM[key] = inheritDelta[key];
      }
    }

    this.applyDeltaToDOM(deltaForDOM);

    if(delta.z)
      updateMaxZ(this.get('layer'), delta.z);
  }

  applyDeltaToDOM(delta) {
    if(delta.dropTarget !== undefined) {
      if(this.get('dropTarget'))
        dropTargets.set(this.id, this);
      else
        dropTargets.delete(this.id);
    }
  }

  applyInitialDelta(delta) {
    this.applyDeltaToDOM(this.defaults);
    this.applyDelta(delta);
  }

  getDefaultValue(key) {
    if(key in this._inherited)
      return this._inherited[key];
    return this.defaults[key];
  }

  get(property) {
    const value = this.state[property];
    if(value !== undefined)
      return coerceProperty(property, value);
    if(property in this._inherited)
      return coerceProperty(property, this._inherited[property]);
    const defaultValue = this.getDefaultValue(property);
    return defaultValue !== undefined ? defaultValue : null;
  }

  globalUpdateListenersUnregister() {
    for(const property in StateManaged.globalUpdateListeners)
      StateManaged.globalUpdateListeners[property] = StateManaged.globalUpdateListeners[property].filter(i=>i[0]!=this);
  }

  inheritFrom() {
    const iF = this.state.inheritFrom;
    if(!iF)
      return {};

    if(typeof iF == 'string') {
      const object = {};
      object[iF] = '*';
      return object;
    } else {
      return iF;
    }
  }

  inheritFromIsValid(properties, key) {
    if(NON_INHERITED_PROPERTIES.has(key))
      return false;
    if(properties == '*')
      return true;

    properties = asArray(properties);

    if(properties.length && properties[0].length && properties[0][0] == '!')
      return properties.indexOf('!'+key) == -1;
    else
      return properties.indexOf(key) != -1;
  }

  inheritFromRegister() {
    const sources = Object.keys(this.inheritFrom());
    if(!sources.length)
      return;
    let mySources = StateManaged.inheritorToSources.get(this);
    if(!mySources) {
      mySources = new Set();
      StateManaged.inheritorToSources.set(this, mySources);
    }
    for(const sourceID of sources) {
      mySources.add(sourceID);
      let inheritors = StateManaged.sourceToInheritors.get(sourceID);
      if(!inheritors) {
        inheritors = new Set();
        StateManaged.sourceToInheritors.set(sourceID, inheritors);
      }
      inheritors.add(this);
      syncLegacyInheritArray(sourceID);
    }
  }

  inheritFromUnregister() {
    const mySources = StateManaged.inheritorToSources.get(this);
    if(!mySources)
      return;
    for(const sourceID of mySources) {
      const inheritors = StateManaged.sourceToInheritors.get(sourceID);
      if(inheritors) {
        inheritors.delete(this);
        if(!inheritors.size)
          StateManaged.sourceToInheritors.delete(sourceID);
      }
      syncLegacyInheritArray(sourceID);
    }
    StateManaged.inheritorToSources.delete(this);
  }

  registerParent(parentID) {
    const nextKey = parentID || null;
    if(this._parentKey === nextKey)
      return;
    this.unregisterParent();
    if(nextKey !== null) {
      let children = StateManaged.parentToChildren.get(nextKey);
      if(!children) {
        children = new Set();
        StateManaged.parentToChildren.set(nextKey, children);
      }
      children.add(this);
      this._parentKey = nextKey;
    }
  }

  unregisterParent() {
    if(this._parentKey === null)
      return;
    const children = StateManaged.parentToChildren.get(this._parentKey);
    if(children) {
      children.delete(this);
      if(!children.size)
        StateManaged.parentToChildren.delete(this._parentKey);
    }
    this._parentKey = null;
  }

  // Resolves this widget's effective inherited properties without recursion overflow.
  // Returns a delta object of properties whose inherited value changed relative to
  // the previous cache (using `null` when an inherited property was removed).
  recomputeInherited(initialPath) {
    const next = Object.create(null);
    const collectFrom = (widget, path) => {
      const entries = Object.entries(widget.inheritFrom());
      for(const [ sourceID, props ] of entries) {
        if(!widgets.has(sourceID))
          continue;
        if(path.includes(sourceID)) {
          const cycleKey = [ ...path, sourceID ].join(' -> ');
          if(!StateManaged.cycleWarningsLogged.has(cycleKey)) {
            StateManaged.cycleWarningsLogged.add(cycleKey);
            console.warn(`inheritFrom cycle detected: ${cycleKey} (breaking back-edge)`);
          }
          continue;
        }
        const source = widgets.get(sourceID);
        // Copy source's own explicit state first
        for(const key in source.state) {
          if(!(key in next) && this.state[key] === undefined && this.inheritFromIsValid(props, key))
            next[key] = source.state[key];
        }
        // Then recursively pull from source's ancestors (respecting source's own filter & cycles)
        if(source.state.inheritFrom) {
          const subInherited = Object.create(null);
          const collectSub = (w, p, out) => {
            for(const [ sid, sp ] of Object.entries(w.inheritFrom())) {
              if(!widgets.has(sid))
                continue;
              if(p.includes(sid)) {
                const cycleKey = [ ...p, sid ].join(' -> ');
                if(!StateManaged.cycleWarningsLogged.has(cycleKey)) {
                  StateManaged.cycleWarningsLogged.add(cycleKey);
                  console.warn(`inheritFrom cycle detected: ${cycleKey} (breaking back-edge)`);
                }
                continue;
              }
              const s = widgets.get(sid);
              for(const k in s.state)
                if(!(k in out) && w.state[k] === undefined && w.inheritFromIsValid(sp, k))
                  out[k] = s.state[k];
              if(s.state.inheritFrom) {
                const deeper = Object.create(null);
                collectSub(s, [ ...p, sid ], deeper);
                for(const k in deeper)
                  if(!(k in out) && w.state[k] === undefined && w.inheritFromIsValid(sp, k))
                    out[k] = deeper[k];
              }
            }
          };
          collectSub(source, [ ...path, sourceID ], subInherited);
          for(const key in subInherited) {
            if(!(key in next) && this.state[key] === undefined && this.inheritFromIsValid(props, key))
              next[key] = subInherited[key];
          }
        }
      }
    };

    if(this.state.inheritFrom)
      collectFrom(this, initialPath || [ this.id ]);

    const prev = this._inherited;
    const changed = {};
    for(const key in prev) {
      if(!(key in next))
        changed[key] = null;
    }
    for(const key in next) {
      if(!(key in prev) || !valuesEqual(prev[key], next[key]))
        changed[key] = next[key];
    }

    this._inherited = next;
    // Keep legacy inheritedProperties flag in sync for any external reader
    if(Object.keys(next).length) {
      this.inheritedProperties = Object.create(null);
      for(const key in next)
        this.inheritedProperties[key] = true;
    } else if(this.inheritedProperties) {
      this.inheritedProperties = {};
    }
    return changed;
  }

  async set(property, value) {
    if(tracingEnabled && property == 'activeFace')
      sendTraceEvent('set activeFace', { w: this.get('id'), property, value, stack: new Error().stack });

    const rawValue = value;
    const objValue = !isPrimitive(value);
    const JSONvalue = objValue ? JSON.stringify(value) : null;

    if(!this.state.inheritFrom) {
      const def = this.getDefaultValue(property);
      const matchesDefault = objValue
        ? (JSONvalue === JSON.stringify(def))
        : (value === def || (def === undefined && value === null));
      if(matchesDefault)
        value = null;
    }

    const current = this.state[property];
    if(current === undefined && value === null)
      return;
    if(isPrimitive(current) && isPrimitive(rawValue)) {
      if(current === rawValue)
        return;
    } else if(JSON.stringify(current) === (rawValue === null ? 'null' : (JSONvalue !== null ? JSONvalue : JSON.stringify(rawValue)))) {
      return;
    }

    if(property == 'z') {
      updateMaxZ(this.get('layer'), value);
      if(value > 90000)
        return await resetMaxZ(this.get('layer'));
    }

    const oldValue = current;
    if(value === null)
      delete this.state[property];
    else
      this.state[property] = objValue ? JSON.parse(JSONvalue) : value;
    this._syncDerivedAfterStateMutation([ property ], value === null);
    sendPropertyUpdate(this.get('id'), property, value);
    await this.onPropertyChange(property, oldValue, value);

    if(Array.isArray(this.get(`${property}ChangeRoutine`)))
      await this.evaluateRoutine(`${property}ChangeRoutine`, { oldValue, value }, {});
    if(Array.isArray(this.get('changeRoutine')))
      await this.evaluateRoutine('changeRoutine', { property, oldValue, value }, {});

    if(!StateManaged.isInGlobalUpdateRoutine) {
      StateManaged.isInGlobalUpdateRoutine = true;
      for(const [ widget, routine ] of StateManaged.globalUpdateListeners[property] || [])
        await widget.evaluateRoutine(routine, { widgetID: this.id, oldValue, value }, { widget: [ this ] });
      for(const [ widget, routine ] of StateManaged.globalUpdateListeners['*'] || [])
        await widget.evaluateRoutine(routine, { widgetID: this.id, property, oldValue, value }, { widget: [ this ] });
      StateManaged.isInGlobalUpdateRoutine = false;
    }
  }

  // Batch multiple property writes into a single delta & DOM/geometry update,
  // while firing all per-property change hooks cleanly afterward.
  async setMany(patch) {
    const deltaPatch = {};
    const changes = [];
    let hasResetZ = false;

    for(const property in patch) {
      let value = patch[property];
      if(tracingEnabled && property == 'activeFace')
        sendTraceEvent('set activeFace', { w: this.get('id'), property, value, stack: new Error().stack });

      const rawValue = value;
      const objValue = !isPrimitive(value);
      const JSONvalue = objValue ? JSON.stringify(value) : null;

      if(!this.state.inheritFrom) {
        const def = this.getDefaultValue(property);
        const matchesDefault = objValue
          ? (JSONvalue === JSON.stringify(def))
          : (value === def || (def === undefined && value === null));
        if(matchesDefault)
          value = null;
      }

      const current = this.state[property];
      if(current === undefined && value === null)
        continue;
      if(isPrimitive(current) && isPrimitive(rawValue)) {
        if(current === rawValue)
          continue;
      } else if(JSON.stringify(current) === (rawValue === null ? 'null' : (JSONvalue !== null ? JSONvalue : JSON.stringify(rawValue)))) {
        continue;
      }

      if(property == 'z') {
        updateMaxZ(this.get('layer'), value);
        if(value > 90000) {
          hasResetZ = true;
          continue;
        }
      }

      const oldValue = current;
      if(value === null)
        delete this.state[property];
      else
        this.state[property] = objValue ? JSON.parse(JSONvalue) : value;
      deltaPatch[property] = value;
      changes.push([ property, oldValue, value ]);
    }

    if(changes.length) {
      const changedKeys = changes.map(c => c[0]);
      const hadDeletion = changes.some(c => c[2] === null);
      this._syncDerivedAfterStateMutation(changedKeys, hadDeletion);
      sendPropertyUpdate(this.get('id'), deltaPatch);
      for(const [ property, oldValue, value ] of changes) {
        await this.onPropertyChange(property, oldValue, value);

        if(Array.isArray(this.get(`${property}ChangeRoutine`)))
          await this.evaluateRoutine(`${property}ChangeRoutine`, { oldValue, value }, {});
        if(Array.isArray(this.get('changeRoutine')))
          await this.evaluateRoutine('changeRoutine', { property, oldValue, value }, {});

        if(!StateManaged.isInGlobalUpdateRoutine) {
          StateManaged.isInGlobalUpdateRoutine = true;
          for(const [ widget, routine ] of StateManaged.globalUpdateListeners[property] || [])
            await widget.evaluateRoutine(routine, { widgetID: this.id, oldValue, value }, { widget: [ this ] });
          for(const [ widget, routine ] of StateManaged.globalUpdateListeners['*'] || [])
            await widget.evaluateRoutine(routine, { widgetID: this.id, property, oldValue, value }, { widget: [ this ] });
          StateManaged.isInGlobalUpdateRoutine = false;
        }
      }
    }

    if(hasResetZ)
      await resetMaxZ(this.get('layer'));
  }

  _syncDerivedAfterStateMutation(changedKeys, hadDeletion) {
    if(changedKeys.includes('parent'))
      this.registerParent(this.get('parent'));
    if(changedKeys.includes('inheritFrom')) {
      this.inheritFromUnregister();
      this.inheritFromRegister();
      this.recomputeInherited();
    } else if(hadDeletion && this.state.inheritFrom !== undefined) {
      this.recomputeInherited();
    } else {
      for(const k of changedKeys)
        delete this._inherited[k];
    }
    if(typeof this.propagateInheritance === 'function')
      this.propagateInheritance(true);
    if(typeof this.updateGeometryCache === 'function') {
      const geomProps = [ 'x', 'y', 'width', 'height', 'rotation', 'scale', 'parent', 'type', 'css', 'ignoreZoom', 'classes', 'transparent' ];
      if(changedKeys.some(k => geomProps.includes(k)))
        this.updateGeometryCache(true);
    }
  }

  async setPosition(x, y, z) {
    return this.setMany({ x, y, z });
  }
}

StateManaged.globalUpdateListeners = {};
StateManaged.inheritFromMapping = {};
StateManaged.parentToChildren = new Map();
StateManaged.sourceToInheritors = new Map();
StateManaged.inheritorToSources = new Map();
StateManaged.cycleWarningsLogged = new Set();

StateManaged.resetDependencyGraph = function() {
  StateManaged.parentToChildren.clear();
  StateManaged.sourceToInheritors.clear();
  StateManaged.inheritorToSources.clear();
  StateManaged.inheritFromMapping = {};
  StateManaged.cycleWarningsLogged.clear();
};

StateManaged.getInheritors = function(sourceID) {
  return StateManaged.sourceToInheritors.get(sourceID) || [];
};

StateManaged.getChildren = function(parentID) {
  return StateManaged.parentToChildren.get(parentID) || [];
};
