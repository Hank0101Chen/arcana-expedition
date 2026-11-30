import * as THREE from 'three';
import {defeatedEnemies} from './presentation-state.js?v=20261024-coop-hand2';

const clamp=THREE.MathUtils.clamp;
const ease=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const v=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
const utilityLabels={heal:'生命恢復',shield:'護盾',teamshield:'全隊護盾',draw:'抽牌',energy:'能量',power:'持續防線',strength:'力量',teamstrength:'全隊力量',dexterity:'靈巧',fortify:'壁壘',gift:'下回合能量',recycle:'回收卡牌',momentum:'靈感不竭'};

export function createCombatDirector({world,units,positions,camera,onFloat}){
  let current=null,motion=true,guardian=null;
  const homeYaw=units.map(u=>u?.group.rotation.y??0),materials=units.map(u=>{
    const records=[];u.group.traverse(n=>{if(n.isMesh){
      const original=Array.isArray(n.material)?n.material:[n.material];
      const cloned=original.map(m=>m.clone());n.material=Array.isArray(n.material)?cloned:cloned[0];
      cloned.forEach(material=>records.push({material,color:material.emissive?.clone(),intensity:material.emissiveIntensity,opacity:material.opacity,transparent:material.transparent,depthWrite:material.depthWrite}));
    }});return records;
  });
  function playClip(index,name,duration){
    const u=units[index];if(!u?.mixer||!name)return;
    const clip=THREE.AnimationClip.findByName(u.clips,name);if(!clip)return;
    if(u.action)u.action.stop();u.idle.stopFading().reset().setEffectiveWeight(1).play();
    const action=u.mixer.clipAction(clip);action.stopFading().reset().setEffectiveWeight(1).setEffectiveTimeScale(1).setLoop(THREE.LoopOnce,1).setDuration(duration);action.clampWhenFinished=true;action.play();u.idle.crossFadeTo(action,.12,false);u.action=action;
  }
  function idle(index){const u=units[index];if(!u?.mixer)return;u.idle.stopFading().reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play();if(u.action){u.action.crossFadeTo(u.idle,.18,false);u.action=null;}}
  function mesh(geometry,color,opacity=1){
    const material=new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide});
    const node=new THREE.Mesh(geometry,material);current.fx.add(node);return node;
  }
  function ring(position,color,radius=.9){const node=mesh(new THREE.RingGeometry(radius*.88,radius,64),color,.8);node.position.copy(position);node.position.y=.3;node.rotation.x=-Math.PI/2;return node;}
  function arc(position,color){const node=mesh(new THREE.TorusGeometry(1.05,.055,6,44,Math.PI*1.45),color);node.position.copy(position);return node;}
  function burst(position,color,count=24){
    const geo=new THREE.BufferGeometry(),coords=new Float32Array(count*3),velocities=[];geo.setAttribute('position',new THREE.BufferAttribute(coords,3));
    for(let i=0;i<count;i++)velocities.push(v(Math.sin(i*2.4),Math.cos(i*1.7)*.7+.5,Math.cos(i*2.4)).normalize().multiplyScalar(1.5+(i%5)*.5));
    const node=new THREE.Points(geo,new THREE.PointsMaterial({color,size:.085,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending}));node.position.copy(position);node.visible=false;current.fx.add(node);return {node,velocities};
  }
  function updateBurst(b,time){b.node.visible=time>0&&time<.85;if(!b.node.visible)return;const attr=b.node.geometry.attributes.position;b.velocities.forEach((d,i)=>attr.setXYZ(i,d.x*time,d.y*time-time*time*1.4,d.z*time));attr.needsUpdate=true;b.node.material.opacity=Math.max(0,1-time/.85);}
  function flash(index,color,pulse){for(const r of materials[index])if(r.color){r.material.emissive.copy(r.color).lerp(new THREE.Color(color),pulse);r.material.emissiveIntensity=r.intensity+pulse*1.5;}}
  function restore(){
    units.forEach((u,i)=>{u.group.position.copy(positions[i]);u.group.rotation.set(0,homeYaw[i],0);u.group.scale.setScalar(1);if(!u.holding)idle(i);flash(i,'#000000',0);});
    materials.flat().forEach(r=>{r.material.opacity=r.opacity;r.material.transparent=r.transparent;r.material.depthWrite=r.depthWrite;});
    current?.limbs?.forEach(({node,rotation})=>node.rotation.copy(rotation));
  }
  const playerIndices=e=>(e.visualAfter?.players??e.visualBefore?.players??[{},{}]).map((_,i)=>i);
  function recipients(e){const players=playerIndices(e);if(e.kind==='roundend')return players;if(e.kind==='enemySupport')return [current.enemyIndex];return ['weak','vulnerable','poison'].includes(e.type)||e.kind==='status'?[current.enemyIndex]:['teamshield','heal','teamstrength'].includes(e.type)?players:e.type==='gift'?[players.length===1?e.actor:1-e.actor]:[e.actor??0];}
  function impact(index){
    const c=current;if(!c||index<c.impacts)return;c.impacts=index+1;const e=c.event;
    if(e.kind==='enemy'){
      const hits=e.impacts?.[index]?.hits??e.hits;
      for(let i=0;i<playerIndices(e).length;i++){if(e.targets&&!e.targets.includes(i))continue;const hit=hits[i];playClip(i,index%2?'Hit_B':'Hit_A',.48);
        onFloat?.(positions[i].clone().add(v(0,2.2+index*.35)),hit.damage?`−${hit.damage}`:'格擋',hit.damage?'damage':'block',hit.blocked?`護盾吸收 ${hit.blocked}`:`第 ${index+1} 擊`);
      }
    }else if(e.kind==='roundend'){e.visualAfter.players.forEach((p,i)=>{const before=e.visualBefore.players[i];if(p.shield<before.shield)onFloat?.(positions[i].clone().add(v(0,2.4)),`−${before.shield-p.shield}`,'block','回合結束 · 護盾消退');});}
    else if(e.kind==='enemySupport'){onFloat?.(positions[current.enemyIndex].clone().add(v(0,2.7)),`+${e.value}`,e.type==='guard'?'block':'utility',e.type==='guard'?'護盾':'蓄力傷害');}
    else if(e.kind==='status')onFloat?.(positions[current.enemyIndex].clone().add(v(0,3)),`−${e.value}`,'damage','毒素發作');
    else if(e.type==='attack'){
      playClip(current.enemyIndex,'Hit_A',.55);const before=e.visualBefore.enemies.find(x=>x.id===e.targetId),after=e.visualAfter.enemies.find(x=>x.id===e.targetId),blocked=Math.max(0,before.shield-after.shield);onFloat?.(positions[current.enemyIndex].clone().add(v(0,2.8)),`−${before.hp-after.hp}`,'damage',blocked?`護盾吸收 ${blocked}`:e.bonus?'連攜 +6':'');
      const healed=(e.visualAfter?.players[e.actor].hp??0)-(e.visualBefore?.players[e.actor].hp??0);
      if(healed>0)onFloat?.(positions[e.actor].clone().add(v(0,2.4)),`+${healed}`,'heal','生命恢復');
    }
    else if(['weak','vulnerable','poison'].includes(e.type))onFloat?.(positions[current.enemyIndex].clone().add(v(0,3)),`${{weak:'虛弱',poison:'毒素',vulnerable:'易傷'}[e.type]} +${e.value}`,'debuff',e.type==='weak'?'攻擊傷害 −25%':e.type==='poison'?'敵方行動前扣血':'承受卡牌傷害 +50%');
    else if(e.kind==='turnstart'){
      let offset=0;for(const [key,label] of [['shield','護盾'],['energy','能量'],['draw','額外抽牌']])if(e.gains?.[key]){onFloat?.(positions[e.actor].clone().add(v(0,2.3+offset)),`+${e.gains[key]}`,key==='shield'?'block':'utility',label);offset+=.5;}
    }else recipients(e).forEach(i=>{
      const amount=e.type==='heal'&&e.visualBefore?e.visualAfter.players[i].hp-e.visualBefore.players[i].hp:e.value;
      onFloat?.(positions[i].clone().add(v(0,2.3)),e.type==='heal'&&!amount?'已滿':`+${amount}`,e.type==='heal'?'heal':['shield','teamshield'].includes(e.type)?'block':'utility',playerIndices(e).length===1?utilityLabels[e.type]?.replace('全隊',''):utilityLabels[e.type]);
    });
    if(e.kind==='card'&&e.type!=='attack'&&e.bonus)onFloat?.(positions[current.enemyIndex].clone().add(v(0,3.5)),'−6','damage','知識連攜');
    c.onImpact?.(index);
    if(c.impacts===c.hitTimes.length)startDefeats(c);
  }
  function startDefeats(c){
    if(c.defeatsStarted||!c.defeats.length)return;c.defeatsStarted=true;c.defeatAt=c.hitTimes.at(-1);
    for(const defeat of c.defeats){
      const u=units[defeat.index];u.group.visible=true;
      const preferred=u.clips.find(clip=>clip.name==='Death_B')||u.clips.find(clip=>clip.name==='Death_A');
      defeat.animated=!!preferred;playClip(defeat.index,preferred?.name,motion?1.1:.25);
      defeat.burst=burst(positions[defeat.index].clone().add(v(0,.7)),'#efd59b',32);
      defeat.ring=ring(positions[defeat.index],'#e9d298',.85);
      onFloat?.(positions[defeat.index].clone().add(v(0,2.7)),'擊破','defeat','敵人倒下');
    }
  }
  function updateDefeats(c){
    if(!c.defeatsStarted)return;
    const elapsed=c.time-c.defeatAt,fall=ease(elapsed/(motion?1.05:.18)),fade=ease((elapsed-(motion?.85:.2))/(motion?.85:.2));
    for(const d of c.defeats){
      const u=units[d.index],away=positions[d.index].clone().sub(positions[c.event.actor??0]).setY(0).normalize();
      u.group.position.copy(positions[d.index]).addScaledVector(away,.35*fall);
      u.group.rotation.set(0,homeYaw[d.index],d.animated?0:-1.35*fall);
      if(!d.animated)u.group.position.y-=.18*fall;
      flash(d.index,'#edca8b',Math.max(0,.45-elapsed*.6));
      for(const r of materials[d.index]){r.material.transparent=true;r.material.opacity=r.opacity*(1-fade);r.material.depthWrite=fade<.1;}
      d.ring.visible=motion&&elapsed<1.7;d.ring.scale.setScalar(1+elapsed*1.8);d.ring.material.opacity=Math.max(0,.5-elapsed*.4);
      updateBurst(d.burst,elapsed-.85);if(fade>=1)u.group.visible=false;
    }
  }
  function settle(){if(!current||current.settled)return;current.settled=true;const e=current.event;
    if(e.kind==='enemy'&&e.visualAfter)e.visualAfter.players.forEach((p,i)=>{const prior=e.impacts?.at(-1)?.visualAfter.players[i];if(prior&&p.shield<prior.shield)onFloat?.(positions[i].clone().add(v(0,2.5)),`−${prior.shield-p.shield}`,'block','回合結束 · 護盾消退');});
    current.onSettle?.();
  }
  function finish(){if(!current)return;const c=current;while(c.impacts<c.hitTimes.length)impact(c.impacts);settle();restore();c.defeats.forEach(d=>units[d.index].group.visible=false);world.remove(c.fx);c.fx.traverse(n=>{n.geometry?.dispose();if(n.material)n.material.dispose();});current=null;c.resolve();}
  function play(event,{onImpact,onSettle}={}){
    if(current)throw Error('戰鬥動畫必須依序播放');return new Promise(resolve=>{
      const enemy=event.kind==='enemy',attack=event.type==='attack',count=enemy?(event.impacts?.length||1):1;
      const duration=event.kind==='roundend'?.9:motion?(enemy?(count>1?3.05:2.65):attack?2.4:2.05):.85;
      const enemyIndex=Math.max(2,units.findIndex(u=>u.enemyId===(event.enemyId??event.targetId)));guardian=units[enemyIndex].group;
      current={enemyIndex,mage:units[event.actor]?.roleId==='mage',event,onImpact,onSettle,resolve,time:0,duration,impacts:0,settled:false,clipStarted:false,fx:new THREE.Group(),limbs:[]};world.add(current.fx);const c=current;
      c.hitTimes=motion?(count>1?[1.12,1.7]:[enemy?1.22:attack?1.15:.85]):count>1?[.12,.28]:[.18];c.settleAt=c.hitTimes.at(-1)+(motion?.42:.12);
      c.defeats=defeatedEnemies(event).map(id=>({index:units.findIndex(u=>u.enemyId===id)})).filter(d=>d.index>=2);
      if(c.defeats.length)c.duration=Math.max(c.duration,c.hitTimes.at(-1)+(motion?1.9:.48));
      c.color=enemy?(event.model==='Skeleton_Mage'?'#c29aff':event.model==='treant'?'#c0e18a':'#f4a37d'):attack?(c.mage?'#c9a0ff':'#ffe2a2'):({heal:'#a6f3a9',weak:'#bee486',vulnerable:'#f0a5bb',poison:'#a0e58d',energy:'#ffe499',gift:'#ffe499',charge:'#ffe499',guard:'#a8dcff',strength:'#ffd199',teamstrength:'#ffd199',power:'#d1adf3',momentum:'#d1adf3',draw:'#b6e8de',recycle:'#c8b9ee'}[event.type]||'#a8dcff');
      c.target=positions[current.enemyIndex].clone().add(v(0,1.5));
      if(enemy){
        c.strikes=c.hitTimes.map((at,k)=>({at,targets:(event.targets??playerIndices(event)).map(i=>{
          const p=positions[i],orb=mesh(new THREE.IcosahedronGeometry(.17,1),c.color),slash=arc(p.clone().add(v(0,1.3)),c.color),circle=ring(p,c.color,.7),shock=ring(p,c.color,.6),hit=eHit(event,k,i),shield=mesh(new THREE.SphereGeometry(.8,12,8,0,Math.PI*2,0,Math.PI), '#9ee4ff',.2);
          shield.position.copy(p).add(v(0,1.1));shield.rotation.y=Math.atan2(positions[current.enemyIndex].x-p.x,positions[current.enemyIndex].z-p.z);
          const spikes=Array.from({length:5},(_,j)=>{const n=mesh(new THREE.ConeGeometry(event.style==='roots'?.16:.22,.9,5),c.color,.85);n.position.copy(p).add(v(Math.cos(j*2.4)*.65,0,Math.sin(j*2.4)*.65));return n;});
          return {orb,slash,circle,shock,shield,spikes,burst:burst(p.clone().add(v(0,1.3)),hit.blocked?'#a8e3ff':'#ffc4a8'),index:i,hit};
        })}));
        if(['stone','treant'].includes(event.model))units[current.enemyIndex].model.children.forEach(node=>{if(node.isMesh&&Math.abs(node.position.x)>.8&&node.position.y<2.4)c.limbs.push({node,rotation:node.rotation.clone()});});
      }else if(attack){
        guardian.visible=true;c.slash=arc(c.target,c.color);c.orb=mesh(new THREE.IcosahedronGeometry(.22,2),c.color);c.halo=mesh(new THREE.TorusGeometry(.32,.025,6,24),c.color);c.trail=Array.from({length:7},()=>mesh(new THREE.SphereGeometry(.08,6,6),c.color,.6));c.burst=burst(c.target,c.color);
      }else{
        c.auras=recipients(event).map(i=>{
          const p=positions[i],circle=ring(p,c.color,.85),shell=mesh(new THREE.SphereGeometry(.85,16,12),c.color,.14);shell.position.copy(p).add(v(0,1));shell.scale.y=1.4;
          const motes=Array.from({length:14},(_,j)=>{const card=['draw','recycle','momentum'].includes(event.type),n=mesh(card?new THREE.PlaneGeometry(.18,.27):new THREE.OctahedronGeometry(.07,0),c.color,.8);return n;});
          const rune=mesh(new THREE.TorusGeometry(.48,.03,5,4),c.color,.8);return {index:i,circle,shell,motes,rune};
        });
      }
      c.fx.traverse(n=>{if(n.isMesh||n.isPoints)n.visible=false;});
    });
  }
  function eHit(e,k,i){return (e.impacts?.[k]?.hits??e.hits)[i];}
  function enemyPose(c,t){
    const e=c.event,style=e.style||'slam',group=guardian,approach=ease((t-.1)/.25)*(1-ease((t-.7)/.25)),center=(e.targets??playerIndices(e)).reduce((sum,i)=>sum.add(positions[i]),v(0,0,0)).multiplyScalar(1/(e.targets?.length||playerIndices(e).length)),direction=center.sub(positions[current.enemyIndex]).setY(0).normalize();
    const ranged=['bolts','sigils','wave','roots','seeds','quake'].includes(style),rush=ranged?0:['lunge','dash','double','fist'].includes(style)?1.7:1;
    group.position.copy(positions[current.enemyIndex]).addScaledVector(direction,rush*approach);
    if(style==='dash')group.position.z+=Math.sin(t*Math.PI*2)*.75*approach;
    if(['leap','slam'].includes(style))group.position.y+=Math.sin(clamp((t-.05)/.42,0,1)*Math.PI)*.95;
    if(style==='overhead')group.rotation.x=-Math.sin(t*Math.PI)*.2;
    if(['sweep','double'].includes(style))group.rotation.y=homeYaw[current.enemyIndex]+Math.sin(t*Math.PI*(style==='double'?4:2))*.55*approach;
    if(ranged){group.position.y+=Math.sin(t*Math.PI)*.2;group.rotation.z=Math.sin(t*Math.PI*2)*.055;}
    c.limbs.forEach(({node,rotation},i)=>{node.rotation.copy(rotation);node.rotation.x-=Math.sin(t*Math.PI*(style==='fist'?2:1))*.85;node.rotation.z+=Math.sin(t*Math.PI*2)*(i%2?-.35:.35);});
  }
  function enemyFx(c){
    const e=c.event,style=e.style||'slam',projectile=['bolts','seeds'].includes(style),ground=['roots','sigils','slam','quake','wave'].includes(style);
    c.strikes.forEach(({at,targets},k)=>targets.forEach(a=>{
      const rel=c.time-at,pre=clamp((rel+.65)/.65,0,1),post=Math.max(0,rel),p=positions[a.index];
      a.circle.visible=rel>-.9&&rel<.15;a.circle.scale.setScalar(.65+pre*.45);a.circle.material.opacity=(.15+Math.sin(pre*Math.PI)*.45)*(rel<0?1:1-rel/.15);
      a.orb.visible=projectile&&rel>-.65&&rel<.05;
      if(projectile){a.orb.position.copy(positions[current.enemyIndex]).add(v(0,1.8)).lerp(p.clone().add(v(0,1.1)),pre);a.orb.position.y+=Math.sin(pre*Math.PI)*.75;a.orb.scale.setScalar(.8+pre*.8);}
      a.slash.visible=!ground&&!projectile&&rel>-.2&&rel<.25;
      if(a.slash.visible){a.slash.quaternion.copy(camera.quaternion);a.slash.rotateZ((k?-1:1)*(rel*6+1.4));a.slash.material.opacity=Math.max(0,1-Math.abs(rel)*4);a.slash.scale.setScalar(.7+pre*.4);}
      a.shock.visible=ground&&rel>0&&rel<.65;a.shock.scale.setScalar(1+post*4);a.shock.material.opacity=Math.max(0,.85-post*1.5);
      a.spikes.forEach((n,j)=>{n.visible=ground&&style!=='wave'&&rel>-.1&&rel<.5;n.scale.y=Math.max(.01,Math.sin(clamp((rel+.1)/.6,0,1)*Math.PI))*(style==='roots'?1.8:1);n.position.y=.25+n.scale.y*.3;n.rotation.z=style==='sigils'?Math.sin(j)*.4:0;});
      a.shield.visible=a.hit.blocked>0&&rel>=0&&rel<.55;a.shield.material.opacity=Math.max(0,.5-post);a.shield.scale.setScalar(.9+post*.5);
      updateBurst(a.burst,rel);
    }));
    const last=c.hitTimes.filter(time=>time<=c.time).at(-1);
    if(last!==undefined){const after=c.time-last,pulse=Math.max(0,1-after/.5);for(let i=0;i<playerIndices(e).length;i++){if(e.targets&&!e.targets.includes(i))continue;
      const hit=eHit(e,c.impacts-1,i),away=positions[i].clone().sub(positions[current.enemyIndex]).setY(0).normalize();
      units[i].group.position.copy(positions[i]).addScaledVector(away,Math.sin(clamp(after/.6,0,1)*Math.PI)*.3);units[i].group.rotation.z=Math.sin(after*24)*pulse*.05;flash(i,hit.damage?'#ff8d79':'#8fdcff',pulse*.6);
    }}
  }
  function supportFx(c,t){
    const e=c.event,debuff=['weak','vulnerable','poison'].includes(e.type)||e.kind==='status',shield=['shield','teamshield','fortify','guard'].includes(e.type)||(e.kind==='turnstart'&&e.gains?.shield),heal=e.type==='heal';
    c.auras.forEach(a=>{const p=positions[a.index],pulse=Math.sin(t*Math.PI);
      a.circle.visible=true;a.circle.scale.setScalar(.6+pulse*.65);a.circle.material.opacity=pulse*.7;a.circle.rotation.z=t*3;
      a.shell.visible=shield;a.shell.material.opacity=pulse*.2;a.shell.scale.set(.85+pulse*.2,1.4+pulse*.2,.85+pulse*.2);
      a.rune.visible=!shield;a.rune.position.copy(p).add(v(0,1.2+t*.8));a.rune.quaternion.copy(camera.quaternion);a.rune.rotateZ(t*4);a.rune.material.opacity=pulse*.9;
      a.motes.forEach((n,j)=>{n.visible=true;const phase=(t*1.7+j/14)%1,angle=j*2.4+t*(debuff?-6:5),radius=shield?.9:debuff?.65:.55+phase*.2;
        n.position.copy(p).add(v(Math.cos(angle)*radius,.25+phase*(heal?2.8:2.4),Math.sin(angle)*radius));n.material.opacity=Math.sin(phase*Math.PI)*pulse;n.scale.setScalar((heal?1.2:1)*(.6+phase));n.quaternion.copy(camera.quaternion);n.rotateZ(angle);
      });
      if(heal)flash(a.index,'#86f7ae',pulse*.18);
    });
  }
  function update(dt){
    if(!current)return;const c=current,e=c.event;c.time+=dt;const t=clamp(c.time/c.duration,0,1);
    if(!c.clipStarted&&c.time>.12){c.clipStarted=true;if(e.kind==='enemy')playClip(current.enemyIndex,e.clip||'1H_Melee_Attack_Chop',c.hitTimes.at(-1)+.3);else if(e.kind==='card')playClip(e.actor,e.type==='attack'?(c.mage?'Spellcast_Shoot':'1H_Melee_Attack_Slice_Diagonal'):'Spellcast_Raise',1.15);else if(e.kind==='enemySupport')playClip(current.enemyIndex,'Spellcast_Raise',1);else if(e.kind==='turnstart')playClip(e.actor,'Spellcast_Raise',.8);}
    // Deliver each hit in order even when a slow frame crosses both thresholds.
    while(c.impacts<c.hitTimes.length&&c.time>=c.hitTimes[c.impacts])impact(c.impacts);
    if(c.time>=c.settleAt)settle();
    if(motion&&e.kind==='enemy'){enemyPose(c,t);enemyFx(c);}
    else if(e.type==='attack'){
      const after=c.time-c.hitTimes[0],flight=clamp((c.time-.4)/.75,0,1),start=positions[e.actor].clone().add(v(.2,1.45)),path=f=>{const p=start.clone().lerp(c.target,f);p.y+=Math.sin(f*Math.PI)*.6;return p;};
      if(motion&&!c.mage){const dir=positions[current.enemyIndex].clone().sub(positions[e.actor]).setY(0),approach=dir.length()-1.45;dir.normalize();units[e.actor].group.position.copy(positions[e.actor]).addScaledVector(dir,approach*ease((t-.05)/.27)*(1-ease((t-.66)/.3)));units[e.actor].group.rotation.y=Math.atan2(dir.x,dir.z);}
      c.slash.visible=motion&&!c.mage&&after>-.4&&after<.3;c.slash.quaternion.copy(camera.quaternion);c.slash.rotateZ(-1.8+(after+.4)*6);c.slash.material.opacity=Math.max(0,1-Math.abs(after)*3);
      c.orb.visible=motion&&c.mage&&c.time>.3&&after<0;c.orb.position.copy(path(flight));c.halo.visible=c.orb.visible;c.halo.position.copy(c.orb.position);c.halo.quaternion.copy(camera.quaternion);c.halo.rotateZ(t*15);
      c.trail.forEach((n,j)=>{n.visible=c.orb.visible;n.position.copy(path(Math.max(0,flight-j*.04)));n.scale.setScalar(1-j*.1);n.material.opacity=(1-j/7)*.6;});
      updateBurst(c.burst,after);if(after>0){const pulse=Math.max(0,1-after/.55);flash(current.enemyIndex,c.color,pulse*.8);if(motion){guardian.position.copy(positions[current.enemyIndex]).addScaledVector(positions[current.enemyIndex].clone().sub(positions[e.actor]).setY(0).normalize(),Math.sin(clamp(after/.7,0,1)*Math.PI)*.3);guardian.rotation.z=Math.sin(after*22)*pulse*.06;}}
    }else if(e.kind!=='enemy')supportFx(c,t);
    updateDefeats(c);
    if(c.time>=c.duration)finish();
  }
  return {play,update,finish,setHomeRotations(angles){homeYaw.splice(0,homeYaw.length,...angles);},setMotion(value){motion=value;},isDefeating(id){return current?.defeats?.some(d=>units[d.index].enemyId===id)??false;},get isPlaying(){return !!current;},get enemyId(){return current?.event.enemyId??current?.event.targetId;}};
}
