(() => {
  const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const area = points => Math.abs(points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0)) / 2;

  function quadrilateral(boundary) {
    boundary.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const chain = points => {
      const result = [];
      for (const p of points) {
        while (result.length >= 2 && turn(result.at(-2), result.at(-1), p) <= 0) result.pop();
        result.push(p);
      }
      return result.slice(0, -1);
    };
    const hull = [...chain(boundary), ...chain(boundary.reverse())];
    const original = area(hull);
    while (hull.length > 4) {
      let smallest = Infinity;
      let remove = 0;
      for (let i = 0; i < hull.length; i++) {
        const loss = turn(hull.at(i - 1), hull[i], hull[(i + 1) % hull.length]);
        if (loss < smallest) { smallest = loss; remove = i; }
      }
      hull.splice(remove, 1);
    }
    const size = area(hull);
    if (hull.length !== 4 || size < 285 || size < original * 0.88) return null;
    return hull;
  }

  function homography(corners, unit = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const equations = unit.flatMap(([u, v], i) => {
      const [x, y] = corners[i];
      return [[u, v, 1, 0, 0, 0, -u * x, -v * x, x],
              [0, 0, 0, u, v, 1, -u * y, -v * y, y]];
    });
    for (let col = 0; col < 8; col++) {
      let pivot = col;
      for (let row = col + 1; row < 8; row++) {
        if (Math.abs(equations[row][col]) > Math.abs(equations[pivot][col])) pivot = row;
      }
      [equations[col], equations[pivot]] = [equations[pivot], equations[col]];
      const divisor = equations[col][col];
      if (Math.abs(divisor) < 1e-8) return null;
      equations[col] = equations[col].map(value => value / divisor);
      for (let row = 0; row < 8; row++) {
        if (row === col) continue;
        const factor = equations[row][col];
        equations[row] = equations[row].map((value, i) => value - factor * equations[col][i]);
      }
    }
    return equations.map(row => row[8]);
  }

  function project(h, u, v) {
    const d = h[6] * u + h[7] * v + 1;
    return [(h[0] * u + h[1] * v + h[2]) / d, (h[3] * u + h[4] * v + h[5]) / d];
  }

  function rotate(code) {
    return Array.from({length: 25}, (_, i) => code[(4 - i % 5) * 5 + Math.floor(i / 5)]).join('');
  }

  function luminance(image) {
    const greys = new Uint8Array(image.width * image.height);
    const histogram = new Uint32Array(256);
    let total = 0;
    for (let i = 0; i < greys.length; i++) {
      const j = i * 4;
      const value = (77 * image.data[j] + 150 * image.data[j + 1] + 29 * image.data[j + 2]) >> 8;
      greys[i] = value;
      histogram[value]++;
      total += value;
    }
    let count = 0, sum = 0, best = 0, threshold = 0;
    for (let value = 0; value < 256; value++) {
      count += histogram[value];
      sum += value * histogram[value];
      if (!count || count === greys.length) continue;
      const difference = sum / count - (total - sum) / (greys.length - count);
      const variance = count * (greys.length - count) * difference ** 2;
      if (variance > best) { best = variance; threshold = value; }
    }
    return {greys, threshold};
  }

  // Estimate the cell threshold from the candidate itself, independent of the surrounding floor.
  function samples(h, greys, width, height) {
    const values = [];
    for (let row=0; row<7; row++) for (let col=0; col<7; col++) {
      let sum=0;
      for (const [du,dv] of [[0,0],[-0.2,0],[0.2,0],[0,-0.2],[0,0.2]]) {
        const [px,py]=project(h,(col+0.5+du)/7,(row+0.5+dv)/7);
        const x=Math.round(px), y=Math.round(py);
        if (x<0 || y<0 || x>=width || y>=height) return null;
        sum+=greys[y*width+x];
      }
      values.push(sum/5);
    }
    const sorted=values.slice().sort((a,b)=>a-b);
    let dark=sorted[4], light=sorted[44];
    for (let pass=0; pass<3; pass++) {
      const t=(dark+light)/2;
      let low=0, high=0, n=0;
      for (const v of values) {
        if (v<=t) {low+=v;n++;} else high+=v;
      }
      if (!n || n===values.length) return null;
      dark=low/n;light=high/(values.length-n);
    }
    if (light-dark<24) return null;
    const t=(dark+light)/2;
    let code='', borderErrors=0;
    for (let i=0;i<values.length;i++) {
      const black=values[i]<=t;
      if (i<7 || i>=42 || i%7===0 || i%7===6) {
        if (!black) borderErrors++;
      } else code+=black?'1':'0';
    }
    return borderErrors<=1 ? code : null;
  }

  function adaptiveMask(greys, width, height) {
    const stride=width+1;
    const integral=new Uint32Array(stride*(height+1));
    for (let y=0;y<height;y++) {
      let sum=0;
      for (let x=0;x<width;x++) {
        sum+=greys[y*width+x];
        integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+sum;
      }
    }
    const radius=6;
    const mask=new Uint8Array(greys.length);
    for (let y=0;y<height;y++) {
      const top=Math.max(0,y-radius), bottom=Math.min(height,y+radius+1);
      for (let x=0;x<width;x++) {
        const left=Math.max(0,x-radius), right=Math.min(width,x+radius+1);
        const sum=integral[bottom*stride+right]-integral[top*stride+right]
          -integral[bottom*stride+left]+integral[top*stride+left];
        mask[y*width+x]=greys[y*width+x]+7 < sum/((right-left)*(bottom-top)) ? 0 : 255;
      }
    }
    return mask;
  }

  function scan(greys,width,height,mask,threshold,dictionary,preferred) {
    const seen = new Uint8Array(greys.length);
    const queue = new Int32Array(greys.length);
    let best = null;
    for (let index = 0; index < greys.length; index++) {
      if (seen[index] || mask[index] > threshold) continue;
      let tail = 1;
      queue[0] = index;
      seen[index] = 1;
      const boundary = [];
      let clipped = false;
      for (let head = 0; head < tail; head++) {
        const at = queue[head];
        const x = at % width, y = Math.floor(at / width);
        if (!x || !y || x === width - 1 || y === height - 1) clipped = true;
        let edge = false;
        for (let direction = 0; direction < 4; direction++) {
          if ((direction === 0 && !x) || (direction === 1 && x === width - 1) ||
              (direction === 2 && !y) || (direction === 3 && y === height - 1)) continue;
          const next = at + (direction === 0 ? -1 : direction === 1 ? 1 : direction === 2 ? -width : width);
          if (mask[next] > threshold) { edge = true; continue; }
          if (seen[next]) continue;
          seen[next] = 1;
          queue[tail++] = next;
        }
        if (edge && !clipped) boundary.push([x, y]);
      }
      if (clipped || tail < 105 || boundary.length < 20) continue;
      const quad = quadrilateral(boundary);
      if (!quad) continue;
      const transform = homography(quad);
      if (!transform) continue;
      let code = samples(transform, greys, width, height);
      if (!code) continue;
      for (let rotation = 0; rotation < 4; rotation++) {
        for (const marker of dictionary) {
          const errors = [...code].filter((bit, i) => marker.code[i] !== bit).length;
          if (errors > 1) continue;
          const size = area(quad);
          if (best) {
            if (best.marker.id===preferred && marker.id!==preferred) continue;
            if (marker.id!==preferred && (errors>best.errors || (errors===best.errors && size<=best.area))) continue;
          }
          const start = (4 - rotation) % 4;
          best = {marker, corners: [...quad.slice(start), ...quad.slice(0, start)], errors, area: size};
        }
        code = rotate(code);
      }
    }
    return best;
  }

  function detect(image,dictionary,anchor) {
    const {width,height}=image;
    if (anchor) {
      const xs=anchor.corners.map(p=>p[0]), ys=anchor.corners.map(p=>p[1]);
      const margin=Math.max(16,0.65*Math.max(Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)));
      const x=Math.max(0,Math.floor(Math.min(...xs)-margin)), y=Math.max(0,Math.floor(Math.min(...ys)-margin));
      const w=Math.min(width,Math.ceil(Math.max(...xs)+margin))-x, h=Math.min(height,Math.ceil(Math.max(...ys)+margin))-y;
      if (w>10 && h>10 && w*h<width*height*0.8) {
        const data=new Uint8ClampedArray(w*h*4);
        for(let row=0;row<h;row++) {
          const start=((y+row)*width+x)*4;
          data.set(image.data.subarray(start,start+w*4),row*w*4);
        }
        const local=detect({width:w,height:h,data},[anchor.marker]);
        if(local) {
          local.corners=local.corners.map(([u,v])=>[u+x,v+y]);
          return local;
        }
      }
    }
    const {greys,threshold}=luminance(image);
    const preferred=anchor?.marker.id;
    return scan(greys,width,height,greys,threshold,dictionary,preferred)
      || scan(greys,width,height,adaptiveMask(greys,width,height),128,dictionary,preferred);
  }

  const api = {detect, homography, project, rotate};
  if (typeof module !== 'undefined') module.exports = api;
  else window.Tracker = api;
})();
