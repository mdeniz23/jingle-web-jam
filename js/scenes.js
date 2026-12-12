export const epilogueDuration = win => win ? 16 : 12;
const thoughtLines = [
  'Kurabiyeleri bulmak çok zor oldu,',
  'böyle bir etkinlik yapana kadar',
  'farketmemiştim.',
];
export const fatherThought = thoughtLines.join(' ');

// Masadaki tabağın üstüne şekerlemeli zencefilli kurabiyeler.
function christmasCookies(c) {
  const palette = { x:'#53213a', b:'#ad5123', g:'#f49d41', w:'#fff7d8', r:'#e82e42', v:'#259567' };
  const stamp = (x,y,rows) => rows.forEach((row,j) => {
    [...row].forEach((pixel,i) => {
      if (pixel === '.') return;
      c.fillStyle = palette[pixel];
      c.fillRect(x+i*2, y+j*2, 2, 2);
    });
  });
  stamp(465,234,[
    '......x......','.....xgx.....','.....xwx.....','....xgwgx....',
    'xxxxgwwwgxxxx','xgwwwgrwwwggx','.xgwgggggwgx.','..xgwgggwgx..',
    '...xwgwgwx...','..xgwwgwwgx..','..xwgxxxgwx..','.xgxx...xxgx.','.xx.......xx.',
  ]);
  stamp(493,229,[
    '......x......','.....xgx.....','....xgvgx....','...xgvwvgx...',
    '..xgvvvvrgx..','..xxgwwwgxx..','..xgvvrvvgx..','.xgvwvvvwvgx.',
    '.xxgwwwwwgxx.','.xgvvvrvvvgx.','xgvrvvvvvwvgx','xgwwwwwwwwwgx',
    'xxxxxbbbxxxxx','.....xxx.....',
  ]);
  stamp(519,232,[
    '....xxxxx....','...xgggggx...','...xgxgxgx...','...xggwggx...',
    '....xgggx....','.xxxgggggxxx.','xgwgggrgggwgx','xgbxgggggxbgx',
    '.xxxggvggxxx.','...xgggggx...','..xgggxgggx..','..xwwwxwwwx..',
    '..xggxxxggx..','..xxx...xxx..',
  ]);
}

function drawThought(c, time) {
  c.save();
  c.globalAlpha = Math.min(1,(time-8)*3);
  const ink = '#211b42', paper = '#fff8e7';
  function cloud(offset,fill) {
    c.save(); c.translate(0,offset);
    c.beginPath();
    c.moveTo(319,102);
    c.bezierCurveTo(274,106,263,51,298,42);
    c.bezierCurveTo(303,11,344,5,372,17);
    c.bezierCurveTo(405,1,458,9,482,14);
    c.bezierCurveTo(526,2,570,9,593,15);
    c.bezierCurveTo(628,4,671,10,686,19);
    c.bezierCurveTo(728,8,756,26,759,45);
    c.bezierCurveTo(793,64,772,105,736,103);
    c.bezierCurveTo(712,131,667,116,643,113);
    c.bezierCurveTo(591,130,561,114,535,117);
    c.bezierCurveTo(484,127,451,115,425,114);
    c.bezierCurveTo(386,124,337,127,319,102);
    c.closePath();
    c.fillStyle = fill; c.fill();
    c.lineWidth = 4; c.strokeStyle = ink; c.stroke();
    c.restore();
  }
  cloud(4,'#cba483');
  cloud(0,paper);
  for(const [x,y,r] of [[266,80,10],[245,88,5]]) {
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2);
    c.fillStyle = paper; c.fill(); c.lineWidth = 3; c.stroke();
  }
  c.fillStyle = ink;
  c.textAlign = 'center';
  c.font = 'bold 23px Arial, sans-serif';
  thoughtLines.forEach((line,i) => c.fillText(line,525,44+i*28,437));
  c.restore();
}

