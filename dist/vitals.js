import {easedValue} from './presentation-state.js?v=20261024-coop-hand2';

// The same DOM nodes survive a turn, so changes can finish even when the hand
// or battle log is rendered again during a multi-hit action.
const meters=new WeakMap();
const shields=new WeakMap();
export function updateShield(element,value,{label='護盾',motion=true,enemy=false}={}){
  if(!element)return;
  let badge=shields.get(element);
  if(!badge){
    element.classList.add('shield-badge');
    element.innerHTML='<svg aria-hidden="true"><use href="#i-shield"/></svg><strong class="shield-number"></strong>';
    badge={number:element.querySelector('.shield-number'),value,target:null,raf:0};shields.set(element,badge);
  }
  element.setAttribute('role','img');element.setAttribute('aria-label',`${label} ${value}`);
  element.title=`${label}：${value}。護盾會先抵擋傷害。${enemy?'敵方護盾會保留到被攻擊耗盡。':'未用完的護盾於敵方階段結束後消退；有壁壘時保留。'}`;
  const write=n=>{badge.value=n;badge.number.textContent=Math.round(n);element.dataset.empty=String(Math.round(n)===0);};
  if(badge.target===value)return;
  cancelAnimationFrame(badge.raf);const from=badge.value,first=badge.target===null;badge.target=value;
  element.classList.remove('shield-gain','shield-loss');
  if(first||!motion){write(value);return;}
  void element.offsetWidth;element.classList.add(value>from?'shield-gain':'shield-loss');const start=performance.now();
  function frame(now){const t=Math.min(1,(now-start)/560);write(easedValue(from,value,t));if(t<1)badge.raf=requestAnimationFrame(frame);else{write(value);element.classList.remove('shield-gain','shield-loss');}}
  badge.raf=requestAnimationFrame(frame);
}
export function updateMeter(element,value,max,{shield=false,label='',motion=true}={}){
  if(!element)return;
  let meter=meters.get(element);
  if(!meter){
    element.classList.add('animated-meter');
    element.innerHTML='<i class="meter-trail"></i><i class="meter-fill"></i><span class="meter-text"></span>';
    meter={fill:element.querySelector('.meter-fill'),trail:element.querySelector('.meter-trail'),text:element.querySelector('.meter-text'),value,max,target:value,raf:0,first:true};
    meters.set(element,meter);
  }
  const scale=Math.max(max,value,1),width=n=>`${Math.max(0,Math.min(100,n/scale*100))}%`;
  const write=n=>{meter.value=n;meter.fill.style.width=width(n);meter.text.textContent=shield?`護盾 ${Math.round(n)}`:`${Math.round(n)} / ${max}`;};
  element.setAttribute('role','meter');element.setAttribute('aria-label',label);
  element.setAttribute('aria-valuemin','0');element.setAttribute('aria-valuemax',scale);element.setAttribute('aria-valuenow',value);
  if(meter.first||!motion){cancelAnimationFrame(meter.raf);meter.target=value;meter.max=max;meter.first=false;write(value);meter.trail.style.width=width(value);return;}
  if(meter.target===value&&meter.max===max)return;
  cancelAnimationFrame(meter.raf);const from=meter.value,start=performance.now(),decrease=value<from;
  meter.target=value;meter.max=max;
  element.classList.remove('meter-loss','meter-gain');void element.offsetWidth;
  element.classList.add(decrease?'meter-loss':'meter-gain');
  function frame(now){
    const elapsed=now-start,t=Math.min(1,elapsed/560);write(easedValue(from,value,t));
    meter.trail.style.width=width(decrease?easedValue(from,value,Math.max(0,elapsed-250)/650):meter.value);
    if(elapsed<930)meter.raf=requestAnimationFrame(frame);
    else{write(value);meter.trail.style.width=width(value);element.classList.remove('meter-loss','meter-gain');}
  }
  meter.raf=requestAnimationFrame(frame);
}

export function updateStatuses(element,html,motion=true){
  const template=document.createElement('template');template.innerHTML=html;
  const wanted=[...template.content.children],names=new Set(wanted.map(n=>n.dataset.statusName));
  for(const old of [...element.children])if(!names.has(old.dataset.statusName)&&!old.classList.contains('status-leaving')){
    old.classList.add('status-leaving');old.disabled=true;
    if(motion)setTimeout(()=>{if(old.classList.contains('status-leaving'))old.remove();},420);else old.remove();
  }
  for(const next of wanted){
    let old=[...element.children].find(n=>n.dataset.statusName===next.dataset.statusName);
    if(!old){next.classList.add('status-entering');element.append(next);setTimeout(()=>next.classList.remove('status-entering'),700);continue;}
    old.classList.remove('status-leaving');old.disabled=false;
    if(old.querySelector('b').textContent!==next.querySelector('b').textContent){
      old.querySelector('b').textContent=next.querySelector('b').textContent;
      old.classList.remove('status-bump');void old.offsetWidth;old.classList.add('status-bump');
      setTimeout(()=>old.classList.remove('status-bump'),650);
    }
    for(const attribute of ['data-tooltip','aria-label'])old.setAttribute(attribute,next.getAttribute(attribute));
  }
}
