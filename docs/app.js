(() => {
  const {floors, nodes, links, places, markers, size} = Mall;
  const {search, shortestRoute, describe} = Routing;
  const byId = id => document.getElementById(id);
  const map = byId('map');
  const paint = map.getContext('2d');
  const start = byId('start-point');
  const query = byId('query');
  const results = byId('results');
  const accessible = byId('accessible');
  const advance = byId('advance');
  const video = byId('video');
  const overlay = byId('camera-overlay');
  const ink = overlay.getContext('2d');
  const frame = document.createElement('canvas');
  const pixels = frame.getContext('2d', {willReadFrequently: true});
  const state = {position: 'entrance', goal: null, route: null, floor: 1, mode: 'map'};
  let demo = false;
  let stream = null, generation = 0, animation = 0, candidate = null, hits = 0;
  let previousDetection = 0, previousFrame = 0, filtered = null, currentMarker = null;

  const create = (tag, content, className) => {
    const element = document.createElement(tag);
    if (content) element.textContent = content;
    if (className) element.className = className;
    return element;
  };
  Object.values(nodes).forEach(node => {
    const option = create('option', node.name + ' · этаж ' + node.floor);
    option.value = node.id;
    start.append(option);
  });

  function mapLabel(text, x, z, size, color, weight = 600, maxWidth) {
    paint.font = weight + ' ' + size + 'px system-ui, sans-serif';
    paint.fillStyle = color;
    paint.fillText(text, x, z, maxWidth);
  }

  function paintMap() {
    paint.setTransform(20, 0, 0, 20, 0, 0);
    paint.fillStyle = '#e9f4f0';
    paint.fillRect(0, 0, 72, 39);
    paint.strokeStyle = '#d6e8e3';
    paint.lineWidth = 0.045;
    for (let x = 1; x < 72; x += 2) {
      paint.beginPath(); paint.moveTo(x, 0); paint.lineTo(x, 39); paint.stroke();
    }
    for (let z = 1; z < 39; z += 2) {
      paint.beginPath(); paint.moveTo(0, z); paint.lineTo(72, z); paint.stroke();
    }
    paint.fillStyle = '#fff';
    paint.strokeStyle = '#abbfbc';
    paint.lineWidth = 0.14;
    paint.beginPath(); paint.roundRect(2, 2, 67, 27, 0.7); paint.fill(); paint.stroke();
    paint.fillStyle = '#e0edeb';
    paint.fillRect(2.1, 12.35, 66.8, 6.25);
    paint.textAlign = 'center';
    paint.textBaseline = 'middle';
    for (const [x, z, w, h, name, category] of floors[state.floor].rooms) {
      const transfer = category === 'Переход';
      paint.fillStyle = transfer ? '#dcebe1' : '#f1f5f4';
      paint.strokeStyle = transfer ? '#a7c7b6' : '#cbdad7';
      paint.beginPath(); paint.roundRect(x, z, w, h, 0.55); paint.fill(); paint.stroke();
      const entranceRoom = name === 'Главный вход';
      mapLabel(name, x + w / 2, z + h / 2 - (entranceRoom ? 2.45 : 0.65), 1.28, '#213a42', 700, w - 1);
      mapLabel(category, x + w / 2, z + h / 2 + (entranceRoom ? 2.05 : 1.0), 0.97, '#4d6367', 570, w - 1);
    }
    function line(from, to, width, color) {
      const a = nodes[from], b = nodes[to];
      if (a.floor !== state.floor || b.floor !== state.floor) return;
      paint.strokeStyle = color;
      paint.lineCap = 'round';
      paint.lineWidth = width;
      paint.beginPath(); paint.moveTo(a.x, a.z); paint.lineTo(b.x, b.z); paint.stroke();
    }
    links.forEach(({from, to}) => line(from, to, 0.15, '#a7bfbb'));
    if (state.route) {
      for (const leg of state.route.legs) line(leg.from, leg.to, 1.06, '#fff');
      for (const leg of state.route.legs) line(leg.from, leg.to, 0.65, '#008a72');
    }
    function point(id, color, radius, label, square = false) {
      const {x, z, floor} = nodes[id];
      if (floor !== state.floor) return;
      paint.beginPath();
      if (square) paint.roundRect(x - radius, z - radius, 2 * radius, 2 * radius, 0.28);
      else paint.arc(x, z, radius, 0, 2 * Math.PI);
      paint.fillStyle = color; paint.fill();
      paint.strokeStyle = '#fff'; paint.lineWidth = 0.17; paint.stroke();
      if (label) {
        const lx = x + (x > 57 ? -2.05 : 2.05);
        paint.fillStyle = '#fff';
        paint.beginPath(); paint.roundRect(lx - 1.15, z - 0.65, 2.3, 1.3, 0.25); paint.fill();
        mapLabel(label, lx, z, 0.96, '#59400e', 750);
      }
    }
    markers.forEach(marker => point(marker.node, '#dea640', 0.60, marker.id, true));
    if (state.goal) point(state.goal, '#008a72', 0.86);
    point(state.position, '#1767be', 0.94);
    paint.textAlign = 'left';
    mapLabel(floors[state.floor].name, 3.2, 33.25, 2.2, '#1b3c44', 760);
    mapLabel('Учебный план помещений', 3.2, 36.0, 1.15, '#4a6368', 570);
    paint.textAlign = 'center';
    paint.strokeStyle = '#395c62';
    paint.lineWidth = 0.12;
    paint.beginPath(); paint.moveTo(57, 34.2); paint.lineTo(67, 34.2);
    paint.moveTo(57, 33.7); paint.lineTo(57, 34.7);
    paint.moveTo(67, 33.7); paint.lineTo(67, 34.7); paint.stroke();
    mapLabel('10 м', 62, 36.0, 1.10, '#395c62');
    const onThisFloor = nodes[state.position].floor === state.floor;
    map.setAttribute('aria-label', floors[state.floor].name + (onThisFloor ? '. Текущая точка: ' + nodes[state.position].name : ''));
  }

  function renderResults() {
    results.replaceChildren();
    const found = search(places, query.value);
    if (!found.length) results.append(create('p', 'Места не найдены.'));
    for (const place of found) {
      const button = create('button');
      button.type = 'button';
      button.dataset.place = place.id;
      button.setAttribute('aria-pressed', String(place.id === state.goal));
      button.append(create('span', place.name), create('small', place.category + ' · ' + place.floor));
      results.append(button);
    }
  }

  const nav = byId('navigation');
  const expand = byId('expand');
  const mapStage = map.parentElement;
  byId('map-zoom').addEventListener('click', event => {
    const zoomed = mapStage.classList.toggle('zoomed');
    event.currentTarget.textContent = zoomed ? 'Весь план' : 'Увеличить план';
    event.currentTarget.setAttribute('aria-pressed', String(zoomed));
    const point = nodes[state.position];
    mapStage.scrollLeft = zoomed ? map.offsetWidth * point.x / 72 - mapStage.clientWidth / 2 : 0;
  });
  byId('view-route').addEventListener('click', () => nav.scrollIntoView({block:'start'}));
  const nativeElement = () => document.fullscreenElement || document.webkitFullscreenElement;
  function expanded(on, fallback = false) {
    nav.classList.toggle('expanded', on);
    document.body.classList.toggle('expanded', on);
    expand.textContent = on ? 'Свернуть' : 'На весь экран';
    expand.setAttribute('aria-pressed', String(on));
    byId('focus-tip').hidden = !on || !fallback;
    byId('focus-tip').textContent = 'Карта и камера занимают всё окно. На iPhone для запуска без панелей Safari добавьте сайт на экран «Домой».';
  }
  async function toggleScreen() {
    if (nativeElement()) {
      await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      expanded(false);
    } else if (nav.classList.contains('expanded')) {
      expanded(false);
    } else {
      expanded(true);
      try {
        await (nav.requestFullscreen || nav.webkitRequestFullscreen).call(nav);
      } catch {
        expanded(true, true);
      }
    }
  }
  expand.addEventListener('click', toggleScreen);
  for (const event of ['fullscreenchange', 'webkitfullscreenchange']) {
    document.addEventListener(event, () => expanded(Boolean(nativeElement())));
  }
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !nativeElement()) expanded(false);
  });

  async function showPlanner() {
    if (nav.classList.contains('expanded')) await toggleScreen();
    byId('planner-title').scrollIntoView({block:'start'});
    byId('planner-title').focus({preventScroll:true});
  }
  byId('choose-place').addEventListener('click', showPlanner);

  function renderJourney() {
    const {position, goal, route} = state;
    const ar = state.mode === 'ar';
    byId('journey').hidden = !goal && !ar;
    const next = byId('journey-next');
    next.hidden = ar && Boolean(goal);
    if (!goal) {
      byId('journey-mode').textContent = 'Камера определяет ваше место на плане';
      byId('journey-title').textContent = 'Куда идём?';
      byId('journey-body').textContent = 'Выберите цель, чтобы получить направление после сканирования.';
      next.textContent = 'Выбрать место';
      return;
    }
    const here = markers.find(m => m.node === position);
    const place = nodes[position].name + (here ? ' · ' + here.id : '');
    byId('journey-mode').textContent = (demo ? 'Демо без камеры' : 'Маршрут') + ' · ' + nodes[goal].name;
    byId('journey-title').textContent = route?.legs.length ? place + ' → ' + route.metres + ' м до цели' : place;
    const upcoming = route?.path.slice(1).map(id => markers.find(m => m.node === id)).find(Boolean);
    let detail = route ? describe(nodes, route.legs[0], goal) : 'Доступный путь не найден.';
    if (upcoming) detail += '. Следующая метка ' + upcoming.id + ' — ' + nodes[upcoming.node].name + '.';
    byId('journey-body').textContent = detail;
    next.textContent = !route?.legs.length ? 'Выбрать другое место' : demo ? 'Пройти этот участок' : 'Я прошёл этот участок';
  }
  byId('try-demo').addEventListener('click', () => {
    setMode('map');
    demo = true;
    state.position = 'entrance';
    state.goal = 'cafe';
    query.value = '';
    renderResults();
    recalculate(true);
    nav.scrollIntoView({block:'start'});
  });
  byId('journey-next').addEventListener('click', () => {
    if (!state.route?.legs.length) return showPlanner();
    advance.click();
  });

  function renderRoute() {
    renderJourney();
    const {goal, route} = state;
    const info = byId('route-info');
    byId('actions').hidden = !goal;
    byId('steps-box').hidden = !route?.legs.length;
    advance.disabled = !route?.legs.length || state.mode === 'ar';
    byId('steps').replaceChildren();
    info.replaceChildren();
    if (!goal) {
      info.append(create('p', 'Выберите место из каталога, чтобы построить маршрут.'));
      return;
    }
    info.append(create('strong', nodes[goal].name + ' · этаж ' + nodes[goal].floor));
    if (!route) {
      info.append(create('p', 'Из текущей точки нет доступного пути.'));
      return;
    }
    const transition = route.legs.find(leg => leg.kind !== 'walk');
    const note = transition ? ' · ' + (transition.kind === 'lift' ? 'лифт' : 'лестница') : '';
    if (route.legs.length) info.append(create('p', Math.round(route.metres) + ' м пешком' + note));
    info.append(create('p', describe(nodes, route.legs[0], goal), 'current-step'));
    route.legs.forEach(leg => byId('steps').append(create('li', describe(nodes, leg, goal))));
  }

  function setFloor(floor) {
    state.floor = floor;
    document.querySelectorAll('[data-floor]').forEach(button => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.floor) === floor));
    });
    paintMap();
  }

  function recalculate(followPosition = false) {
    start.value = state.position;
    state.route = state.goal ? shortestRoute(nodes, links, state.position, state.goal, accessible.checked) : null;
    if (followPosition) setFloor(nodes[state.position].floor);
    else paintMap();
    renderRoute();
  }

  function setMode(mode) {
    if (mode === 'map' && state.mode !== 'map') stopCamera();
    state.mode = mode;
    if (mode === 'ar') demo = false;
    byId('map-pane').hidden = mode !== 'map';
    byId('floors').hidden = mode !== 'map';
    byId('ar-pane').hidden = mode !== 'ar';
    byId('map-tab').setAttribute('aria-pressed', String(mode === 'map'));
    byId('ar-tab').setAttribute('aria-pressed', String(mode === 'ar'));
    renderRoute();
  }

  function cameraStatus(text) {
    const status = byId('camera-status');
    if (status.textContent !== text) status.textContent = text;
  }

  function clearOverlay() {
    ink.clearRect(0, 0, overlay.width, overlay.height);
    byId('camera-hud').hidden = true;
    byId('scan-target').hidden = !stream;
  }

  function stopCamera(message = 'Камера выключена.') {
    generation++;
    cancelAnimationFrame(animation);
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    candidate = filtered = currentMarker = null;
    hits = previousDetection = previousFrame = 0;
    byId('camera-standby').hidden = false;
    byId('start-camera').disabled = false;
    byId('stop-camera').hidden = true;
    byId('camera-stage').classList.remove('active');
    clearOverlay();
    cameraStatus(message);
  }

  async function startCamera() {
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      cameraStatus('Для камеры нужен HTTPS или localhost. Карта доступна.');
      return;
    }
    const token = ++generation;
    byId('start-camera').disabled = true;
    cameraStatus('Ожидание доступа к камере…');
    try {
      const captured = await navigator.mediaDevices.getUserMedia({
        audio: false, video: {facingMode: {ideal: 'environment'}, width: {ideal: 1280}, height: {ideal: 720}}
      });
      if (token !== generation) {
        captured.getTracks().forEach(track => track.stop());
        return;
      }
      stream = captured;
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (token === generation) stopCamera('Камера отключилась. Включите её повторно или откройте карту.');
        });
      }
      video.srcObject = stream;
      await video.play();
      if (token !== generation) return;
      byId('camera-stage').classList.add('active');
      byId('camera-standby').hidden = true;
      byId('stop-camera').hidden = false;
      byId('scan-target').hidden = false;
      cameraStatus('Поместите квадрат таблички целиком в кадр.');
      animation = requestAnimationFrame(trackFrame);
    } catch (error) {
      if (token !== generation) return;
      const message = error.name === 'NotAllowedError' ? 'Доступ к камере отклонён. Проверьте разрешения браузера.' :
        'Камера недоступна. Вы можете продолжить по карте.';
      stopCamera(message);
    }
  }

  function paintOverlay(detection, estimate) {
    const {width, height} = overlay;
    ink.clearRect(0, 0, width, height);
    ink.strokeStyle = '#70f5d3';
    ink.lineWidth = 2.8;
    ink.lineJoin = 'round';
    ink.beginPath();
    detection.corners.forEach(([x, y], i) => i ? ink.lineTo(x, y) : ink.moveTo(x, y));
    ink.closePath();
    ink.stroke();
    const hud = byId('camera-hud');
    hud.hidden = false;
    byId('scan-target').hidden = true;
    const markerText = 'Метка ' + detection.marker.id + ' · ' + nodes[state.position].name + ' · этаж ' + nodes[state.position].floor;
    byId('camera-marker').textContent = markerText;
    const leg = state.route?.legs[0];
    const icon = byId('turn-icon');
    icon.style.transform = '';
    icon.textContent = '✓';
    let instruction = state.goal ? 'Вы на месте' : 'Место определено';
    if (state.goal && !state.route) instruction = 'Нет доступного пути';
    if (leg?.kind === 'walk') {
      const turn = Routing.turnTo(estimate, nodes[leg.to]);
      icon.textContent = '↑';
      icon.style.transform = 'rotate(' + turn.angle + 'rad)';
      instruction = turn.label;
    } else if (leg) {
      icon.textContent = '↕';
      instruction = describe(nodes, leg, state.goal);
    }
    byId('camera-direction').textContent = instruction;
    byId('camera-leg').textContent = leg?.kind === 'walk' ? nodes[leg.to].name + ' · ' + Math.round(leg.weight) + ' м' :
      state.goal ? nodes[state.goal].name : 'Выберите место, чтобы построить маршрут.';

  }

  function trackFrame(time) {
    if (!stream) return;
    animation = requestAnimationFrame(trackFrame);
    if (time - previousFrame < 85 || video.readyState < 2) return;
    previousFrame = time;
    const scale = 480 / Math.max(video.videoWidth, video.videoHeight);
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (width !== frame.width || height !== frame.height) {
      frame.width = overlay.width = width;
      frame.height = overlay.height = height;
    }
    pixels.drawImage(video, 0, 0, width, height);
    const hit = Tracker.detect(pixels.getImageData(0, 0, width, height), markers);
    const pose = hit && Tracker.pose(hit.corners, width, height, size);
    const stable = pose && Math.hypot(pose.forwardX, pose.forwardZ) > 0.22;
    if (stable) {
      hits = candidate === hit.marker.id ? hits + 1 : 1;
      candidate = hit.marker.id;
      if (hits >= 3) {
        const estimate = Tracker.onPlan(pose, hit.marker, nodes[hit.marker.node]);
        if (currentMarker !== candidate) {
          currentMarker = candidate;
          filtered = estimate;
          state.position = hit.marker.node;
          recalculate(true);
        } else {
          const delta = estimate.heading - filtered.heading;
          filtered = {
            x: filtered.x + (estimate.x - filtered.x) * 0.35,
            z: filtered.z + (estimate.z - filtered.z) * 0.35,
            heading: filtered.heading + Math.atan2(Math.sin(delta), Math.cos(delta)) * 0.35
          };
        }
        previousDetection = time;
        cameraStatus('Метка распознана.');
        paintOverlay(hit, filtered);
        return;
      }
    } else {
      candidate = null;
      hits = 0;
    }
    if (!previousDetection || time - previousDetection > 550) {
      clearOverlay();
      filtered = currentMarker = null;
      cameraStatus(previousDetection ? 'Метка вне кадра. Последняя точка — ' + nodes[state.position].name + '. Для движения дальше откройте карту.' : 'Поместите квадрат таблички целиком в кадр.');
    }
  }

  byId('map-tab').addEventListener('click', () => setMode('map'));
  byId('ar-tab').addEventListener('click', () => setMode('ar'));
  byId('floors').addEventListener('click', event => {
    if (event.target.dataset.floor) setFloor(Number(event.target.dataset.floor));
  });
  start.addEventListener('change', () => {
    demo = false;
    state.position = start.value;
    currentMarker = null;
    recalculate(true);
  });
  query.addEventListener('input', renderResults);
  results.addEventListener('click', event => {
    const chosen = event.target.closest('[data-place]');
    if (!chosen) return;
    demo = false;
    state.goal = chosen.dataset.place;
    for (const button of results.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button === chosen));
    recalculate(true);
  });
  accessible.addEventListener('change', () => recalculate());
  advance.addEventListener('click', () => {
    const next = state.route?.legs[0]?.to;
    if (!next) return;
    state.position = next;
    recalculate(true);
  });
  byId('reset').addEventListener('click', () => {
    demo = false;
    state.goal = null;
    byId('steps-box').open = false;
    query.value = '';
    renderResults();
    recalculate(true);
  });
  byId('start-camera').addEventListener('click', startCamera);
  byId('stop-camera').addEventListener('click', () => stopCamera());
  addEventListener('pagehide', () => stopCamera());
  renderResults();
  recalculate(true);
})();
