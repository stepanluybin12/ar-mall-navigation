(() => {
  const list = document.getElementById('marker-list');
  document.getElementById('print').addEventListener('click', () => window.print());
  const picker = document.getElementById('pick');
  for (const marker of Mall.markers) {
    const node = Mall.nodes[marker.node];
    const item = document.createElement('article');
    item.dataset.id = marker.id;
    picker.add(new Option(node.name + ' · ' + marker.id + ' · этаж ' + node.floor, marker.id));
    const title = document.createElement('h2');
    title.textContent = marker.id + ' · ' + node.name + ' · этаж ' + node.floor;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 630;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Метка ' + marker.id);
    const context = canvas.getContext('2d');
    context.fillStyle = '#000';
    context.fillRect(0, 0, 630, 630);
    context.fillStyle = '#fff';
    for (let index = 0; index < marker.code.length; index++) {
      if (marker.code[index] === '0') context.fillRect((index % 5 + 1) * 90, (Math.floor(index / 5) + 1) * 90, 90, 90);
    }
    const hint = document.createElement('p');
    hint.textContent = 'Верх листа ↑ к верху плана. Установка на полу в указанной точке. Чёрный квадрат 18 × 18 см.';
    item.append(title, canvas, hint);
    list.append(item);
  }
  function selectCard() {
    const id = location.hash.slice(1);
    picker.value = Mall.markers.some(m => m.id === id) ? id : Mall.markers[0].id;
    for (const item of list.children) item.classList.toggle('selected', item.dataset.id === picker.value);
  }
  picker.addEventListener('change', () => { location.hash = picker.value; });
  addEventListener('hashchange', selectCard);
  selectCard();
})();
