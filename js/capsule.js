import { CREW } from './data.js?v=36';
import { javaCheck, pilotMoves } from './engine.js?v=36';

const pinKeys = [1,2,3,4,5,6];
const switches = [8,4,2,1];
const directions = ['↑','←','→','↓'];

function controls(p,pin) {
  const button = (n,label,enabled=true,on=false) =>
    `<button type="button" data-step="${n}" class="${on?'lit':''}" ${enabled?'':'disabled'}>${label}</button>`;
  if (p.role==='ada') {
    return ['Rakamları soldan sağa gir. Yanlış tuş diziyi sıfırlar.',
      [...pin].map((n,i)=>`<b class="${i<p.value?'lit':''}">${n}</b>`).join(''),
      pinKeys.map(n=>button(n,n)).join('')];
  }
  if (p.role==='deniz') {
    return ['Anahtarları açıp kapatarak toplamı 13 ampere getir.',
      p.value+' / 13 A', switches.map(n=>button(n,n+' A',true,p.value & n)).join('')];
  }
  if (p.role==='elif') {
    return ['Giriş ve tahliyeyle basıncı 17 bara getir.',
      p.value+' / 17 bar', [-3,5].map(n=>button(n,n>0?'+5':'−3',p.value+n>=0 && p.value+n<=24)).join('')];
  }
  return ['Ok düğmeleriyle kapsülü yıldıza götür. Kırmızı hücreler kapalı.',
    '<div class="flight-grid">'+Array.from({length:9},(_,i)=>
      `<span class="${i===3||i===4?'block':''}">${p.value===i?'▲':i===2?'★':''}</span>`).join('')+'</div>',
    [-3,-1,1,3].map((d,i)=>button(d,directions[i],pilotMoves(p.value).includes(d))).join('')];
}

export function teamPanel(root,s,me,name,act) {
  const focused = root.querySelector('.own button:focus')?.dataset.step;
  const ready=s.checks.filter(p=>p.done).length;
  root.innerHTML=`<h2 id="dlg-title">Son kontrol · ${ready}/${s.checks.length}</h2>
    <p class="sub">Kendi renkli panelini tamamla. Tüm paneller hazır olunca kalkış kilidi açılır.</p>
    <div class="flight-panels">${s.checks.map(p=>{
      const [tip,readout,keys]=controls(p,s.pin);
      const mine=p.id===me;
      return `<section style="--crew:${CREW[p.role].color}" class="${mine?'own':''}">
        <strong>${name(p)}</strong>
        <div class="flight-display">${p.done?'✓ Hazır':readout}</div>
        ${p.done?'':`<small>${tip}</small><fieldset ${mine?'':'disabled'}>${keys}</fieldset>`}
      </section>`;
    }).join('')}</div>`;
  if (focused) root.querySelector(`.own [data-step="${focused}"]`)?.focus({preventScroll:true});
  root.querySelectorAll('.own [data-step]').forEach(b=>b.onclick=()=>act('step',{button:Number(b.dataset.step)}));
}

export function consolePanel(root,cache,act) {
  root.innerHTML=`<div class="solo-task terminal">
    <h2 id="dlg-title">Kapsül · Java konsolu</h2>
    <p>Tek satırlık bir Java komutuyla ekrana <b>Hello World</b> yazdır.</p>
    <form><div class="editor"><code>public class Main {<br>  public static void main(String[] args) {</code>
      <input aria-label="Java komutu" placeholder="Komutunu buraya yaz" maxlength="180" autocomplete="off" autocapitalize="off" spellcheck="false">
      <code>  }<br>}</code><output aria-live="polite"></output></div>
      <div class="actions"><button type="button" class="ghost-btn">İpucu</button><button class="primary">Çalıştır</button></div>
      <p class="java-help" aria-live="polite"></p></form></div>`;
  const input=root.querySelector('input'), output=root.querySelector('output');
  input.value=cache.code || '';
  input.oninput=()=>{cache.code=input.value;};
  const tips=['Ekrana yazdırmak için System.out.println kullan.',
    'Metni çift tırnak içinde paranteze koy. Satırı noktalı virgülle bitir.',
    'System.out.println("Hello World");'];
  const help=root.querySelector('.java-help');
  const next=root.querySelector('button[type=button]');
  function showTip() {
    help.textContent=tips[cache.tip-1] || '';
    next.disabled=cache.tip===tips.length;
    next.textContent='İpucu · '+(cache.tip||0)+'/3';
  }
  next.onclick=()=>{cache.tip=(cache.tip||0)+1;showTip();input.focus();};
  showTip();
  root.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    if (!javaCheck(input.value)) {
      output.textContent = !input.value.trim().endsWith(';') ? 'Satırın sonunda ; olmalı.' :
        !input.value.includes('"') ? 'Metni çift tırnak içine al.' : 'Komutu ve Hello World yazımını kontrol et.';
      return;
    }
    act('java',{source:input.value});
  };
}
