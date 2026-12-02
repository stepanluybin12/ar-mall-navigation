const assert = require('node:assert/strict');
const test = require('node:test');
const {nodes, places, links, markers, size} = require('../data.js');
const {search, shortestRoute, describe} = require('../route.js');
const {detect, homography, project, rotate, pose, onPlan} = require('../tracker.js');

const route = (from, to, noStairs) => shortestRoute(nodes, links, from, to, noStairs);

test('Поиск учитывает регистр, ё и категорию', () => {
  assert.deepEqual(search(places, '  ЗЕЛЕНЫЙ  ').map(p => p.id), ['cafe']);
  assert.deepEqual(search(places, 'сервис').map(p => p.id), ['wc1', 'wc2']);
  assert.deepEqual(search(places, 'несуществующий магазин'), []);
});
test('Маршрут одного этажа и контрольная длина', () => {
  assert.deepEqual(route('entrance','books').path, ['entrance','west1','books']);
  assert.equal(route('entrance','books').metres, 12);
});
test('Фильтр исключает лестницу в двух направлениях', () => {
  const ordinary = route('entrance','wc2');
  const stepFree = route('entrance','wc2',true);
  assert.deepEqual([ordinary.cost, ordinary.metres, stepFree.cost, stepFree.metres], [77,73,85,73]);
  assert.ok(ordinary.legs.some(x => x.kind === 'stairs'));
  assert.ok(stepFree.legs.some(x => x.kind === 'lift'));
  assert.ok(route('wc2','entrance',true).legs.every(x => x.kind !== 'stairs'));
  assert.equal(describe(nodes, stepFree.legs.find(x => x.kind === 'lift'), 'wc2'), 'На лифте на 2-й этаж');
});
test('Обработка недостижимости, старта в цели и неизвестной вершины', () => {
  assert.equal(shortestRoute(nodes, links.filter(e => e.kind !== 'lift'), 'entrance', 'wc2', true), null);
  assert.deepEqual(route('entrance','entrance'), {path:['entrance'], legs:[], cost:0, metres:0});
  assert.equal(route('bad','books'), null);
});
test('Дейкстра совпадает с последовательным уточнением расстояний для всех пар', () => {
  for (const stepFree of [false, true]) {
    const edges = links.filter(e => !stepFree || e.kind !== 'stairs');
    const ids = Object.keys(nodes);
    for (const start of ids) {
      const expected = Object.fromEntries(ids.map(id => [id, id === start ? 0 : Infinity]));
      for (let pass = 1; pass < ids.length; pass++) {
        for (const {from,to,weight} of edges) {
          expected[to] = Math.min(expected[to], expected[from] + weight);
          expected[from] = Math.min(expected[from], expected[to] + weight);
        }
      }
      for (const goal of ids) assert.equal(route(start,goal,stepFree).cost, expected[goal]);
    }
  }
});

const front = [[65,48],[183,48],[183,166],[65,166]];
const tilted = [[49,52],[180,31],[193,163],[66,176]];
function raster(code, corners = front, width = 250, height = 220) {
  const image = new Uint8ClampedArray(width * height * 4);
  const inverse = homography(corners);
  // Invert the homography by intersecting the two equations for each pixel.
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const a = inverse[0] - x * inverse[6], b = inverse[1] - x * inverse[7], c = x - inverse[2];
    const d = inverse[3] - y * inverse[6], e = inverse[4] - y * inverse[7], f = y - inverse[5];
    const denominator = a*e - b*d;
    const u = (c*e - b*f) / denominator;
    const v = (a*f - c*d) / denominator;
    let value = 205 + (x+y) % 18;
    if (u >= 0 && u < 1 && v >= 0 && v < 1) {
      const col = Math.floor(u * 7), row = Math.floor(v * 7);
      const black = !col || !row || col === 6 || row === 6 || code[(row-1)*5+col-1] === '1';
      value = black ? 18 + (x+y) % 13 : 245;
    }
    const offset = (y*width+x)*4;
    image.set([value,value,value,255], offset);
  }
  return {data:image, width, height};
}
test('Семь меток распознаются при четырёх поворотах, включая перспективу', () => {
  for (const marker of markers) {
    let code = marker.code;
    for (let i = 0; i < 4; i++) {
      const result = detect(raster(code, tilted), markers);
      assert.equal(result?.marker.id, marker.id);
      assert.ok(Math.hypot(result.corners[0][0] - tilted[i][0], result.corners[0][1] - tilted[i][1]) < 4);
      code = rotate(code);
    }
  }
});
test('Словарь сохраняет расстояние Хэмминга при поворотах', () => {
  const variants = markers.flatMap(({code}) => [code, rotate(code), rotate(rotate(code)), rotate(rotate(rotate(code)))]);
  for (const [i, a] of variants.entries()) for (const b of variants.slice(i+1)) {
    assert.ok([...a].filter((bit, j) => bit !== b[j]).length >= 5);
  }
});
test('Неизвестный и обрезанный коды отвергаются, одна ошибка исправляется', () => {
  assert.equal(detect(raster('1010101010101010101010101'), markers), null);
  assert.equal(detect(raster(markers[0].code, [[-7,48],[111,48],[111,166],[-7,166]]), markers), null);
  const marker = markers[0];
  const flipped = (marker.code[0] === '0' ? '1' : '0') + marker.code.slice(1);
  assert.equal(detect(raster(flipped), markers)?.errors, 1);
});
test('Проекция углов и положение для фронтального кадра', () => {
  const centered = [[75,60],[175,60],[175,160],[75,160]];
  assert.deepEqual(project(homography(centered),0.5,0.5), [125,110]);
  const camera = pose(centered,250,220,size,200);
  assert.ok(Math.abs(camera.x) < 1e-8);
  assert.ok(Math.abs(camera.z + 0.36) < 1e-8);
  const global = onPlan(camera, markers[0], nodes.entrance);
  assert.ok(Math.abs(global.z - 23.36) < 1e-8);
  assert.ok(Math.abs(Math.abs(global.heading) - Math.PI) < 1e-8);
});
test('Направления с позиции посетителя при взгляде на север и восток плана', () => {
  const {turnTo} = require('../route.js');
  const camera = {x: 0, z: 0, heading: Math.PI};
  assert.equal(turnTo(camera, {x:10,z:0}).label, 'Поверните направо');
  assert.equal(turnTo(camera, {x:-10,z:0}).label, 'Поверните налево');
  assert.equal(turnTo(camera, {x:0,z:10}).label, 'Развернитесь');
  const faceMarker = {x:0.1,z:-0.36,forwardX:0,forwardZ:1};
  const fromB1 = onPlan(faceMarker, markers[1], nodes.mid1);
  assert.ok(fromB1.z > nodes.mid1.z);
  assert.equal(turnTo(fromB1, nodes.cafe).label, 'Поверните налево');
});
