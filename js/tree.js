// 160 × 180 istasyon pikseli. Görev sayacı aynı zamanda ağacın büyüme evresidir.
const names = ['Kırık ağaç', 'Çürük ağaç', 'Filizlenen çam', 'Çam ağacı',
  'Süslü çam', 'Işıklı yılbaşı ağacı', 'Parlayan yılbaşı ağacı', 'Yıldızlı yılbaşı ağacı'];
const ink = '#09132e';
const gold = '#ffbc42';
const bulbs = [];
for (const [y,w] of [[55,15],[76,24],[96,34],[116,44]]) {
  for (let i=-w; i<=w; i+=2) {
    const dy = 7*(1-(i/w)**2) + i*.08;
    bulbs.push([80+i, Math.round(y+dy), (i+w)%10===0]);
  }
}

function glow(c,x,y,r,color) {
  const g = c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color); g.addColorStop(1,'transparent');
  c.fillStyle = g; c.fillRect(x-r,y-r,2*r,2*r);
}
function shape(c,points,fill,stroke=ink,width=2) {
  c.beginPath();
  for (let i=0;i<points.length;i+=2) c.lineTo(points[i],points[i+1]);
  c.closePath();
  if (stroke) { c.strokeStyle=stroke; c.lineWidth=width; c.stroke(); }
  c.fillStyle=fill; c.fill();
}

function paintTree(c,level) {
  const box = (x,y,w,h,color) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
  c.lineJoin='round';
  c.fillStyle='#07133d88';
  c.beginPath(); c.ellipse(82,163,48,9,0,0,Math.PI*2); c.fill();
  // Kırık gövde ve kuru dallar.
  for (const [x,y,a,b] of [[76,120,51,103],[85,109,110,87],[79,94,58,73],[81,82,99,63]]) {
    if (!level && y<100) continue;
    for(const [color,width] of [[ink,8],['#905038',4]]) {
      c.strokeStyle=color; c.lineWidth=width;
      c.beginPath();c.moveTo(x,y);c.lineTo(a,b+7);c.lineTo(a-1,b);c.stroke();
    }
  }
  shape(c,[69,151,75,93,80,99,84,88,87,101,90,151],'#87422d');
  if(level) shape(c,[73,108,75,59,81,50,86,57,88,108],'#87422d');
  box(76,101,4,42,'#cc783a');box(81,122,3,14,'#542536');
  if(!level) {
    shape(c,[75,93,80,99,84,88,87,101,82,104,75,100],'#ffbb69',null);
    shape(c,[71,113,52,101,47,83,52,86,56,98,72,104],'#a25437');
    shape(c,[88,122,110,112,120,97,124,99,116,115,127,111,125,117,92,129],'#925031');
    shape(c,[41,155,23,135,28,132,41,141,39,127,44,128,48,144,55,150],'#a25437');
    box(54,158,6,3,'#ec9646'); box(110,161,9,3,'#be6539');
  }
  // Gölgeli ve aydınlık dallar alttan üste katmanlanır.
  const brown = ['#482638','#7c4031','#ad6032','#d69a46'];
  const green = ['#082337','#094439','#137055','#279464'];
  for(let tier=0;level && tier<5;tier++) {
    if (level===1 && tier===4) break;
    const w = [55,46,36,26,17][tier];
    const y = 134-tier*19;
    const top = y-(tier===4?30:39);
    const palette = level===1 || (level===2 && tier<2) ? brown : green;
    for(const side of [-1,1]) {
      c.save(); c.translate(80,y); c.scale(side,1);
      const bare = level<3;
      if (bare && side===1 && tier===2) { c.restore(); continue; }
      const length = bare ? Math.round(w*.73) : w;
      const h = y-top;
      const pts=[-2,-h,length*.42,-h*.42,length*.39,-h*.34,length*.72,-h*.22,
        length*.67,-h*.15,length,0,length-10,0,length-6,5,length*.43,1,length*.53,7,0,4];
      shape(c,pts,palette[0]);
      for(let j=0;j<4;j++) {
        const x=Math.round(length*(1-j*.26)), tip= -j*2 + (j%2)*4;
        const start=Math.round(-h*(.78-j*.09));
        shape(c,[-2,start,x*.52,start*.48,x,tip,x-9,tip-2,x-6,tip+1,-1,tip-5],palette[1],null);
        shape(c,[-1,start,x*.67,start*.26,x-2,tip-2,x*.55,tip-6,x*.65,tip-3,0,tip-10],palette[2],null);
        box(Math.floor(x*.68),tip-8,4,3,palette[3]);
      }
      if (!bare || tier>=2) {
        shape(c,[0,-h, length*.47,-h*.4,length*.31,-h*.45,length*.37,-h*.3,0,-h*.54],
          level===1?'#eda754':'#66ce98',null);
      }
      c.restore();
    }
  }
  if(level===2) {
    for(const [x,y] of [[46,128],[105,117],[81,136],[108,135],[58,94]]) {
      shape(c,[x,y,x-6,y-7,x,y-5,x+5,y-10,x+4,y-2],'#92e275');
    }
  }
  // Perçinli saksı.
  shape(c,[56,146,104,146,100,164,60,164],'#323d77');
  box(63,151,33,10,'#57669a');box(65,151,3,10,'#899ed1');
  shape(c,[54,143,106,143,106,150,54,150],'#738ec9');
  box(56,144,48,2,'#cadcfd');
  box(72,153,16,6,ink);box(74,154,12,3,level>=3?'#74ffdb':gold);
  if(level>=4) {
    for(const [x,y] of bulbs) box(x,y,3,2,'#d79536');
    for(const [i,[x,y]] of [[79,46],[69,68],[91,72],[57,90],[83,86],[104,96],[72,108],[94,112],[44,127],[62,133],[86,132],[116,127]].entries()) {
      box(x-1,y-7,3,4,gold);
      box(x-4,y-4,9,9,ink);box(x-5,y-2,11,5,ink);
      box(x-3,y-3,7,7,['#fa3154','#ffae2f','#7e89ff'][i%3]);box(x-2,y-2,3,2,'#fff4db');
    }
  }
}

