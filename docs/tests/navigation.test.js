const assert = require('node:assert/strict');
const test = require('node:test');
const {nodes, places, links, markers, size} = require('../data.js');
const {search, shortestRoute, describe} = require('../route.js');
const {detect, homography, project, rotate} = require('../tracker.js');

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
test('Все напольные метки распознаются при четырёх поворотах, включая перспективу', () => {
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
const Floor = require('../floor.js');
test('Каждому узлу и входу в объект соответствует одна напольная метка', () => {
  assert.deepEqual(new Set(markers.map(m=>m.node)),new Set(Object.keys(nodes)));
  assert.equal(new Set(markers.map(m=>m.id)).size, markers.length);
});
test('Направление стрелки совпадает с ребром и меняется вместе с ракурсом', () => {
  const edge=route('mid1','books').legs;
  const h=homography([[180,150],[240,150],[260,225],[155,225]]);
  const polygons=Floor.arrows(h,nodes.mid1,edge,nodes,size,480,320);
  assert.ok(polygons.length);
  assert.ok(polygons[0][0][0] < polygons[0][3][0]);
  const rotated=homography([[240,150],[260,225],[155,225],[180,150]]);
  const turned=Floor.arrows(rotated,nodes.mid1,edge,nodes,size,480,320);
  assert.ok(turned.length);assert.ok(turned[0][0][1]<turned[0][3][1]);
  assert.deepEqual(Floor.arrows(h,nodes.lift1,[{kind:'lift'}],nodes,size,480,320),[]);
  assert.deepEqual(Floor.arrows(h,nodes.mid1,[],nodes,size,480,320),[]);
});
test('Короткое сопровождение пола принимает сдвиг текстуры и отклоняет пустой кадр', () => {
  const w=240,h=200;
  function texture(dx,dy,blank=false) {
    const data=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const n=Math.sin((x-dx)*12.9898+(y-dy)*78.233)*43758.5453;
      data[(y*w+x)*4+1]=blank?90:(n-Math.floor(n))*245;
    }return {width:w,height:h,data};
  }
  const corners=[[100,80],[130,80],[130,110],[100,110]];
  const keys=Floor.patches(texture(0,0),homography(corners));
  assert.ok(keys.length>=6);
  assert.deepEqual(Floor.trackPatches(keys,texture(3,-2),corners).corners[0],[103,78]);
  assert.equal(Floor.trackPatches(keys,texture(0,0,true),corners),null);
});
test('При вертикальном телефоне фронтальная стена отбрасывается, при взгляде вниз пол принимается', () => {
  const h=homography(front);
  assert.equal(Floor.horizontal(h,250,220,90,0,0),false);
  assert.equal(Floor.horizontal(h,250,220,0,0,0),true);
  assert.equal(Floor.horizontal(h,250,220,0,90,90),false);
});
test('Код в тени на ярком полу читается при наклоне и небольшом размытии', () => {
  for (const [i,marker] of markers.entries()) {
    const shift=i%4;
    const image=raster(marker.code,[[93+shift,81],[132,85],[130,112],[90,109-shift]]);
    const {width:w,height:h,data}=image;
    const shaded=new Uint8Array(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const illumination=Math.min(1,0.28+Math.max(0,Math.abs(x-112)-24)*0.065);
      shaded[y*w+x]=data[(y*w+x)*4]*illumination;
    }
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const n=y*w+x;
      const blurred=(4*shaded[n]+shaded[n-1]+shaded[n+1]+shaded[n-w]+shaded[n+w])/8;
      data.fill(blurred,n*4,n*4+3);
    }
    assert.equal(detect(image,markers)?.marker.id,marker.id);
  }
});
test('Сглаживание подавляет шум углов и реагирует на реальное движение камеры', () => {
  let filtered=front;
  let rawEnergy=0, filteredEnergy=0;
  for(let i=0;i<32;i++){
    const noisy=front.map(([x,y],j)=>[x+((i+j)%2?1:-1),y+(i%2?1:-1)]);
    filtered=Floor.smoothCorners(filtered,noisy,50);
    rawEnergy+=(noisy[0][0]-front[0][0])**2;
    filteredEnergy+=(filtered[0][0]-front[0][0])**2;
  }
  assert.ok(filteredEnergy/rawEnergy<0.08);
  const moved=front.map(([x,y])=>[x+18,y+12]);
  const next=Floor.smoothCorners(filtered,moved,50);
  assert.ok(Math.hypot(next[0][0]-moved[0][0],next[0][1]-moved[0][1])<2);
});