// İstasyon planı, oyuncunun bıraktığı gerçek onarım durumunu kullanır.
export function drawEpilogue(c, time, art, win = false) {
  const {station, vapor, patches, crew, hues} = art;
  const family = win ? art.reunion : art.family;
  c.save();
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#060b22';
  c.fillRect(0, 0, 800, 450);
  if (time < 4.5 && station.naturalWidth) {
    c.save();
    const zoom = 1.19 + time * .018;
    c.translate(400, 225);
    c.scale(zoom, zoom);
    c.translate(-845,-185);
    c.drawImage(station,0,0);
    if (art.flag) c.drawImage(art.flag,1049,119,90,108);
    if (!win) c.drawImage(vapor,810,0);
    for (const p of patches) {
      if (!p.naturalWidth || !p.classList.contains('on')) continue;
      c.drawImage(p, p.offsetLeft, p.offsetTop);
      if (p.id === 'fix_leak') {
        c.strokeStyle = '#ffdb47'; c.lineWidth = 5.6; c.beginPath();
        c.moveTo(852,154); c.lineTo(858,146); c.moveTo(862,142); c.lineTo(870,135); c.stroke();
      }
    }
    for (let i = 0; i < hues.length && crew.naturalWidth; i++) {
      const walk = Math.min(1, time / (win ? 3.5 : 1.4 + i * .22));
      const x = 606 + (4 - hues.length) * 42 + i * 54 - 54 * (1 - walk) ** 2 + (win ? 75 * walk : 0), y = 316 - (i % 2) * 22;
      const frame = walk < 1 ? Math.floor(time * 8) % 4 : 4 + Math.floor(time * 3 + i) % 4;
      const w = crew.naturalWidth / 8;
      c.fillStyle = '#0b123b88'; c.beginPath(); c.ellipse(x+31,y,28,6,0,0,Math.PI*2); c.fill();
      c.filter = 'hue-rotate(' + hues[i] + 'deg)';
      c.drawImage(crew, w * frame, 0, w, crew.naturalHeight, Math.round(x), y - 77, 65, 80);
      c.filter = 'none';
    }
    c.restore();
  } else if (family.naturalWidth) {
    c.drawImage(family,0,0,800,450);
    // Kar sadece pencerenin arkasında. Ağaçtaki ışıklar sırayla parıldar.
    c.save();
    c.beginPath(); c.rect(397, 0, 235, win ? 154 : 182); c.clip();
    for (let i=0; i<55; i++) {
      c.fillStyle = i%2 ? '#edfaff' : '#b3e5ffbb';
      c.fillRect(402 + i*83%221 + Math.sin(time+i)*4, (time*(9+i%14)+63*i)%184, 2,2);
    }
    c.restore();
    for (const [x,y] of [[52,23],[44,74],[102,108],[41,168],[20,211],[354,16],[467,18],[573,17]]) {
      const glow = c.createRadialGradient(x,y,0,x,y,18);
      glow.addColorStop(0,'#fff6bf'); glow.addColorStop(1,'#ff9a1200');
      c.globalAlpha = .45 + .38*Math.sin(time*3 + x);
      c.fillStyle = glow; c.fillRect(x-18,y-18,36,36);
    }
    if (win) {
      for (const [x,y,color] of [[430,128,'#84faff'],[543,98,'#ffce67'],[610,122,'#ff81f9']]) {
        const pulse = (time * .72 + x * .11) % 1;
        c.globalAlpha = Math.sin(pulse * Math.PI) * .85;
        c.fillStyle = color;
        for (let j=0; j<18; j++) {
          const angle = j*Math.PI/9, r = (x===543 ? 54 : 25)*Math.sqrt(pulse);
          c.fillRect(Math.round(x+Math.cos(angle)*r),Math.round(y+Math.sin(angle)*r+7*pulse),2,2);
        }
      }
    }
    c.globalAlpha = 1;
    if (win) {
      christmasCookies(c);
      if (time > 8) drawThought(c,time);
    }
  }
  c.fillStyle = '#030617';
  c.globalAlpha = Math.max(0,1-time*2,1-Math.abs(time-4.5)*2,(time - epilogueDuration(win) + .5)*2);
  c.fillRect(0,0,800,450);
  c.restore();
}