function lights(c,t,bright) {
  for(const [x,y,on] of bulbs) {
    if(!on) continue;
    c.globalAlpha=.78+.22*Math.sin(t*3+x*.2+y);
    glow(c,x,y,bright ? 14 : 6,'#ff9e22dc');
    c.fillStyle=bright ? '#fff8ac' : gold; c.fillRect(x-1,y-1,4,4);
  }
  c.globalAlpha=1;
}
function star(c,t,scale) {
  c.save(); c.translate(80,21); c.scale(scale,scale);
  glow(c,0,0,30+3*Math.sin(4*t),'#ffd342ea');
  shape(c,[0,-15,4,-5,15,-4,7,3,9,13,0,8,-9,13,-7,3,-15,-4,-4,-5],gold,'#a94b1c',3);
  shape(c,[0,-11,2,-2,10,-2,4,2,5,8,0,5,-5,8,-4,2,-10,-2,-2,-2],'#fff7ba',null);
  c.restore();
}

function sparkle(c,x,y,size) {
  c.fillStyle='#fff8cf';
  c.fillRect(x-size,y-1,2*size,2); c.fillRect(x-1,y-size,2,2*size);
}
function sweep(c,progress) {
  const y = 171 - progress*164;
  c.save();
  c.globalAlpha = Math.sin(Math.PI*progress);
  glow(c,80,y,66,'#a1ffebcf');
  for(let i=0;i<30;i++) {
    const x = 80+Math.round(Math.sin(i*31+progress*5)*(12+((i*23)%47)));
    const dy = Math.round(y+Math.sin(i*44+progress*7)*14+i%6*4);
    if(i%4===0) sparkle(c,x,dy,3+i%5);
    else { c.fillStyle=i%2?gold:'#bcfffd'; c.fillRect(x,dy,3,3); }
  }
  c.restore();
}

export function createTree(canvas,reduced) {
  const c = canvas.getContext('2d');
  const layers = names.slice(0,6).map((_,i) => {
    const layer = document.createElement('canvas');
    layer.width=160; layer.height=180;
    paintTree(layer.getContext('2d'),i);
    return layer;
  });
  let current=0, target=0, progress=0, time=0;
  function draw() {
    c.clearRect(0,0,160,180);
    c.drawImage(layers[Math.min(5,current)],0,0);
    if(current>=5) lights(c,time,current>=6);
    if(current===7) star(c,time,1);
    if(progress>0) {
      if(current<6) {
        c.save();
        c.beginPath(); c.rect(0,Math.floor(171-progress*164),160,180); c.clip();
        c.clearRect(0,0,160,180);
        c.drawImage(layers[Math.min(5,current+1)],0,0);
        if(current>=4) lights(c,time,current===5);
        c.restore();
      } else if(progress>.65) {
        const u = (progress-.65)/.35;
        star(c,time,Math.min(1,u*2)+.18*Math.sin(Math.PI*u));
      }
      sweep(c,progress);
    }
  }
  function set(n,reset=false) {
    if (!reset && n===target) return;
    target=n;
    canvas.setAttribute('aria-label',names[n]);
    if (reset || reduced || n<current) {
      current=n; progress=0;
      draw();
    }
  }
  function tick(dt) {
    if(reduced || (current===target && current<5)) return;
    time+=dt;
    if(current<target) {
      progress+=dt/1.35;
      if(progress>=1) { current++; progress=0; }
    }
    draw();
  }
  return {set,tick};
}
