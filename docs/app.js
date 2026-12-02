(() => {
  const {floors, nodes, links, places, markers, size} = Mall;
  const byId = id => document.getElementById(id);
  const state = {goal:null, position:null, route:null, floor:1, plan:false};
  const map = byId('map'), paint = map.getContext('2d');
  const video = byId('video'), overlay = byId('camera-overlay'), ink = overlay.getContext('2d');
  const frame = document.createElement('canvas'), pixels = frame.getContext('2d', {willReadFrequently:true});
  const nav = byId('navigation');
  let stream, generation=0, raf=0, lastFrame=0, lastSeen=0, candidate=null, hits=0, anchor=null;
  let tilt=null, candidateAt=0, supportedAt=0, rejectedPlane=0;
  let drawn=null, drawTime=0, videoTime=-1;
  function orientation(event) {
    if (Number.isFinite(event.beta) && Number.isFinite(event.gamma)) {
      tilt={beta:event.beta,gamma:event.gamma,time:performance.now()};
    }
  }
  function label(id, value) {
    if (byId(id).textContent !== value) byId(id).textContent=value;
  }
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
    
    if (state.goal) point(state.goal, '#008a72', 0.86);
    if (state.position) point(state.position, '#1767be', 0.94);
    paint.textAlign = 'left';
    mapLabel(floors[state.floor].name, 3.2, 33.25, 2.2, '#1b3c44', 760);
    mapLabel('План помещений', 3.2, 36.0, 1.15, '#4a6368', 570);
    paint.textAlign = 'center';
    paint.strokeStyle = '#395c62';
    paint.lineWidth = 0.12;
    paint.beginPath(); paint.moveTo(57, 34.2); paint.lineTo(67, 34.2);
    paint.moveTo(57, 33.7); paint.lineTo(57, 34.7);
    paint.moveTo(67, 33.7); paint.lineTo(67, 34.7); paint.stroke();
    mapLabel('10 м', 62, 36.0, 1.10, '#395c62');
    const onThisFloor = nodes[state.position]?.floor === state.floor;
    map.setAttribute('aria-label', floors[state.floor].name + (onThisFloor ? '. Текущая точка: ' + nodes[state.position].name : ''));
  }

  function renderResults() {
    const list=byId('results');
    list.replaceChildren();
    for (const p of Routing.search(places,byId('query').value)) {
      const row=document.createElement('button');
      row.dataset.place=p.id;
      const name=document.createElement('strong'), category=document.createElement('small');
      name.textContent=p.name; category.textContent=p.category;
      const text=document.createElement('span');text.append(name,category);
      const floor=document.createElement('span');floor.className='place-floor';floor.textContent=p.floor+' этаж';
      const arrow=document.createElement('span');arrow.className='place-arrow';arrow.textContent='›';arrow.ariaHidden='true';
      row.append(text,floor,arrow);list.append(row);
    }
    if (!list.childElementCount) list.textContent='Места не найдены';
  }
  function showPlan() {
    paintMap();
    for (const b of byId('floors').children) b.setAttribute('aria-pressed',String(+b.dataset.floor===state.floor));
    byId('steps').replaceChildren();
    for (const leg of state.route?.legs || []) {
      const li=document.createElement('li');li.textContent=Routing.describe(nodes,leg,state.goal);
      byId('steps').append(li);
    }
  }
  function status(title,detail) { label('instruction',title);label('detail',detail); }
  function describePosition() {
    if (!state.position) return 'Для определения старта наведите камеру на ближайшую напольную метку.';
    return nodes[state.position].name+' · этаж '+nodes[state.position].floor+' · от этой точки '+state.route.metres+' м пешком.';
  }
  function stop() {
    generation++; cancelAnimationFrame(raf);
    removeEventListener('deviceorientation',orientation);tilt=null;
    stream?.getTracks().forEach(t=>t.stop()); stream=null;video.srcObject=null;
    anchor=candidate=drawn=null; hits=lastSeen=lastFrame=candidateAt=supportedAt=rejectedPlane=drawTime=0;videoTime=-1;
    ink.clearRect(0,0,overlay.width,overlay.height);
    byId('standby').hidden=false;
  }
  async function start() {
    stop();
    const token=generation;
    addEventListener('deviceorientation',orientation);
    if (typeof window.DeviceOrientationEvent?.requestPermission==='function') {
      window.DeviceOrientationEvent.requestPermission().catch(()=>{});
    }
    byId('standby').hidden=true;
    status('Включение камеры','Разрешите доступ к задней камере.');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error('unavailable');
      const captured=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
      if (token!==generation) { captured.getTracks().forEach(t=>t.stop());return; }
      stream=captured;video.srcObject=captured;
      captured.getVideoTracks()[0].addEventListener('ended',()=>{
        if (token===generation) {stop();status('Камера отключилась','Включите её повторно или откройте план.');}
      });
      await video.play();
      if (token!==generation) return;
      status('Наведите камеру на пол','Держите напольную метку целиком в кадре вместе с частью прохода.');
      raf=requestAnimationFrame(track);
    } catch (e) {
      if (token!==generation) return;
      stop();status(e.name==='NotAllowedError'?'Доступ к камере закрыт':'Камера недоступна','Проверьте разрешение на камеру в браузере или откройте план.');
    }
  }
  function locate(marker) {
    if (state.position === marker.node) return;
    state.position=marker.node;state.floor=nodes[marker.node].floor;
    state.route=Routing.shortestRoute(nodes,links,state.position,state.goal,byId('accessible').checked);
  }
  function track(time) {
    if (!stream) return;
    raf=requestAnimationFrame(track);
    if (time-lastFrame>=40 && video.readyState>=2 && video.currentTime!==videoTime) {
      videoTime=video.currentTime;
      const elapsed=time-lastFrame;
      lastFrame=time;
      observe(time,elapsed);
    }
    if (anchor && time-supportedAt>240 && time-lastFrame>240) {
      clearAnchor();status('Ожидание кадра камеры',describePosition());return;
    }
    if (anchor) draw(time);
  }

  function clearAnchor() {
    anchor=drawn=null;
    ink.clearRect(0,0,overlay.width,overlay.height);
  }

  function observe(time,elapsed) {
    const scale=Math.min(1,640/Math.max(video.videoWidth,video.videoHeight));
    const w=Math.round(scale*video.videoWidth), h=Math.round(scale*video.videoHeight);
    if (w!==frame.width || h!==frame.height) {
      frame.width=overlay.width=w;frame.height=overlay.height=h;
      clearAnchor();candidate=null; hits=0;
    }
    pixels.drawImage(video,0,0,w,h);
    const image=pixels.getImageData(0,0,w,h), hit=Tracker.detect(image,markers,anchor);
    if (hit) {
      hits=candidate===hit.marker.id && time-candidateAt<320 ? hits+1 : 1;
      candidate=hit.marker.id; candidateAt=time;
      const same=anchor?.marker.id===candidate;
      if (!same && hits<(hit.errors ? 3 : 2)) {
        if (anchor && time-supportedAt<=220) return;
        clearAnchor();status('Уточняем положение','Удерживайте телефон над меткой.');return;
      }
      const corners=same ? FloorAR.smoothCorners(anchor.corners,hit.corners,elapsed) : hit.corners;
      const transform=Tracker.homography(corners);
      if (transform) {
        const wall=tilt && time-tilt.time<2000 && !FloorAR.horizontal(transform,w,h,tilt.beta,tilt.gamma,
          window.screen.orientation?.angle ?? window.orientation ?? 0);
        if (wall) {
          if (same && ++rejectedPlane<2 && time-supportedAt<=220) return;
          clearAnchor();status('Нужна метка на полу','Расположите метку горизонтально и захватите часть прохода.');return;
        }
        rejectedPlane=0;
        if(!same) drawn=null;
        locate(hit.marker);lastSeen=supportedAt=time;
        anchor={marker:hit.marker,corners,h:transform,features:FloorAR.patches(image,transform)};
        return;
      }
    }
    if (anchor && time-lastSeen<1250) {
      const moved=FloorAR.trackPatches(anchor.features,image,anchor.corners);
      if (moved?.h) {
        supportedAt=time;
        anchor={marker:anchor.marker,...moved,features:FloorAR.patches(image,moved.h)};
        return;
      }
      if (time-supportedAt<=220) return;
    }
    clearAnchor();
    if (state.route && !state.route.legs.length) status('Вы на месте',nodes[state.goal].name);
    else if (state.route?.legs.length) {
      const leg=state.route.legs[0];
      status(Routing.describe(nodes,leg,state.goal),'Последняя привязка — '+nodes[state.position].name+'. Для обновления считайте метку у следующей точки.');
    } else status('Наведите камеру на пол',describePosition());
  }

  function draw(time) {
    const w=overlay.width, h=overlay.height;
    const gain=1-Math.exp(-(time-drawTime)/22);
    drawTime=time;
    drawn=drawn ? drawn.map(([x,y],i)=>[x+(anchor.corners[i][0]-x)*gain,y+(anchor.corners[i][1]-y)*gain]) : anchor.corners;
    const transform=Tracker.homography(drawn);
    ink.clearRect(0,0,w,h);
    if(!transform)return;
    const leg=state.route?.legs[0];
    if (!leg) {status(state.route?'Вы на месте':'Нет доступного пути',nodes[state.goal].name);return;}
    if (leg.kind!=='walk') {status(Routing.describe(nodes,leg,state.goal),'После перехода считайте метку на площадке другого этажа.');return;}
    const shapes=FloorAR.arrows(transform,nodes[state.position],state.route.legs,nodes,size,w,h);
    const scaleToScreen=Math.max(overlay.clientWidth/w,overlay.clientHeight/h);
    const cropX=(w-overlay.clientWidth/scaleToScreen)/2, cropY=(h-overlay.clientHeight/scaleToScreen)/2;
    const visible=shapes.filter(poly=>poly.some(([x,y])=>x>=cropX && x<=w-cropX && y>=cropY && y<=h-cropY));
    for (const polygon of visible) {
      ink.beginPath();polygon.forEach(([x,y],i)=>i?ink.lineTo(x,y):ink.moveTo(x,y));ink.closePath();
      ink.lineJoin='round';ink.strokeStyle='#143d38';ink.lineWidth=3.5;ink.stroke();
      ink.fillStyle='#76ffb0';ink.fill();ink.strokeStyle='#ffffff';ink.lineWidth=1;ink.stroke();
    }
    status(visible.length?'Дальше — '+nodes[leg.to].name:'Захватите больше пола',visible.length?
      nodes[state.position].name+' · '+Math.round(leg.weight)+' м до следующей точки.':'Отведите телефон чуть дальше, сохраняя метку в кадре.');
  }
  function mode(plan) {
    state.plan=plan;byId('plan').hidden=!plan;byId('stage').hidden=plan;
    label('switch',plan?'Открыть камеру':'Показать план');
    if (plan) {stop();showPlan();status(state.position?'Маршрут от последней метки':'План этажей',describePosition());}
    else start();
  }
  byId('results').onclick=e=>{
    const row=e.target.closest('[data-place]');if(!row)return;
    state.goal=row.dataset.place;state.position=state.route=null;state.floor=nodes[state.goal].floor;
    label('destination',nodes[state.goal].name+' · '+state.floor+' этаж');
    byId('catalog').hidden=true;nav.hidden=false;mode(false);
  };
  byId('query').oninput=renderResults;byId('retry').onclick=start;
  byId('switch').onclick=()=>mode(!state.plan);
  byId('floors').onclick=e=>{if(e.target.dataset.floor){state.floor=+e.target.dataset.floor;showPlan();}};
  const nativeScreen=()=>document.fullscreenElement||document.webkitFullscreenElement;
  function screen(on) {label('expand',on?'Свернуть':'На весь экран');byId('expand').setAttribute('aria-pressed',String(on));nav.classList.toggle('expanded',on);}
  async function exitScreen() {
    if(nativeScreen()) await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
    screen(false);
  }
  byId('expand').onclick=async()=>{
    if(nav.classList.contains('expanded'))return exitScreen();
    screen(true);
    try {await (nav.requestFullscreen||nav.webkitRequestFullscreen).call(nav);}
    catch {nav.scrollIntoView();}
  };
  for(const name of ['fullscreenchange','webkitfullscreenchange']) document.addEventListener(name,()=>screen(Boolean(nativeScreen())));
  byId('back').onclick=async()=>{
    stop();await exitScreen();nav.hidden=true;byId('catalog').hidden=false;
    byId('query').focus({preventScroll:true});
  };
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && !nav.hidden && !state.plan){stop();status('Камера остановлена','Для продолжения включите камеру.');}
  });
  addEventListener('pagehide',stop);
  renderResults();
})();
