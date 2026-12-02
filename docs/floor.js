(() => {
  const vision = typeof module === 'undefined' ? window.Tracker : require('./tracker.js');
  const {project, homography} = vision;
  // A floor marker and the route share the same horizontal axes. All lengths are metres.
  function arrows(transform, origin, legs, nodes, size, width, height) {
    const shapes = [];
    let distance = 0;
    for (const leg of legs) {
      if (leg.kind !== 'walk' || distance >= 4) break;
      const a = nodes[leg.from], b = nodes[leg.to];
      const dx = (b.x - a.x) / leg.weight, dz = (b.z - a.z) / leg.weight;
      for (let at = 0.18; at < leg.weight && at + distance <= 4; at += 0.38) {
        const length = 0.11;
        const polygon = [[0,1],[-0.74,-0.28],[-0.27,-0.1],[-0.27,-0.72],
          [0.27,-0.72],[0.27,-0.1],[0.74,-0.28]].map(([side, ahead]) => {
          const x = a.x + dx * (at + ahead * length) - dz * side * length;
          const z = a.z + dz * (at + ahead * length) + dx * side * length;
          const u = (x - origin.x) / size + 0.5, v = (z - origin.z) / size + 0.5;
          if (transform[6]*u + transform[7]*v + 1 <= 0.08) return null;
          return project(transform, u, v);
        });
        if (polygon.some(p => !p || !p.every(Number.isFinite))) continue;
        if (polygon.some(([x,y]) => x>=0 && x<=width && y>=0 && y<=height)) shapes.push(polygon);
      }
      distance += leg.weight;
    }
    return shapes;
  }

  function horizontal(h, width, height, beta, gamma, rotation) {
    const f=0.9*Math.max(width,height);
    const column=(i,k)=>[(h[i]-width*h[k]/2)/f,(h[i+3]-height*h[k]/2)/f,h[k]];
    const a=column(0,6), b=column(1,7);
    const n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const rad=Math.PI/180, pitch=beta*rad, roll=gamma*rad, r=rotation*rad;
    const gx=-Math.cos(pitch)*Math.sin(roll), gy=Math.sin(pitch), gz=Math.cos(pitch)*Math.cos(roll);
    const up=[gx*Math.cos(r)-gy*Math.sin(r), -gx*Math.sin(r)-gy*Math.cos(r), -gz];
    return Math.abs(n.reduce((sum,value,i)=>sum+value*up[i],0))/Math.hypot(...n)>0.76;
  }

  // Follow textured patches next to the last observed floor marker for a short hand-off.
  function patches(image, h) {
    const {width:w, height:t, data} = image;
    const points = [];
    const radius = 3;
    for (let v = -2; v <= 3; v += 0.5) for (let u = -2; u <= 3; u += 0.5) {
      if (h[6]*u + h[7]*v + 1 < 0.25 || (u >= 0 && u <= 1 && v >= 0 && v <= 1)) continue;
      const [x,y] = project(h,u,v).map(Math.round);
      if (x < 15 || y < 15 || x >= w-15 || y >= t-15) continue;
      if (points.some(p => Math.hypot(x-p.x,y-p.y)<10)) continue;
      const values = [];
      for (let j=-radius;j<=radius;j++) for (let i=-radius;i<=radius;i++) values.push(data[4*((y+j)*w+x+i)+1]);
      const mean = values.reduce((a,b)=>a+b)/values.length;
      if (values.reduce((s,n)=>s+(n-mean)**2,0)/values.length > 140) points.push({x,y,values});
      if (points.length === 36) return points;
    }
    return points;
  }

  function trackPatches(features, image, oldCorners) {
    const matches = [];
    const {width:w,height:t,data} = image;
    for (const p of features) {
      let best = Infinity, second = Infinity, target;
      for (let dy=-9;dy<=9;dy++) for (let dx=-9;dx<=9;dx++) {
        const x=p.x+dx, y=p.y+dy;
        if (x<3 || y<3 || x>=w-3 || y>=t-3) continue;
        let error=0, k=0;
        for (let j=-3;j<=3;j++) for (let i=-3;i<=3;i++) error+=Math.abs(p.values[k++]-data[4*((y+j)*w+x+i)+1]);
        if (error<best) { second=best; best=error; target=[x,y]; }
        else if (error<second) second=error;
      }
      if (best<49*17 && best<second*0.86) matches.push({a:[p.x,p.y], b:target});
    }
    if (matches.length<6) return null;
    // Local translation only. Reject turns, scale changes and mixed motion beyond the residual budget.
    const median = values => values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
    const dx=median(matches.map(m=>m.b[0]-m.a[0])), dy=median(matches.map(m=>m.b[1]-m.a[1]));
    const stable=matches.filter(m=>Math.hypot(m.b[0]-m.a[0]-dx,m.b[1]-m.a[1]-dy)<1.6);
    if (stable.length<Math.max(6,matches.length*0.78)) return null;
    const xs=stable.map(m=>m.a[0]), ys=stable.map(m=>m.a[1]);
    if (Math.max(...xs)-Math.min(...xs)<32 || Math.max(...ys)-Math.min(...ys)<26) return null;
    const corners=oldCorners.map(([x,y])=>[x+dx,y+dy]);
    return {corners,h:homography(corners)};
  }
  // Estimate translation and changes in perspective separately: a moving phone
  // should respond quickly without amplifying one-pixel corner noise into a distant turn.
  function smoothCorners(previous, measured, elapsed) {
    const deltas=measured.map(([x,y],i)=>[x-previous[i][0],y-previous[i][1]]);
    const dx=deltas.reduce((sum,p)=>sum+p[0],0)/4, dy=deltas.reduce((sum,p)=>sum+p[1],0)/4;
    const gain=(motion,noise)=>{
      const tau=motion<noise ? 170 : motion>noise*4 ? 12 : 65;
      return 1-Math.exp(-Math.max(1,elapsed)/tau);
    };
    const translation=gain(Math.hypot(dx,dy),1.5);
    const deformation=gain(Math.max(...deltas.map(p=>Math.hypot(p[0]-dx,p[1]-dy))),2.1);
    return previous.map(([x,y],i)=>[
      x+translation*dx+deformation*(deltas[i][0]-dx),
      y+translation*dy+deformation*(deltas[i][1]-dy)
    ]);
  }
  const api = {arrows, patches, trackPatches, horizontal, smoothCorners};
  if (typeof module !== 'undefined') module.exports=api;
  else window.FloorAR=api;
})();
