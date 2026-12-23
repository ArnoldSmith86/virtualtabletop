import fs from 'fs';

import Config from './config.mjs';
import FileWriter from './filewriter.mjs';

const statisticsFilename = Config.directory('save') + '/statistics.json';

class Statistics {
  constructor() {
    this.data = fs.existsSync(statisticsFilename) ? JSON.parse(fs.readFileSync(statisticsFilename)) : {
      starsPerState: {},
      timePerState: {}
    };
  }

  toggleStateStar(publicLibraryStateID, starred) {
    this.data.starsPerState[publicLibraryStateID] = (this.data.starsPerState[publicLibraryStateID] ?? 0) + (starred ? 1 : -1);
  }

  movePublicLibraryState(from, to) {
    for(const key of [ 'starsPerState', 'timePerState' ]) {
      const source = this.data[key][from];
      if(source !== undefined) {
        if(key == 'starsPerState')
          this.data[key][to] = Number(this.data[key][to] || 0) + Number(source);
        else {
          this.data[key][to] ||= {};
          for(const [ players, time ] of Object.entries(source))
            this.data[key][to][players] = Number(this.data[key][to][players] || 0) + Number(time);
        }
        delete this.data[key][from];
      }
    }
    // Rooms replay only moves they have not seen, including moves back to a previous path.
    (this.data.publicLibraryMoves ||= []).push({ from, to });
    this.writeToFilesystem();
  }

  migratePublicLibraryStars(meta) {
    const moves = this.data.publicLibraryMoves || [];
    for(let i=meta.publicLibraryMoveIndex || 0; i<moves.length; ++i) {
      const { from, to } = moves[i];
      if(meta.starred?.[from]) {
        meta.starred[to] = meta.starred[from];
        delete meta.starred[from];
      }
    }
    if(moves.length)
      meta.publicLibraryMoveIndex = moves.length;
  }

  updateDataInsideStates(states) {
    for(const [ id, state ] of Object.entries(states)) {
      state.stars = this.data.starsPerState[state.publicLibrary] || 0;
      if(this.data.timePerState[state.publicLibrary])
        state.timePlayed = Object.entries(this.data.timePerState[state.publicLibrary]).map(a=>a[0]*a[1]).reduce((a,b)=>a+b);
      else
        state.timePlayed = 0;
    }
  }

  updateTimeStatistics(publicLibraryStateID, playerCount) {
    if(!this.data.timePerState[publicLibraryStateID])
      this.data.timePerState[publicLibraryStateID] = {};
    this.data.timePerState[publicLibraryStateID][playerCount] = (this.data.timePerState[publicLibraryStateID][playerCount] ?? 0) + 1;
  }

  writeToFilesystem() {
    FileWriter.writeFileSync(statisticsFilename, JSON.stringify(this.data, null, '  '));
  }
}

export default new Statistics();
