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
    if (hull.length !== 4 || size < 480 || size < original * 0.88) return null;
    return hull;
  }

  function homography(corners) {
    const unit = [[0, 0], [1, 0], [1, 1], [0, 1]];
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

  function samples(h, greys, width, height, threshold) {
    let code = '';
    let borderErrors = 0;
    let black = 0;
    let white = 0;
    let darkSum = 0;
    let lightSum = 0;
    for (let row = 0; row < 7; row++) {
      for (let column = 0; column < 7; column++) {
        let sum = 0;
        for (const [du, dv] of [[0,0],[-0.18,0],[0.18,0],[0,-0.18],[0,0.18]]) {
          const [px, py] = project(h, (column + 0.5 + du) / 7, (row + 0.5 + dv) / 7);
          const x = Math.round(px), y = Math.round(py);
          if (x < 0 || y < 0 || x >= width || y >= height) return null;
          sum += greys[y * width + x];
        }
        const value = sum / 5;
        const bit = value <= threshold ? '1' : '0';
        if (bit === '1') { black++; darkSum += value; }
        else { white++; lightSum += value; }
        if (row === 0 || row === 6 || column === 0 || column === 6) {
          if (bit === '0') borderErrors++;
        } else code += bit;
      }
    }
    return borderErrors <= 1 && black && white && lightSum / white - darkSum / black >= 35 ? code : null;
  }

  function detect(image, dictionary) {
    const {width, height} = image;
    const {greys, threshold} = luminance(image);
    const seen = new Uint8Array(greys.length);
    const queue = new Int32Array(greys.length);
    let best = null;
    for (let index = 0; index < greys.length; index++) {
      if (seen[index] || greys[index] > threshold) continue;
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
          if (greys[next] > threshold) { edge = true; continue; }
          if (seen[next]) continue;
          seen[next] = 1;
          queue[tail++] = next;
        }
        if (edge) boundary.push([x, y]);
      }
      if (clipped || tail < 105 || boundary.length < 20) continue;
      const quad = quadrilateral(boundary);
      if (!quad) continue;
      const transform = homography(quad);
      if (!transform) continue;
      let code = samples(transform, greys, width, height, threshold);
      if (!code) continue;
      for (let rotation = 0; rotation < 4; rotation++) {
        for (const marker of dictionary) {
          const errors = [...code].filter((bit, i) => marker.code[i] !== bit).length;
          const size = area(quad);
          if (errors > 1 || (best && (errors > best.errors || (errors === best.errors && size <= best.area)))) continue;
          const start = (4 - rotation) % 4;
          best = {marker, corners: [...quad.slice(start), ...quad.slice(0, start)], errors, area: size};
        }
        code = rotate(code);
      }
    }
    return best;
  }

  const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const norm = a => Math.hypot(...a);
  const scale = (a, factor) => a.map(value => value * factor);
  const unit = a => scale(a, 1 / norm(a));
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

  function pose(corners, width, height, markerSize, focal = Math.max(width, height) * 0.9) {
    const h = homography(corners);
    if (!h) return null;
    const column = (x, y, z) => [(x - width / 2 * z) / focal, (y - height / 2 * z) / focal, z];
    const a = column(h[0], h[3], h[6]);
    const b = column(h[1], h[4], h[7]);
    const t = column(h[2], h[5], 1);
    const mean = (norm(a) + norm(b)) / 2;
    if (mean < 1e-6 || Math.min(norm(a), norm(b)) / Math.max(norm(a), norm(b)) < 0.45) return null;
    const r1 = unit(a);
    const perpendicular = b.map((value, i) => value - dot(b, r1) * r1[i]);
    if (norm(perpendicular) < 1e-6) return null;
    const r2 = unit(perpendicular);
    const r3 = cross(r1, r2);
    const translation = scale(t, markerSize / mean);
    return {
      x: -dot(r1, translation) - markerSize / 2,
      z: -dot(r3, translation),
      forwardX: r1[2],
      forwardZ: r3[2]
    };
  }

  function onPlan(camera, marker, node) {
    const theta = marker.yaw * Math.PI / 180;
    const c = Math.cos(theta), s = Math.sin(theta);
    return {
      x: node.x - camera.x * c + camera.z * s,
      z: node.z + camera.x * s + camera.z * c,
      heading: Math.atan2(-camera.forwardX * c + camera.forwardZ * s, camera.forwardX * s + camera.forwardZ * c)
    };
  }

  const api = {detect, homography, project, rotate, pose, onPlan};
  if (typeof module !== 'undefined') module.exports = api;
  else window.Tracker = api;
})();
