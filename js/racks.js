import { boltOrder, turnRing, valveStart, valveSteps, valveGoal } from './engine.js?v=34';

export function rackPuzzle(root, key, depot, icon, submit) {
  const moves = [];
  const note = root.querySelector('output');
  const panel = root.querySelector('.mechanism');
  const buttons = () => [...panel.querySelectorAll('button')];
  function finish() {
    buttons().forEach(b => b.disabled = true);
    submit(moves);
  }
  if (key === 'sigorta') {
    const cards = depot.cards;
    panel.innerHTML = '<div class="memory">' + cards.map((_,i) =>
      `<button data-card="${i}" aria-label="Kart ${i+1}">?</button>`).join('') + '</div>';
    const tiles = buttons();
    let first = null, timer;
    tiles.forEach((b,i) => b.onclick = () => {
      if (timer || b.disabled) return;
      b.disabled = true;
      b.innerHTML = icon(cards[i]);
      b.classList.add('revealed');
      if (first === null) { first = i; return; }
      const pair = [first,i];
      first = null;
      if (cards[pair[0]] === cards[i]) {
        moves.push(...pair);
        pair.forEach(j => tiles[j].classList.add('taken'));
        note.textContent = moves.length / 2 + ' / 3';
        if (moves.length === cards.length) finish();
      } else {
        timer = setTimeout(() => {
          pair.forEach(j => {
            tiles[j].disabled = false;
            tiles[j].textContent = '?';
            tiles[j].classList.remove('revealed');
          });
          timer = null;
        }, 700);
      }
    });
    return () => clearTimeout(timer);
  }
  if (key === 'conta') {
    panel.innerHTML = '<div class="gasket">' + boltOrder.map((_,i) => {
      const a = i * Math.PI / 3;
      return `<button style="left:${50+42*Math.sin(a)}%;top:${50-42*Math.cos(a)}%">${boltOrder.indexOf(i)+1}</button>`;
    }).join('') + '</div>';
    buttons().forEach((b,i) => b.onclick = () => {
      if (boltOrder[moves.length] !== i) {
        moves.length = 0;
        buttons().forEach(el => el.disabled = false);
        note.textContent = 'Conta kaydı. 1’den başla.';
        return;
      }
      b.disabled = true;
      moves.push(i);
      note.textContent = moves.length + ' / 6';
      if (moves.length === 6) finish();
    });
    return;
  }
  if (key === 'valf') {
    let pressure = valveStart;
    panel.innerHTML = `<div class="gauge"><i></i><b style="left:${valveGoal/24*100}%"></b></div>
      <div class="rack-controls">${valveSteps.map(n => '<button>'+(n>0?'+':'')+n+'</button>').join('')}<button>Sıfırla</button></div>`;
    function paint() {
      panel.querySelector('i').style.width = pressure / 24 * 100 + '%';
      note.textContent = pressure + ' bar · Hedef ' + valveGoal + ' bar';
      valveSteps.forEach((n,i) => buttons()[i].disabled = pressure+n < 0 || pressure+n > 24);
    }
    paint();
    buttons().forEach((b,i) => b.onclick = () => {
      if (i === 2 || moves.length >= 128) {
        moves.length = 0;
        pressure = valveStart;
      } else {
        moves.push(i);
        pressure += valveSteps[i];
      }
      paint();
      if (pressure === valveGoal) finish();
    });
    return;
  }
  let rings = depot.rings;
  panel.innerHTML = '<div class="rotor">' + rings.map((_,i) =>
    `<i style="inset:${i*15}%"></i>`).join('') +
    '</div><div class="rack-controls"><button>Dış ↻</button><button>Orta ↻</button><button>İç ↻</button></div>';
  function paint() {
    panel.querySelectorAll('i').forEach((el,i) => {
      el.style.transform = 'rotate('+rings[i]*60+'deg)';
      el.classList.toggle('aligned', !rings[i]);
    });
    note.textContent = rings.filter(n => !n).length + ' / 3';
  }
  paint();
  buttons().forEach((b,i) => b.onclick = () => {
    rings = turnRing(rings,i);
    moves.push(i);
    // Altı tam adım başlangıç konumuna döner.
    if (moves.filter(n => n === i).length === 6)
      for (let j = 0; j < 6; j++) moves.splice(moves.indexOf(i),1);
    paint();
    if (rings.every(n => !n)) finish();
  });
}