// Sonuç ekranı için piksel ölçeğinde Atlantik, Avrupa ve Afrika.
export function paintEarth(c) {
  c.save();
  c.translate(128, 128);
  const halo = c.createRadialGradient(0, 0, 102, 0, 0, 128);
  halo.addColorStop(0, '#79edff');
  halo.addColorStop(.22, '#348cff77');
  halo.addColorStop(1, '#214cf000');
  c.fillStyle = halo;
  c.fillRect(-128,-128,256,256);
  c.beginPath(); c.arc(0,0,104,0,Math.PI*2); c.clip();
  c.fillStyle = '#1764c7'; c.fillRect(-105,-105,210,210);
  function land(color, points) {
    c.fillStyle = color;
    c.beginPath();
    for (const [x,y] of points) c.lineTo(x,y);
    c.closePath(); c.fill();
  }
  // Atlantik kıyıları ve sığ sular.
  const africa = [[-16,-29],[-8,-34],[9,-34],[13,-29],[26,-27],[27,-30],[46,-27],[51,-16],[62,0],[73,-2],[69,7],[58,18],[54,28],[56,34],[48,39],[46,46],[39,53],[35,62],[25,66],[20,65],[15,54],[13,45],[16,37],[12,30],[13,22],[6,15],[8,9],[0,6],[-8,10],[-18,8],[-25,-1],[-29,-12],[-23,-22]];
  const europe = [[-16,-38],[-14,-45],[-4,-45],[-9,-52],[0,-55],[7,-62],[15,-63],[14,-57],[21,-57],[25,-63],[20,-68],[29,-77],[19,-78],[11,-71],[8,-66],[4,-69],[8,-78],[24,-88],[31,-87],[36,-80],[42,-82],[38,-89],[82,-87],[115,-48],[110,4],[94,-5],[88,-19],[78,-26],[69,-24],[77,-15],[62,-5],[48,-26],[35,-32],[38,-37],[48,-37],[43,-43],[33,-42],[26,-34],[22,-39],[16,-42],[11,-47],[12,-43],[18,-37],[15,-36],[7,-45],[2,-43],[-5,-44],[-8,-37]];
  const america = [[-108,-10],[-91,-6],[-77,1],[-75,6],[-65,8],[-54,17],[-58,28],[-65,33],[-68,44],[-75,50],[-77,60],[-82,65],[-84,83],[-103,55]];
  for (const points of [africa, europe, america]) {
    land('#48bc89', points);
    c.lineJoin = 'round'; c.lineWidth = 2; c.strokeStyle = '#5edabe'; c.stroke();
  }
  land('#b8c978',[[-23,-12],[-13,-26],[0,-30],[24,-24],[42,-24],[53,-4],[38,1],[23,-5],[17,0],[-9,-4]]);
  land('#e9cc84',[[-18,-14],[-5,-24],[11,-24],[22,-18],[40,-21],[48,-7],[30,-8],[9,-12],[3,-8]]);
  land('#208865',[[8,10],[23,4],[36,9],[40,21],[25,27],[17,20]]);
  land('#65cc91',[[65,30],[64,39],[60,45],[59,37]]);
  land('#80dca2',[[-9,-56],[-12,-61],[-10,-68],[-7,-67],[-7,-63],[-3,-56]]);
  land('#b6efff',[[-65,-87],[-32,-106],[-15,-97],[-24,-89],[-38,-85],[-46,-73],[-55,-76]]);
  land('#61bd93',[[-107,-27],[-92,-32],[-81,-47],[-72,-48],[-72,-58],[-83,-65],[-104,-50]]);
  // Kesik bulut şeritleri.
  for (let i=0;i<28;i++) {
    const x = i*59%211-108, y = i*37%197-95;
    for (let j=0;j<24;j++) {
      c.fillStyle = j%3 ? '#edffff9a' : '#bbecff66';
      c.fillRect(x+j+Math.floor(4*Math.sin(i*j)), y+Math.round(4*Math.cos(j/10+i)), 3+j%5, 1+j%3);
    }
  }
  const shade = c.createRadialGradient(-51,-56,12,-51,-56,161);
  shade.addColorStop(0,'#92faff3f'); shade.addColorStop(.48,'#08349518');
  shade.addColorStop(.74,'#091654ac'); shade.addColorStop(1,'#030822fa');
  c.fillStyle = shade; c.fillRect(-105,-105,210,210);
  c.strokeStyle = '#b2faff'; c.lineWidth = 3;
  c.beginPath(); c.arc(0,0,104,1.8,5.9); c.stroke();
  c.restore();
}
