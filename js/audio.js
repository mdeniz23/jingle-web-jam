// Original eight-bar score. Schedule short phrases on the audio clock.
const chords = [[50,57,61,66],[47,54,62,66],[43,50,59,62],[45,52,61,64],
  [50,57,62,66],[42,49,57,64],[43,50,59,66],[45,52,59,61]];
const melody = [
  78,0,81,0,85,83,81,0, 78,0,74,0,0,76,78,0,
  79,0,83,0,81,0,78,0, 76,0,0,73,76,0,0,0,
  74,0,78,81,86,0,85,0, 81,0,76,0,78,0,0,0,
  79,0,78,0,74,0,71,0, 73,0,76,0,81,0,0,0
];
const hz = n => 440 * 2 ** ((n-69)/12);
export function soundtrack(button, home) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) { home.hidden = button.hidden = true; return { updateAudio() {}, footstep() {} }; }
  let ctx, master, noise, next = 0, step = 0, mode = '', last = null;
  let muted = false;
  try { muted = window.localStorage.getItem('aurora-muted') === '1'; } catch {}
  function level() {
    button.textContent = muted ? 'Ses kapalı' : 'Ses açık';
    button.setAttribute('aria-pressed', String(!muted));
    home.setAttribute('aria-pressed', String(!muted));
    home.setAttribute('aria-label', muted ? 'Sesi aç' : 'Sesi kapat');
    if (ctx) master.gain.setTargetAtTime(muted || document.hidden || mode === 'pause' ? 0 : .34,ctx.currentTime,.025);
  }
  function tone(n, at, len, volume, type='sine', end=n) {
    const src = type === 'noise' ? ctx.createBufferSource() : ctx.createOscillator();
    const gain = ctx.createGain();
    if (type === 'noise') {
      src.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.frequency.value = hz(n);
      src.connect(filter).connect(gain);
    } else {
      src.type = type;
      src.frequency.setValueAtTime(hz(n),at);
      src.frequency.exponentialRampToValueAtTime(hz(end),at+len);
      src.connect(gain);
    }
    gain.connect(master);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(volume,at+Math.min(.02,len/5));
    gain.gain.exponentialRampToValueAtTime(.0001,at+len);
    src.start(at); src.stop(at+len+.01);
  }
  function play() {
    if (!mode || mode === 'pause' || muted || document.hidden || ctx.state !== 'running') return;
    next = Math.max(next,ctx.currentTime);
    while (next < ctx.currentTime+.13) {
      const urgent = mode === 'alert' || mode === 'final' || mode === 'critical', dark = mode === 'lost' || mode === 'depot';
      const beat = mode==='critical' ? .125 : mode==='final' ? .16 : urgent ? .18 : dark ? .44 : mode === 'outside' ? .38 : .31;
      const c = chords[step >> 3], i = step%8;
      if (!i) tone(c[0]-12,next,beat*9,.14,'triangle');
      if (i%2===0) tone(c[[1,2,3,2][i/2]],next,beat*5,.055);
      if (urgent) tone(i%2 ? 40 : 45,next,.17,.09,'triangle',30);
      const n = dark ? (i===2 ? c[2] : 0) : melody[step];
      if (n && !urgent) {
        tone(n,next,beat*4,.066);
        tone(n+12,next,.26,.018,'triangle');
        if (mode==='win') tone(n+7,next+.09,.6,.028);
      }
      step=(step+1)%64;
      next+=beat;
    }
  }
  function unlock() {
    if (muted) return;
    if (!ctx) {
      ctx = new Context();
      master = ctx.createGain(); master.gain.value=0; master.connect(ctx.destination);
      noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1;
      level();
      setInterval(play,60);
    }
    if (ctx.state==='suspended') ctx.resume().catch(()=>{});
  }
  function chime(notes, len=.38, volume=.11) {
    if (ctx && !muted) notes.forEach((n,i)=>tone(n,ctx.currentTime+i*.105,len,volume,'triangle'));
  }
  level();
  home.onclick=button.onclick=()=>{
    muted=!muted;
    try { window.localStorage.setItem('aurora-muted',muted?'1':'0'); } catch {}
    unlock(); level(); chime([74,81]);
  };
  document.addEventListener('visibilitychange',level);
  for (const name of ['pointerdown','keydown']) document.addEventListener(name,unlock,true);
  document.addEventListener('click',e=>{
    const b=e.target.closest?.('button');
    if (!ctx || muted || !b || b===button || b===home) return;
    if (b.matches('.fire button.lit,.fire button.low')) tone(94,ctx.currentTime,.38,.18,'noise');
    else if (b.matches('.patches button')) {
      tone(58,ctx.currentTime,.12,.22,'noise');
      queueMicrotask(()=>chime(b.classList.contains('ok')?[65,77]:[48,43]));
    } else chime([76],.08,.06);
  },true);
  function footstep(surface) {
    if (!ctx || muted || document.hidden || mode === 'pause') return;
    const at = ctx.currentTime, snow = surface === 'snow';
    const pitch = (surface === 'depot' ? 47 : 52) + Math.random()*3;
    tone(pitch, at, .11, snow ? .065 : .115, 'triangle', pitch-14);
    tone(snow ? 86 : 75, at, snow ? .17 : .07, snow ? .095 : .055, 'noise');
    if (!snow) tone(pitch+22, at+.018, .065, .024, 'sine', pitch+19);
  }
  function updateAudio(s,ui,p,done,clock) {
    const count=s.countdown==null ? null : Math.ceil(s.countdown/s.rate);
    const modeNow = ui.paused ? 'pause' : s.launched ? 'win' : s.failed ? 'lost' :
      !ui.started ? 'home' : clock.urgent ? (clock.seconds<=15 ? 'critical' : 'final') : s.storm || count!==null || s.events.length ? 'alert' : p?.room;
    if (mode!==modeNow) {
      mode=modeNow; level();
      if (mode==='win' || mode==='lost') {
        step=0; chime(mode==='win'?[62,66,69,74,81,86]:[66,62,59,54],1.25);
      } else if (mode==='alert' || mode==='final') chime([69,76,69],.24);
    }
    if (last && ui.started && !ui.ended && !ui.paused) {
      if (done>last.done) chime([74,78,81,86]);
      else if (count!==null && last.count!==count) chime([count<=3?86:74],.2);
      else if (clock.urgent && last.seconds!==clock.seconds && ctx) {
        tone(47,ctx.currentTime,.25,.28,'sine',30);
        tone(42,ctx.currentTime+.14,.17,.16,'sine',28);
        if (clock.seconds<=10) chime([81],.12,.13);
      }
      else if (p?.room!==last.room && ctx) tone(48,ctx.currentTime,.45,.14,'triangle',72);
      else if (s.events.length<last.events && s.missed===last.missed) chime([69,76,81]);
      else if (ui.modal && ui.modal!==last.modal) chime([62,69],.19);
    }
    last={done,count,seconds:clock.seconds,room:p?.room,events:s.events.length,missed:s.missed,modal:ui.modal};
  }
  return { updateAudio, footstep };
}
