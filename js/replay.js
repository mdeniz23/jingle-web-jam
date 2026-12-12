// Yalnızca yerel görev penceresinin görünümü kaydedilir. Oda durumuna eklenmez.
const GAP = 1200;
const STEP = 100;
const MAX_BYTES = 16 * 1024 * 1024;
const timeLabel = ms => {
  const t = Math.floor(ms/1000);
  return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
};

export function createReplay(body,root) {
  const find = sel => root.querySelector(sel);
  const screen = find('.reel-screen'), scene = find('.reel-scene');
  const seek = find('input'), pause = find('.reel-pause'), speed = find('select');
  const cursor = find('.reel-pointer'), key = find('.reel-key');
  const scaled = document.createElement('canvas');
  scaled.width=400; scaled.height=200;
  let clips=[], active=null, used=0, previous=0, pointer=null, held='', keyAt=0;
  let raf=0, finished=null, frame=null, clock=0, paused=false, last=0, total=0;

  function begin(title) {
    end();
    active={title, frames:[], duration:0, interval:STEP, lastAt:0, touched:false};
    previous=performance.now();
    pointer=null;
    held='';
    capture(previous);
  }
  function capture(now) {
    if (!active) return;
    const frames=active.frames, before=frames.at(-1);
    const at=before ? before.at+Math.min(GAP,Math.max(0,now-previous)) : 0;
    const own=body.querySelector('.flight-panels .own');
    const source=own || body;
    let html=own ? '<div class="flight-panels">'+own.outerHTML+'</div>' : source.innerHTML;
    const input=source.querySelector('.terminal input');
    const value=input?.value || '';
    const canvas=source.querySelector('.gyro canvas, #field canvas');
    let picture='';
    if(canvas && canvas.toDataURL) {
      scaled.height=Math.round(scaled.width*canvas.height/canvas.width);
      scaled.getContext('2d').drawImage(canvas,0,0,scaled.width,scaled.height);
      picture=scaled.toDataURL('image/webp',.68);
    }
    const press=now-keyAt<350 ? held : '';
    const point=pointer && now-pointer.t<800 ? pointer : null;
    active.lastAt=now;
    if(before && before.html===html && before.value===value && before.picture===picture &&
       before.press===press && before.point===point) return;
    if(before?.html===html) html=before.html;
    const size=2*html.length + picture.length + 128;
    frames.push({at, html, picture, value, press, point, size});
    previous=now;
    used+=size;
    // Uzun görevlerde ilk ve son kareyi koruyup örnekleme sıklığını azalt.
    while(used>MAX_BYTES) {
      const longest=[...clips,active].reduce((a,b)=>a.frames.length>b.frames.length?a:b);
      if(longest.frames.length<4) {
        if(!clips.length) break;
        for(const f of clips.shift().frames) used-=f.size;
      } else {
        longest.frames=longest.frames.filter((f,i,all)=>{
          if(i%2===0 || i===all.length-1) return true;
          used-=f.size;
          return false;
        });
        longest.interval*=2;
      }
    }
  }
  function sample(now) {
    if(active?.touched && now-active.lastAt>=active.interval) capture(now);
  }
  function end() {
    if(!active) return;
    if(active.touched) {
      capture(performance.now());
      active.duration=Math.max(1800,active.frames.at(-1).at+1000);
      clips.push(active);
    } else {
      for(const f of active.frames) used-=f.size;
    }
    active=null;
  }
  function touch(e) {
    if(!active || e.target.closest?.('#leave-depot,#back-to-stock,.flight-panels section:not(.own)')) return;
    if(e.type==='pointermove' && !e.buttons && !e.target.closest?.('.gyro canvas, #field canvas')) return;
    active.touched=true;
    const now=performance.now();
    if(e.type.startsWith('pointer')) {
      const r=(body.querySelector('.flight-panels .own') || body).getBoundingClientRect();
      if(r.width && r.height) pointer={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,t:now,down:!!e.buttons};
    }
    if(e.type!=='pointermove') capture(now);
  }
  for(const type of ['pointerdown','pointermove','click','input','drop','change']) body.addEventListener(type,touch,true);
  window.addEventListener('keydown',e=>{
    if(!active || e.target?.tagName==='INPUT' || !/^(e|a|d|ArrowLeft|ArrowRight|ArrowUp|ArrowDown)$/i.test(e.key)) return;
    if(!body.querySelector('.breaker,.gyro,.tray-floor')) return;
    active.touched=true;
    held=e.key.replace('Arrow','').toUpperCase();
    keyAt=performance.now();
    if(!e.repeat) capture(keyAt);
  },true);

  function fit() {
    if(root.hidden) return;
    const w=scene.offsetWidth, h=scene.offsetHeight;
    if(w && h) scene.style.transform='translate(-50%,-50%) scale('+Math.min(1,screen.clientWidth/w,screen.clientHeight/h)+')';
  }
  window.addEventListener('resize',fit);
  function show() {
    let at=clock, i=0;
    while(i<clips.length-1 && at>=clips[i].duration) at-=clips[i++].duration;
    const clip=clips[i];
    const next=clip.frames.findLast(f=>f.at<=at) || clip.frames[0];
    seek.value=clock;
    find('.reel-time').textContent=timeLabel(clock)+' / '+timeLabel(total);
    if(next===frame) return;
    find('.reel-name').textContent=(i+1)+' / '+clips.length+' · '+clip.title;
    if(frame?.html!==next.html) {
      // Kopya pasif kalır. Canlı oyunun kimliklerini ve denetimlerini paylaşmaz.
      const template=document.createElement('template');
      template.innerHTML=next.html;
      template.content.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
      scene.querySelector('.reel-content').replaceChildren(template.content);
      fit();
    }
    const input=scene.querySelector('.terminal input');
    if(input) input.value=next.value;
    if(next.picture) {
      const cv=scene.querySelector('.gyro canvas, #field canvas');
      cv.style.background='center / cover url("'+next.picture+'")';
    }
    cursor.hidden=!next.point;
    if(next.point) {
      cursor.style.left=(next.point.x*100)+'%';
      cursor.style.top=(next.point.y*100)+'%';
      cursor.classList.toggle('down',next.point.down);
    }
    key.hidden=!next.press;
    key.textContent=next.press;
    frame=next;
  }
  function stop() {
    cancelAnimationFrame(raf);
    root.hidden=true;
    frame=null;
    scene.querySelector('.reel-content').replaceChildren();
    const cb=finished;
    finished=null;
    cb?.();
  }
  function play(now) {
    if(paused || !finished) return;
    clock+=Math.max(0,now-last)*Number(speed.value);
    last=now;
    if(clock>=total) { stop(); return; }
    show();
    raf=requestAnimationFrame(play);
  }
  function setPaused(on) {
    cancelAnimationFrame(raf);
    paused=on;
    pause.textContent=on?'Devam et':'Duraklat';
    last=performance.now();
    if(!on) raf=requestAnimationFrame(play);
  }
  pause.onclick=()=>setPaused(!paused);
  seek.oninput=()=>{clock=Number(seek.value);last=performance.now();show();};
  find('.reel-skip').onclick=stop;
  find('.reel-restart').onclick=()=>{clock=0;show();setPaused(false);};
  return {
    begin,end,sample,
    hasClips:()=>clips.length>0,
    start(name,done) {
      if(!clips.length) { done(); return; }
      finished=done;
      root.hidden=false;
      find('.reel-owner').textContent=name+' · Görev tekrarı';
      clock=0;
      total=clips.reduce((n,clip)=>n+clip.duration,0);
      seek.max=total;
      show();setPaused(false);
      pause.focus();
    },
    reset() {
      finished=null;
      stop();
      clips=[];active=null;used=0;
    }
  };
}
