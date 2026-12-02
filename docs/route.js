(() => {
  function search(places, query) {
    const normalize = value => value.toLocaleLowerCase('ru').replaceAll('ё', 'е').trim();
    return places.filter(place => normalize(place.name + ' ' + place.category).includes(normalize(query)));
  }

  function shortestRoute(nodes, links, start, goal, stepFree = false) {
    if (!nodes[start] || !nodes[goal]) return null;
    const adjacent = new Map(Object.keys(nodes).map(id => [id, []]));
    for (const link of links) {
      if (stepFree && link.kind === 'stairs') continue;
      adjacent.get(link.from).push([link.to, link]);
      adjacent.get(link.to).push([link.from, link]);
    }
    const distance = new Map([[start, 0]]);
    const previous = new Map();
    const remaining = new Set(adjacent.keys());
    while (remaining.size) {
      let current;
      let best = Infinity;
      for (const id of remaining) {
        const d = distance.get(id) ?? Infinity;
        if (d < best) { current = id; best = d; }
      }
      if (!current) return null;
      if (current === goal) {
        const path = [goal];
        const legs = [];
        for (let id = goal; id !== start;) {
          const {from, link} = previous.get(id);
          legs.unshift({from, to: id, kind: link.kind, weight: link.weight});
          path.unshift(from);
          id = from;
        }
        return {path, legs, cost: best, metres: legs.reduce((sum, leg) => sum + (leg.kind === 'walk' ? leg.weight : 0), 0)};
      }
      remaining.delete(current);
      for (const [next, link] of adjacent.get(current)) {
        const alternative = best + link.weight;
        if (remaining.has(next) && alternative < (distance.get(next) ?? Infinity)) {
          distance.set(next, alternative);
          previous.set(next, {from: current, link});
        }
      }
    }
    return null;
  }

  function describe(nodes, leg, goal) {
    if (!leg) return 'Вы на месте · ' + nodes[goal].name;
    const next = nodes[leg.to];
    if (leg.kind === 'lift') return 'На лифте на ' + next.floor + '-й этаж';
    if (leg.kind === 'stairs') return 'По лестнице на ' + next.floor + '-й этаж';
    return 'Дойдите до точки «' + next.name + '» · ' + Math.round(leg.weight) + ' м';
  }

  function turnTo(camera, target) {
    const bearing = Math.atan2(target.x - camera.x, target.z - camera.z);
    const delta = camera.heading - bearing;
    const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
    const degrees = Math.abs(angle * 180 / Math.PI);
    const label = degrees < 35 ? 'Идите прямо' : degrees > 145 ? 'Развернитесь' :
      angle > 0 ? 'Поверните направо' : 'Поверните налево';
    return {angle, label};
  }

  const api = {search, shortestRoute, describe, turnTo};
  if (typeof module !== 'undefined') module.exports = api;
  else window.Routing = api;
})();
