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
    return this.data.starsPerState[publicLibraryStateID] = this.getStateStars(publicLibraryStateID) + (starred ? 1 : -1);
  }

  getStateStars(publicLibraryStateID) {
    const stars = Number(this.data.starsPerState[publicLibraryStateID]);
    return Number.isFinite(stars) ? stars : 0;
  }

  updateDataInsideStates(states) {
    for(const [ id, state ] of Object.entries(states)) {
      state.stars = this.getStateStars(state.publicLibrary);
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
