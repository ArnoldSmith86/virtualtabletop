class Canvas extends Widget {
  constructor(id) {
    super(id);
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.id = id;
    this.context = this.canvas.getContext('2d');
    this.regionCache = {};

    const defaults = {
      width: 400,
      height: 400,
      typeClasses: 'widget canvas',
      artist: null,

      resolution: 100,
      activeColor: 1,
      lineWidth: 1,
      colorMap: Canvas.defaultColors
    };

    for(let x=0; x<10; ++x)
      for(let y=0; y<10; ++y)
        defaults[`c${x}${y}`] = "0";

    this.addDefaults(defaults);

    this.passthroughMouse = true;
    this.domElement.appendChild(this.canvas);

    this.cursor = document.createElement('div');
    this.cursor.className = 'canvasCursor';
    this.domElement.appendChild(this.cursor);

    let cursorRafId = 0;
    let cursorClient = null;
    this.canvas.addEventListener('mousemove', (e) => {
      cursorClient = { x: e.clientX, y: e.clientY };
      if(!cursorRafId) {
        cursorRafId = requestAnimationFrame(() => {
          cursorRafId = 0;
          if(!cursorClient)
            return;
          const coordLocal = this.coordLocalFromCoordClient(cursorClient);
          const lineWidth = this.get('lineWidth');
          const resolution = this.getResolution();
          const scaleX = this.get('width') / resolution;
          const scaleY = this.get('height') / resolution;
          this.cursor.style.transform = `translate(${coordLocal.x - lineWidth * scaleX}px, ${coordLocal.y - lineWidth * scaleY}px)`;
        });
      }
    });

    this.canvas.addEventListener('mouseenter', () => {
      this.cursor.classList.add('visible');
    });

    this.canvas.addEventListener('mouseleave', () => {
      this.cursor.classList.remove('visible');
    });
  }

  applyDeltaToDOM(delta) {
    super.applyDeltaToDOM(delta);

    if (delta.lineWidth !== undefined || delta.width !== undefined || delta.height !== undefined || delta.resolution !== undefined) {
      const lineWidth = this.get('lineWidth');
      const resolution = this.getResolution();
      const scaleX = this.get('width') / resolution;
      const scaleY = this.get('height') / resolution;
      this.cursor.style.width = `${2 * lineWidth * scaleX}px`;
      this.cursor.style.height = `${2 * lineWidth * scaleY}px`;
    }

    if (delta.activeColor !== undefined || delta.colorMap !== undefined) {
      const colors = this.getColorMap();
      const color = colors[this.get('activeColor')] || 'white';
      this.cursor.style.backgroundColor = color;
    }

    if(this.context) {
      if(delta.resolution !== undefined) {
        this.canvas.width = this.getResolution();
        this.canvas.height = this.getResolution();
      }

      const colors = this.getColorMap();
      const regionRes = Math.floor(this.getResolution()/10);
      const parseColorRGBA = (colorStr) => {
        if(!colorStr || colorStr === 'transparent')
          return [0, 0, 0, 0];
        if(typeof colorStr === 'string' && colorStr[0] === '#') {
          if(colorStr.length === 4) {
            return [
              parseInt(colorStr[1] + colorStr[1], 16),
              parseInt(colorStr[2] + colorStr[2], 16),
              parseInt(colorStr[3] + colorStr[3], 16),
              255
            ];
          }
          if(colorStr.length === 7 || colorStr.length === 9) {
            return [
              parseInt(colorStr.slice(1, 3), 16),
              parseInt(colorStr.slice(3, 5), 16),
              parseInt(colorStr.slice(5, 7), 16),
              colorStr.length === 9 ? parseInt(colorStr.slice(7, 9), 16) : 255
            ];
          }
        }
        // fallback for named/rgb()/hsl() CSS colors
        const tmp = document.createElement('canvas');
        tmp.width = tmp.height = 1;
        const ctx = tmp.getContext('2d');
        ctx.fillStyle = colorStr;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      };
      const rgbaCache = new Map();
      const getRGBA = (colorStr) => {
        const key = colorStr || 'white';
        if(!rgbaCache.has(key))
          rgbaCache.set(key, parseColorRGBA(key));
        return rgbaCache.get(key);
      };
      let regionImage = null;

      for(let x=0; x<10; ++x) {
        for(let y=0; y<10; ++y) {
          if(delta[`c${x}${y}`] !== undefined || delta.colorMap !== undefined || delta.resolution !== undefined) {
            const region = this.decompress(this.get(`c${x}${y}`));
            if(!regionImage)
              regionImage = this.context.createImageData(regionRes, regionRes);
            const data = regionImage.data;
            for(let py=0; py<regionRes; ++py) {
              const rowOffset = py * regionRes;
              for(let px=0; px<regionRes; ++px) {
                const idx = rowOffset + px;
                const rgba = getRGBA(colors[region.charCodeAt(idx) - 48]);
                const p = idx * 4;
                data[p] = rgba[0];
                data[p+1] = rgba[1];
                data[p+2] = rgba[2];
                data[p+3] = rgba[3];
              }
            }
            this.context.putImageData(regionImage, x*regionRes, y*regionRes);
          }
        }
      }
    }
  }

  applyRemove() {
    clearInterval(this.updateInterval);
    this.updateInterval = null;
    super.applyRemove();
  }

  compress(str) {
    const startStr = str;
    str = str.replace(/(.)\1+/g, (match, char, offset, str) => {
      if(match.length + offset == str.length) {
        return char;
      } else if(char == "0") {
        return this.encodeLength(48, match.length, 7);
      } else if(match.length == 2 && char.charCodeAt(0) < 128) {
        return match;
      } else {
        return char + this.encodeLength(41, match.length - 1, 7);
      }
    });
    return str;
  }

  decompress(str) {
    str = str.replace(/([\u002A-\u0030]+)|([^\u0023-\u0030])([\u0023-\u0029]+)/g, (match, backLength, color, colorLength) => {
      if (backLength != undefined) {
        return "0".repeat(this.decodeLength(backLength, 48, 7));
      } else {
        return color.repeat(this.decodeLength(colorLength, 41, 7) + 1);
      }
    });
    str = str.padEnd(this.getResolution()**2/100,str.slice(-1));
    return str;
  }

  decodeLength(str, baseCode, base) {
    return str.split("").reduce((length, char, index) => length + (baseCode - char.charCodeAt(0) + 1) * base**index , 0);
  }

  encodeLength(baseCode, length, base) {
    let n = length;
    let c = 0;
    let code = "";
    while(n > 0) {
      c = (n - 1) % base;
      code += String.fromCharCode(baseCode - c);
      n = Math.floor((n - c) / base);
    }
    return code;
  }

  async flushPixelCache() {
    if(this.regionCache) {
      batchStart();
      for(const key in this.regionCache)
        await this.set(key, this.compress(this.regionCache[key]));
      this.regionCache = {};
      batchEnd();
    }
  }

  getColorMap() {
    if(Array.isArray(this.get('colorMap')))
      return this.get('colorMap');
    else
      return Canvas.defaultColors;
  }

  getResolution() {
    return Math.max(Math.min(Math.round(parseInt(this.get('resolution'))/10)*10, 500), 10);
  }

  async mouseRaw(state, coord) {
    if(!this.get('clickable'))
      return;

    if(this.get('artist') && asArray(this.get('artist')).indexOf(playerName) == -1)
      return;

    const resolution = this.getResolution();
    const regionRes = Math.floor(resolution/10);
    const coordLocal = this.coordLocalFromCoordClient({x: coord.clientX, y: coord.clientY});

    let pixelX = coordLocal.x/this.get('width')*resolution;
    let pixelY = coordLocal.y/this.get('height')*resolution;

    if(pixelX < 0 || pixelX >= resolution || pixelY < 0 || pixelY >= resolution)
      return;

    if(this.lastPixelX !== undefined && state != 'down') {
      const steps = Math.max(Math.abs(pixelX-this.lastPixelX), Math.abs(pixelY-this.lastPixelY))*2;
      for(let i=0; i<steps; ++i)
        this.setPixel(this.lastPixelX + (pixelX-this.lastPixelX)/steps*i, this.lastPixelY + (pixelY-this.lastPixelY)/steps*i, this.get('activeColor'), regionRes, false);
    } else {
      this.setPixel(pixelX, pixelY, this.get('activeColor'), regionRes, false);
    }

    if(state == 'down') {
      const resolution = this.getResolution();
      const minInterval = 10;
      const maxInterval = 100;
      const minRes = 100;
      const maxRes = 500;
      const interval = minInterval + (maxInterval - minInterval) * (resolution - minRes) / (maxRes - minRes);
      const clampedInterval = Math.max(minInterval, Math.min(maxInterval, interval));

      clearInterval(this.updateInterval);
      this.updateInterval = setInterval(async () => {
        await this.flushPixelCache();
      }, clampedInterval);
    }

    if(state == 'up') {
      clearInterval(this.updateInterval);
      this.updateInterval = null;
      await this.flushPixelCache();
    }

    this.lastPixelX = pixelX;
    this.lastPixelY = pixelY;
  }

  async reset() {
    for(let x=0; x<10; ++x)
      for(let y=0; y<10; ++y)
        await this.set(`c${x}${y}`, null);
  }

  async setPixel(x, y, colorIndex, regionRes, flush=true) {
    let lineWidth = this.get('lineWidth');
    if(lineWidth < 1)
      lineWidth = 1;

    if(!regionRes)
      regionRes = Math.floor(this.getResolution() / 10);  
  
    for(let i = -lineWidth; i < lineWidth; ++i)
      for(let j = -lineWidth; j < lineWidth; ++j)
        if(Math.sqrt(i * i + j * j) < lineWidth)
          this.setSinglePixelInCache(x + i, y + j, colorIndex, regionRes);

    if(flush)
      await this.flushPixelCache();
  }

  setSinglePixelInCache(x, y, colorIndex, regionRes) {
    const resolution = this.getResolution();
    x = Math.floor(x);
    y = Math.floor(y);
    if (x < 0 || x >= resolution || y < 0 || y >= resolution)
      return;

    const regionX = Math.floor(x/regionRes);
    const regionY = Math.floor(y/regionRes);

    const pX = Math.floor(x%regionRes);
    const pY = Math.floor(y%regionRes);

    const finalColorIndex = colorIndex !== undefined ? colorIndex : this.get('activeColor');
    const color = String.fromCharCode(48 + finalColorIndex);

    const key = `c${regionX}${regionY}`;
    if (!this.regionCache[key])
      this.regionCache[key] = this.decompress(this.get(key));

    this.regionCache[key] = this.regionCache[key].substring(0, pY * regionRes + pX) + color + this.regionCache[key].substring(pY * regionRes + pX + 1);
  }
}

Canvas.defaultColors = ["#F0F0F0","#1F5CA6","#000000","#FF0000","#008000","#FFFF00","#FFA500","#FFC0CB","#800080","#A52A2A"];
