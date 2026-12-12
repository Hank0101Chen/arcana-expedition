import * as THREE from 'three';
import {clone as cloneSkeleton} from 'three/addons/utils/SkeletonUtils.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createCombatDirector} from './combat.js?v=20261213-routes1';
import {actionMenuPosition,underUnitPositions,battlefieldFraming} from './hud-layout.js?v=20261213-routes1';
import {zoomDistance} from './rules.js?v=20261213-routes1';
import {playerActing} from './presentation-state.js?v=20261213-routes1';

export async function createBattlefield(container, {onReady=()=>{},onError=()=>{},onCharacterClick=()=>{},initial,encounters=[],floors=[],cards={}}={}) {
  const scene=new THREE.Scene();scene.background=new THREE.Color('#25372f');scene.fog=new THREE.FogExp2('#304335',.035);
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,innerWidth<800?1.25:1.6));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;container.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-label','可左右拖曳旋轉、上下微調俯視角度的 3D 遺跡戰場');renderer.domElement.setAttribute('role','img');
  const camera=new THREE.PerspectiveCamera(40,1,.1,120);const target=new THREE.Vector3(0,.95,0);let angle=.17,elevation=.54,distance=14.6,zoomTarget=14.6;
  const light=new THREE.DirectionalLight('#fff0c4',3);light.position.set(-5,12,7);light.castShadow=true;light.shadow.mapSize.setScalar(innerWidth<800?1024:2048);Object.assign(light.shadow.camera,{left:-11,right:11,top:11,bottom:-11,near:.1,far:40});light.shadow.normalBias=.035;light.shadow.bias=-.00015;scene.add(light);scene.add(new THREE.HemisphereLight('#dbe8c5','#364b3b',1.7));const fill=new THREE.DirectionalLight('#a2c9c0',1.2);fill.position.set(6,5,-8);scene.add(fill);
  const world=new THREE.Group();scene.add(world);
  const mat=(color,roughness=1)=>new THREE.MeshStandardMaterial({color,roughness});
  const stoneMats=['#697664','#7c8870','#869078','#67745e','#92977c'].map(x=>mat(x));const moss=mat('#718f49');const rockMat=mat('#3c5447');
  function mesh(geometry,material,parent=world){const m=new THREE.Mesh(geometry,material);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  function box(w,h,d,x,y,z,material,parent=world){const m=mesh(new THREE.BoxGeometry(w,h,d),material,parent);m.position.set(x,y,z);return m;}
  function rock(x,y,z,size=1,material=rockMat){const m=mesh(new THREE.DodecahedronGeometry(size,0),material);m.position.set(x,y,z);m.scale.set(1,.65,.85);m.rotation.set(.2,x,z);return m;}
  // An uninterrupted forest floor fills the viewport around the stone arena.
  const forestFloor=mesh(new THREE.PlaneGeometry(100,100),mat('#4b6041'));forestFloor.rotation.x=-Math.PI/2;forestFloor.position.y=-.36;
  const ground=mesh(new THREE.CylinderGeometry(6.55,6.25,.32,32),mat('#6a8050'));ground.position.y=-.12;
  const base=mesh(new THREE.CylinderGeometry(4.65,4.85,.25,48),stoneMats[0]);base.position.y=.05;
  const floor=mesh(new THREE.CircleGeometry(4.58,48),mat('#8a9477'));floor.rotation.x=-Math.PI/2;floor.position.y=.181;
  // Uneven old paving, in rings with visible seams.
  for(let ring=0;ring<4;ring++){const count=ring?ring*10:1,r=ring*1.12;for(let i=0;i<count;i++){const a=i/count*Math.PI*2;const tile=box(ring?.85:1.1,.07,ring?.87:1.1,Math.cos(a)*r,.19+Math.sin(i*4.5)*.012,Math.sin(a)*r,stoneMats[(i+ring)%5]);tile.rotation.y=a+Math.PI/4;if(i%5===0)box(.38,.018,.18,Math.cos(a)*r+.2,.239,Math.sin(a)*r+.25,moss).rotation.y=a;}}
  const ringGeo=new THREE.RingGeometry(3.97,4.03,96);const magicMat=new THREE.MeshBasicMaterial({color:'#bfd6a0',transparent:true,opacity:.45,side:THREE.DoubleSide});const rune=mesh(ringGeo,magicMat);rune.rotation.x=-Math.PI/2;rune.position.y=.252;
  for(let i=0;i<16;i++){const a=i/16*Math.PI*2;const mark=box(.06,.015,.2,Math.cos(a)*4.17,.24,Math.sin(a)*4.17,mat('#b6c399'));mark.rotation.y=-a;}
  // Ancient arch at the rear.
  for(const side of [-1,1])for(let i=0;i<5;i++){const pillar=box(.72,.65,.8,side*1.35,.55+i*.65,-3.05,stoneMats[(i+2)%5]);pillar.rotation.z=side*.018*i;box(.8,.1,.88,side*1.35,.9+i*.65,-3.05,stoneMats[3]);if(i===2||i===4)rock(side*1.35+.3,.6+i*.65,-2.7,.2,moss);}
  for(let i=0;i<7;i++){const a=Math.PI/7*i+Math.PI/14;const m=box(.65,.7,.8,Math.cos(a)*1.35,3.38+Math.sin(a)*.9,-3.05,stoneMats[i%5]);m.rotation.z=a-Math.PI/2;}
  const archVines=mat('#456540');for(let i=0;i<13;i++){let a=i/13*Math.PI;rock(Math.cos(a)*1.58,3.4+Math.sin(a),-2.61,.21,archVines);}
  // Broken columns and crumbled walls.
  [[-4,-1.5,2.3],[4,-2.1,1.6],[4.1,2.1,.7],[-3.7,2.4,.55]].forEach(([x,z,h],j)=>{for(let i=0;i<h/.5;i++){const s=box(.67,.48,.7,x,.42+i*.48,z,stoneMats[(i+j)%5]);s.rotation.y=.1*j;}box(.89,.18,.91,x,h+.18,z,stoneMats[2]);rock(x+.25,h+.3,z-.1,.25,moss);});
  for(let i=0;i<18;i++){const a=i/18*Math.PI*2;rock(Math.cos(a)*5.5,-.03,Math.sin(a)*5.5,.5+(i%3)*.12,stoneMats[i%5]);}
  const trunkMat=mat('#66533e');const leaves=['#426c45','#547b44','#6a914a','#8ba054'].map(x=>mat(x));
  const trees=[];
  function tree(x,z,s){const t=new THREE.Group();t.position.set(x,0,z);t.scale.setScalar(s);world.add(t);const trunk=mesh(new THREE.CylinderGeometry(.14,.28,2.4,6),trunkMat,t);trunk.position.y=1;for(let i=0;i<3;i++){const crown=mesh(new THREE.IcosahedronGeometry(1.1-i*.12,0),leaves[i%4],t);crown.position.set(Math.sin(i*2)*.4,2.2+i*.6,Math.cos(i)*.2);crown.scale.set(1,1.15,1);}trees.push(t);return t;}
  [[-5.1,-2.8,1],[-4.4,-4.3,1.2],[-2.8,-5.3,1.05],[.2,-5.8,1.25],[2.7,-5.1,1.15],[4.9,-3.8,1.1],[5.7,-1.1,.9],[-5.8,.4,.7],[-4.6,3.7,.6],[5,3,.65]].forEach(p=>tree(...p));
  for(let i=0;i<21;i++){const x=(i%11-5)*2.6,z=-9-Math.floor(i/11)*5;tree(x,z,1.4+(i%4)*.2);}
  function fern(x,z,s){for(let j=0;j<5;j++){const l=mesh(new THREE.ConeGeometry(.15,.85,3),leaves[j%4]);l.position.set(x+Math.cos(j*1.8)*.15,.3,z+Math.sin(j*1.8)*.15);l.rotation.set(Math.sin(j*1.8)*.6,0,Math.cos(j*1.8)*.6);l.scale.setScalar(s);}}
  for(let i=0;i<45;i++){let a=i*2.399,r=4.9+Math.sin(i*3)*1;fern(Math.cos(a)*r,Math.sin(a)*r,.5+(i%4)*.2);}
  // Bright, tiny mushrooms and runestone crystals.
  for(let i=0;i<9;i++){const x=-4.2+Math.sin(i*4)*.6,z=1.3+i*.19;box(.04,.16,.04,x,.24,z,mat('#b9b090'));const cap=mesh(new THREE.SphereGeometry(.13,6,3,0,Math.PI*2,0,Math.PI/2),mat('#c5b48b'));cap.position.set(x,.34,z);}
  const crystals=[];for(const [x,z] of [[-3,-2.3],[3.7,1.1],[-2.8,3.5]]){for(let i=0;i<3;i++){const c=mesh(new THREE.OctahedronGeometry(.15+i*.07,0),new THREE.MeshStandardMaterial({color:'#adcab1',emissive:'#7cbf9c',emissiveIntensity:.6,roughness:.35}));c.position.set(x+i*.18,.4+i*.12,z+Math.sin(i)*.2);c.scale.y=1.8;crystals.push(c);}}
  const units=[],positions=[new THREE.Vector3(-1.25,.26,1.65),new THREE.Vector3(-3,.26,.15),new THREE.Vector3(0,.26,-1.8),new THREE.Vector3(2.4,.26,.1),new THREE.Vector3(3.7,.26,-.9)];
  // Guardian, assembled from weathered stone with a glowing rune core.
  const guardian=new THREE.Group();
  const stone=new THREE.Group();guardian.add(stone);
  const body=mesh(new THREE.DodecahedronGeometry(.8,0),stoneMats[0],stone);body.position.y=1.5;body.scale.set(1,1.13,.7);
  const hip=box(.85,.5,.65,0,.85,0,stoneMats[3],stone);
  const head=box(.7,.57,.6,0,2.48,0,stoneMats[2],stone);head.rotation.z=.07;
  const eyeMat=new THREE.MeshBasicMaterial({color:'#deefae'});for(const x of [-.17,.17])box(.13,.065,.025,x,2.5,.315,eyeMat,stone);
  for(const s of [-1,1]){const shoulder=mesh(new THREE.DodecahedronGeometry(.48,0),stoneMats[3],stone);shoulder.position.set(s*.98,1.85,0);const arm=box(.48,.85,.5,s*1.08,1.2,.06,stoneMats[0],stone);arm.rotation.z=s*-.16;box(.6,.5,.57,s*1.12,.65,.1,stoneMats[2],stone);box(.4,.65,.45,s*.37,.5,0,stoneMats[3],stone);box(.5,.28,.7,s*.37,.16,.12,stoneMats[1],stone);}
  const coreMat=new THREE.MeshStandardMaterial({color:'#d9eab2',emissive:'#9fd97c',emissiveIntensity:2,roughness:.25});const core=mesh(new THREE.OctahedronGeometry(.23,0),coreMat,stone);core.position.set(0,1.6,.57);core.scale.y=1.5;
  for(let i=0;i<9;i++){const r=mesh(new THREE.DodecahedronGeometry(.18,0),moss,stone);r.position.set(Math.sin(i*3)*.56,2.78+(i%2)*.05,Math.cos(i*3)*.24);r.scale.y=.4;}
  const guardianGlow=new THREE.PointLight('#b5df79',3,4);guardianGlow.position.set(0,1.6,1);stone.add(guardianGlow);
  // A broad wooden silhouette, branching arms and a leaf crown make the second enemy distinct.
  const treant=new THREE.Group();guardian.add(treant);treant.visible=false;
  const bark=mat('#674733'),barkLight=mat('#94704a'),leaf=mat('#658f47');
  const trunk=mesh(new THREE.CylinderGeometry(.45,.7,2.1,7),bark,treant);trunk.position.y=1.45;
  const face=box(.7,.65,.56,0,2.45,.03,barkLight,treant);
  for(const side of [-1,1]){
    const leg=mesh(new THREE.CylinderGeometry(.18,.3,.9,5),bark,treant);leg.position.set(side*.4,.45,0);leg.rotation.z=side*-.2;
    const arm=mesh(new THREE.CylinderGeometry(.13,.28,1.65,5),bark,treant);arm.position.set(side*.95,1.85,0);arm.rotation.z=side*-.85;
    for(let i=0;i<3;i++){const twig=mesh(new THREE.ConeGeometry(.1,.72,4),barkLight,treant);twig.position.set(side*(1.5+i*.13),2.25+i*.15,.05);twig.rotation.z=side*-.4;}
    box(.15,.09,.05,side*.16,2.5,.33,new THREE.MeshBasicMaterial({color:'#ecff9a'}),treant);
  }
  for(let i=0;i<7;i++){const crown=mesh(new THREE.IcosahedronGeometry(.42+(i%2)*.13,0),leaf,treant);crown.position.set(Math.sin(i*2.4)*.65,2.9+Math.cos(i*2.4)*.22,Math.cos(i*2.4)*.28);}


  const loader=new GLTFLoader(),templates={stone:{scene:stone,animations:[]},treant:{scene:treant,animations:[]}};
  const modelNames=['Knight','Mage','Skeleton_Warrior','Skeleton_Mage','Skeleton_Minion','Skeleton_Rogue','Barbarian','Rogue','Rogue_Hooded'];
  const loading=new Map();
  function loadModel(name){
    if(!modelNames.includes(name)||templates[name])return;
    if(!loading.has(name)){
      loading.set(name,loader.loadAsync(`./assets/models/${name}.glb`).then(asset=>{
        templates[name]=asset;
      }).catch(()=>{
        templates[name]=templates.stone;
        onError(`${name} 模型載入失敗，使用遺跡石像替代`);
      }));
    }
    return loading.get(name);
  }
  const required=state=>[...state.players,...state.enemies].map(unit=>unit.model);
  await Promise.all(required(initial).map(loadModel));

  // Each terrain feature uses one draw call, independent of the number of pieces.
  function scenery(geometry,color,count,place){
    const batch=new THREE.InstancedMesh(geometry,mat(color),count);
    const piece=new THREE.Object3D();
    for(let i=0;i<count;i++){
      place(piece,i);
      piece.updateMatrix();
      batch.setMatrixAt(i,piece.matrix);
    }
    world.add(batch);
    return batch;
  }
  const spires=scenery(new THREE.OctahedronGeometry(1),'#849dd5',42,(piece,i)=>{
    const a=i*2.4,r=5.6+i%4*.55;
    piece.position.set(Math.sin(a)*r,.3,-Math.abs(Math.cos(a))*r);
    piece.rotation.z=Math.sin(i)*.42;
    piece.scale.set(.28,1+i%5*.77,.38);
  });
  const books=scenery(new THREE.BoxGeometry(1,1,1),'#905342',192,(piece,i)=>{
    const column=i%48;
    piece.position.set((column-24)*.24,.5+Math.floor(i/48)*1.15,-6+Math.abs(column-24)*.1);
    piece.scale.set(.21,.76+Math.sin(i*7)*.22,.5);
    piece.rotation.z=.06*Math.sin(i);
  });
  for(let i=0;i<books.count;i++)books.setColorAt(i,new THREE.Color(['#8e4641','#355766','#b58c52','#5b4462','#546649'][i%5]));
  const shelves=scenery(new THREE.BoxGeometry(12,.12,1),'#563721',5,(piece,i)=>{
    piece.position.set(0,i*1.15,-5);
  });
  const thorns=scenery(new THREE.ConeGeometry(.24,1,6),'#734554',80,(piece,i)=>{
    const a=i*2.4;
    piece.position.set(Math.cos(a)*5.4,.44,-Math.abs(Math.sin(a))*5.5);
    piece.rotation.z=Math.cos(i)*.65;
    piece.scale.y=1+i%5*.38;
  });
  function setTerrain(level){
    spires.visible=level===3;
    books.visible=shelves.visible=level===4;
    thorns.visible=level===2;
    const palette=['#ffffff','#da956d','#829edd','#bd9979'];
    for(const [i,material] of stoneMats.entries()){
      material.color.set(['#697664','#7c8870','#869078','#67745e','#92977c'][i]).multiply(new THREE.Color(palette[level-1]));
    }
    leaves.forEach((material,i)=>material.color.set(['#60934f','#bd5549','#40548d','#584366'][level-1]).multiplyScalar(.65+i*.2));
  }
  function makeUnit(name,index,boss=false,level=1){
    const source=templates[name]||templates.stone,model=cloneSkeleton(source.scene),group=new THREE.Group();
    const hidden=new Set(name==='Knight'?['1H_Sword_Offhand','Rectangle_Shield','Round_Shield','Spike_Shield','2H_Sword']:name==='Mage'?['Spellbook','1H_Wand']:name==='Barbarian'?['1H_Axe_Offhand','Barbarian_Round_Shield','1H_Axe','Mug']:name==='Rogue'?['Knife_Offhand','1H_Crossbow','2H_Crossbow','Throwable']:name==='Rogue_Hooded'?['Knife_Offhand','1H_Crossbow','Knife','Throwable']:[]);
    if(name==='Knight'){
      const shields=['Badge_Shield','Round_Shield','Rectangle_Shield','Spike_Shield'];
      shields.forEach(id=>hidden.add(id));
      hidden.delete(shields[(level-1+index)%shields.length]);
    }
    if(name==='Mage'&&(level+index)%2===0){
      hidden.add('2H_Staff');
      hidden.add('Spellbook_open');
      hidden.delete('1H_Wand');
      hidden.delete('Spellbook');
    }
    model.visible=true;model.traverse(n=>{if(hidden.has(n.name))n.visible=false;if(n.isMesh){n.castShadow=true;n.receiveShadow=true;}});
    model.updateMatrixWorld(true);const bounds=new THREE.Box3();model.traverse(n=>{if(n.isMesh&&n.visible)bounds.expandByObject(n);});
    const height=bounds.getSize(new THREE.Vector3()).y,scale=(index<2?2.2:boss?2.6:2.05)/Math.max(height,.1);model.scale.multiplyScalar(scale);model.position.y-=bounds.min.y*scale;
    group.add(model);group.position.copy(positions[index]);const facing=index<2?positions[3]:positions[0];group.rotation.y=Math.atan2(facing.x-positions[index].x,facing.z-positions[index].z);world.add(group);
    const tint=index===1?'#bedaff':boss?'#ffbe96':index>1?['#e6f5ff','#ffdfcb','#d4ffdc'][index-2]:'#fff5e5';
    model.traverse(node=>{
      if(!node.isMesh)return;
      node.material=node.material.clone();
      node.material.color.multiply(new THREE.Color(tint));
      if(/Cape|Hat|Cloak/.test(node.name)){
        node.material.color.multiply(new THREE.Color(['#fff7e3','#ffb887','#a6bfff','#ffd47f'][level-1]));
      }
      if(/Helmet|Shield/.test(node.name)){
        node.material.metalness=.32;
        node.material.roughness=.48;
      }
    });
    if(boss){
      const crest=new THREE.Mesh(crestShape,new THREE.MeshStandardMaterial({
        color:boss?'#ffa743':index===0?'#ffdf91':'#96dbff',metalness:.4,roughness:.35
      }));
      crest.position.y=2.76;
      crest.scale.setScalar(boss?1.5:1);
      group.add(crest);
    }
    let mixer=null,idle=null;if(source.animations.length){mixer=new THREE.AnimationMixer(model);idle=mixer.clipAction(THREE.AnimationClip.findByName(source.animations,name.startsWith('Skeleton')?'Idle_Combat':'Idle')||source.animations[0]);idle.play();}
    const equipment=[];model.traverse(node=>{if(/Sword|Shield|Wand|Staff|Spellbook|Crossbow|Knife|Axe|Mug/.test(node.name))equipment.push({node,visible:node.visible});});
    return {group,model,mixer,idle,equipment,handBone:model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('hand.r')),clips:source.animations,roleId:name==='Mage'?'mage':name==='Knight'?'knight':null};
  }
  const crestShape=new THREE.TorusGeometry(.16,.019,5,6);
  crestShape.rotateX(Math.PI/2);
  units[0]=makeUnit('Knight',0);units[1]=makeUnit('Mage',1);
  for(let i=2;i<5;i++){units[i]=makeUnit('Skeleton_Minion',i);units[i].group.visible=false;}
  let director=null;
  // Drifting spores give the environment a quiet sense of life.
  const particleGeo=new THREE.BufferGeometry(),points=new Float32Array(80*3);for(let i=0;i<80;i++){points[i*3]=(Math.random()-.5)*14;points[i*3+1]=Math.random()*6;points[i*3+2]=(Math.random()-.5)*12;}particleGeo.setAttribute('position',new THREE.BufferAttribute(points,3));const spores=new THREE.Points(particleGeo,new THREE.PointsMaterial({color:'#e4e5ab',size:.038,transparent:true,opacity:.65,depthWrite:false}));world.add(spores);
  const activeRing=mesh(new THREE.RingGeometry(.55,.59,64),new THREE.MeshBasicMaterial({color:'#dfd19a',transparent:true,opacity:.8,side:THREE.DoubleSide}));activeRing.rotation.x=-Math.PI/2;activeRing.position.set(positions[0].x,.29,positions[0].z);
  const targetRing=new THREE.Group();world.add(targetRing);targetRing.visible=false;
  const targetMaterial=new THREE.MeshBasicMaterial({color:'#ffc343',transparent:true,opacity:.95,side:THREE.DoubleSide,depthWrite:false,toneMapped:false});
  for(const [inner,outer] of [[.7,.77],[.91,.94]]){const ring=mesh(new THREE.RingGeometry(inner,outer,64),targetMaterial,targetRing);ring.rotation.x=-Math.PI/2;}
  for(let i=0;i<4;i++){const marker=mesh(new THREE.CircleGeometry(.13,3),targetMaterial,targetRing),a=i*Math.PI/2;marker.rotation.set(-Math.PI/2,0,-a);marker.position.set(Math.sin(a)*1.05,.005,Math.cos(a)*1.05);}
  let active=0,stage=-1,animate=true,drag=null,isVisible=true,latestState=null;
  let speed=1;
  let handView=false,handActor=0,handYaw=0,handPitch=0,viewBlend=0,overviewFov=40,playingEvent=null;
  const handFans=Array.from({length:2},()=>{const fan=new THREE.Group();fan.visible=false;world.add(fan);return fan;});
  const cardCanvas=document.createElement('canvas');cardCanvas.width=192;cardCanvas.height=288;
  const ink=cardCanvas.getContext('2d');ink.fillStyle='#203c3c';ink.fillRect(0,0,192,288);ink.strokeStyle='#d6bc80';ink.lineWidth=5;ink.strokeRect(10,10,172,268);ink.lineWidth=2;ink.strokeRect(18,18,156,252);ink.save();ink.translate(96,144);ink.rotate(Math.PI/4);ink.strokeRect(-43,-43,86,86);ink.restore();ink.fillStyle='#ead7a8';ink.font='55px Georgia';ink.textAlign='center';ink.fillText('A',96,163);
  const cardTexture=new THREE.CanvasTexture(cardCanvas);cardTexture.colorSpace=THREE.SRGBColorSpace;
  const heldBack=new THREE.MeshStandardMaterial({map:cardTexture,roughness:.8}),heldEdge=new THREE.MeshStandardMaterial({color:'#d4ad69',roughness:.65});
  const heldFaces=new Map();
  function heldFace(id){
    if(heldFaces.has(id))return heldFaces.get(id);
    const card=cards[id]??{},canvas=document.createElement('canvas');canvas.width=192;canvas.height=288;
    const ctx=canvas.getContext('2d'),paper=ctx.createLinearGradient(0,0,192,288);paper.addColorStop(0,'#fff0cc');paper.addColorStop(1,'#d8bf87');ctx.fillStyle=paper;ctx.fillRect(0,0,192,288);ctx.strokeStyle='#99743d';ctx.lineWidth=5;ctx.strokeRect(6,6,180,276);ctx.lineWidth=2;ctx.strokeRect(13,13,166,262);
    ctx.fillStyle=card.type==='attack'?'#bb9152':['shield','teamshield'].includes(card.type)?'#7cabb7':'#8caa7c';ctx.fillRect(22,58,148,122);ctx.beginPath();ctx.arc(96,119,47,0,Math.PI*2);ctx.fillStyle='#ffffff30';ctx.fill();
    ctx.fillStyle='#423529';ctx.textAlign='center';ctx.font='52px Georgia';ctx.fillText(card.type==='attack'?'⚔':['shield','teamshield'].includes(card.type)?'◇':'✦',96,137);ctx.font='600 23px serif';ctx.fillText(card.name??'知識卡牌',96,219,154);ctx.font='20px Georgia';ctx.fillText(String(card.value??'✦'),96,252);
    ctx.beginPath();ctx.arc(29,30,21,0,Math.PI*2);ctx.fillStyle='#427f99';ctx.fill();ctx.strokeStyle='#d8cb93';ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#fff4d6';ctx.font='bold 28px Georgia';ctx.fillText(String(card.cost??1),29,40);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const material=new THREE.MeshStandardMaterial({map:texture,roughness:.8,emissive:'#c7b182',emissiveIntensity:.12});heldFaces.set(id,material);return material;
  }
  function setHolding(index,value){
    const u=units[index];if(!u||u.holding===value)return;u.holding=value;
    u.equipment.forEach(item=>item.node.visible=value?false:item.visible);
    if(!u.mixer)return;
    if(value){const clip=THREE.AnimationClip.findByName(u.clips,'Unarmed_Idle');if(clip){u.holdAction=u.mixer.clipAction(clip);u.holdAction.reset().setEffectiveWeight(1).play();u.idle.crossFadeTo(u.holdAction,.2,false);}}
    else{u.holdAction?.stop();u.holdAction=null;u.idle.stopFading().reset().setEffectiveWeight(1).play();}
  }
  function updateHand(dt){
    for(let index=0;index<2;index++){
      const unit=units[index],player=latestState?.players[index],hand=player?.hand??[],count=hand.length,handFan=handFans[index];
      const holding=!!player&&latestState.phase==='battle'&&player.hp>0&&!latestState.ready[index]&&!!latestState.handViews?.[index]&&!playerActing(playingEvent,index,latestState.players.length);
      setHolding(index,holding);
      unit.handBlend=animate?THREE.MathUtils.lerp(unit.handBlend??0,holding?1:0,1-Math.exp(-dt*9)):holding?1:0;
      handFan.visible=holding&&count>0&&unit.handBlend>.03;
      if(!handFan.visible)continue;
      handFan.scale.setScalar(.2+.8*unit.handBlend);
      if(handFan.userData.handKey!==hand.join(':')){
        handFan.userData.handKey=hand.join(':');
        for(const child of [...handFan.children]){child.geometry.dispose();handFan.remove(child);}
        hand.forEach((id,i)=>{const angle=(i-(count-1)/2)*.26,card=new THREE.Mesh(new THREE.BoxGeometry(.25,.37,.012),[heldEdge,heldEdge,heldEdge,heldEdge,heldFace(id),heldBack]);card.position.set(Math.sin(angle)*.215,Math.cos(angle)*.215,i*.005);card.rotation.z=-angle;handFan.add(card);});
      }
      // Bend the empty arm toward the cards after the idle mixer has updated.
      function aimBone(bone,end,target){if(!bone||!end)return;unit.group.updateMatrixWorld(true);const start=bone.getWorldPosition(new THREE.Vector3()),from=end.getWorldPosition(new THREE.Vector3()).sub(start).normalize(),to=target.sub(start).normalize();const delta=new THREE.Quaternion().setFromUnitVectors(from,to),worldRotation=bone.getWorldQuaternion(new THREE.Quaternion()),rotation=bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(delta.multiply(worldRotation));bone.quaternion.slerp(rotation,unit.handBlend);}
      aimBone(unit.model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('upperarm.r')),unit.model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('lowerarm.r')),unit.group.localToWorld(new THREE.Vector3(-.45,.55,.12)));
      aimBone(unit.model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('lowerarm.r')),unit.handBone,unit.group.localToWorld(new THREE.Vector3(-.5,.55,.38)));
      unit.group.updateMatrixWorld(true);const anchor=unit.handBone?.getWorldPosition(new THREE.Vector3())??unit.group.position.clone().add(new THREE.Vector3(0,1.1,0));
      // Every card pivots around the grip, with physical gold edges and artwork.
      handFan.position.copy(anchor).add(new THREE.Vector3(0,.035,.035));handFan.quaternion.copy(camera.quaternion);handFan.rotateY(index===active?-.18:Math.PI-.18);handFan.rotateZ(-.2);
    }
  }
  let viewportWidth=container.clientWidth,viewportHeight=container.clientHeight;
  const menu=document.getElementById('hand-section');let menuWidth=600,menuHeight=270;
  new ResizeObserver(entries=>{const width=entries[0].borderBoxSize?.[0]?.inlineSize||menu.offsetWidth,height=entries[0].borderBoxSize?.[0]?.blockSize||menu.offsetHeight;if(width&&height){menuWidth=width;menuHeight=height;}}).observe(menu);
  function updateCamera(){
    const portrait=camera.aspect<.85,d=distance*(portrait?1.24:1),tilt=portrait?Math.max(elevation,.5):elevation;
    camera.position.set(Math.sin(angle)*d,Math.sin(tilt)*d,Math.cos(angle)*d*.92);const look=target.clone();
    if(viewBlend>0){
      const enemies=positions.slice(2,2+(latestState?.enemies?.length??2)),center=enemies.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).multiplyScalar(1/enemies.length);
      const home=positions[handActor],forward=center.clone().sub(home).setY(0).normalize().applyAxisAngle(new THREE.Vector3(0,1,0),handYaw),right=new THREE.Vector3().crossVectors(forward,new THREE.Vector3(0,1,0));
      const shoulderHeight=portrait?3.15:3.35;
      const focusIndex=latestState.enemies.findIndex(e=>e.id===latestState.selectedEnemyId);
      if(focusIndex>=0)center.lerp(positions[focusIndex+2],.18);
      const shoulder=home.clone().add(new THREE.Vector3(0,shoulderHeight+handPitch,0)).addScaledVector(forward,-3.5*distance/14.6).addScaledVector(right,portrait?2.55:3.35);
      camera.position.lerp(shoulder,viewBlend);look.lerp(center.add(new THREE.Vector3(0,1.1+handPitch*.3,0)),viewBlend);
    }
    camera.fov=THREE.MathUtils.lerp(overviewFov,portrait?69:56,viewBlend);camera.updateProjectionMatrix();camera.lookAt(look);
  }
  function resize(){const w=viewportWidth=container.clientWidth,h=viewportHeight=container.clientHeight;const compact=w/h<.85,layout=compact?[[-1.5,.26,1.8],[1.5,.26,1.8],[-2.8,.26,-1.5],[0,.26,-1.9],[2.8,.26,-1.5]]:[[-1.25,.26,1.65],[-3,.26,.15],[0,.26,-1.8],[2.4,.26,.1],[3.7,.26,-.9]];if(latestState?.players.length===1){layout[0]=compact?[-2.5,.26,1.5]:[-1.8,.26,1.1];if(compact){layout[2]=[-.2,.26,-1.5];layout[3]=[2.5,.26,-.7];}}layout.forEach((p,i)=>{positions[i].set(...p);if(!director?.isPlaying){units[i].group.position.copy(positions[i]);const facing=i<2?positions[3]:positions[0];units[i].group.rotation.y=Math.atan2(facing.x-positions[i].x,facing.z-positions[i].z);}});director?.setHomeRotations(units.map((u,i)=>{const facing=i<2?positions[3]:positions[0];return Math.atan2(facing.x-positions[i].x,facing.z-positions[i].z);}));renderer.setSize(w,h);camera.aspect=w/h;overviewFov=h<500?60:w<600&&h<650?64:w/h<.85?54:40;camera.fov=overviewFov;camera.clearViewOffset();camera.updateProjectionMatrix();updateCamera();}
  function zoom(delta,mode=0){zoomTarget=THREE.MathUtils.clamp(zoomDistance(zoomTarget,delta,mode),handView?14:12,22);const label=document.getElementById('zoom-value');if(label)label.textContent=`${Math.round(14.6/zoomTarget*100)}%`;}
  renderer.domElement.addEventListener('wheel',event=>{event.preventDefault();zoom(event.deltaY,event.deltaMode);},{passive:false});
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(container);resize();
  const raycaster=new THREE.Raycaster();
  function pickedCharacter(e){const rect=renderer.domElement.getBoundingClientRect();raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);const hits=raycaster.intersectObjects(units.slice(0,latestState?.players.length??1).map(u=>u.group),true).filter(hit=>{let node=hit.object;while(node&&node!==world){if(!node.visible)return false;node=node.parent;}return true;});if(!hits.length)return -1;return units.findIndex(u=>{let node=hits[0].object;while(node){if(node===u.group)return true;node=node.parent;}return false;});}
  renderer.domElement.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,angle,elevation,handYaw,handPitch,moved:false};renderer.domElement.setPointerCapture(e.pointerId);});
  renderer.domElement.addEventListener('pointermove',e=>{if(!drag){renderer.domElement.style.cursor=pickedCharacter(e)===active?'pointer':'grab';return;}if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>7)drag.moved=true;if(!drag.moved)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(handView){handYaw=THREE.MathUtils.clamp(drag.handYaw-dx*.003,-.28,.28);handPitch=THREE.MathUtils.clamp(drag.handPitch+dy*.0035,-.35,.45);}else{angle=drag.angle-dx*.006;elevation=THREE.MathUtils.clamp(drag.elevation+dy*.0015,.46,.66);}updateCamera();});
  renderer.domElement.addEventListener('pointerup',e=>{const click=drag&&!drag.moved;drag=null;if(click){const index=pickedCharacter(e);if(index>=0)onCharacterClick(index);}});renderer.domElement.addEventListener('pointercancel',()=>drag=null);
  const labels=[document.querySelector('.knight-label'),document.querySelector('.mage-label')];
  const labelSizes=labels.map(el=>({width:el.offsetWidth||154,height:el.offsetHeight||75}));
  labels.forEach((el,i)=>new ResizeObserver(()=>{labelSizes[i]={width:el.offsetWidth,height:el.offsetHeight};}).observe(el));
  function positionLabel(el,pos,offset=0){const p=pos.clone().project(camera);el.style.left=`${(p.x*.5+.5)*viewportWidth}px`;el.style.top=`${(-p.y*.5+.5)*viewportHeight+offset}px`;el.style.transform='translateX(-50%)';el.style.right='auto';}
  const floating=[];
  function onFloat(position,text,type,detail){
    const el=document.createElement('div');el.className=`combat-float ${type}`;const number=document.createElement('strong');number.textContent=text;el.append(number);if(detail){const label=document.createElement('small');label.textContent=detail;el.append(label);}container.append(el);const item={el,position};floating.push(item);setTimeout(()=>{el.remove();const index=floating.indexOf(item);if(index>=0)floating.splice(index,1);},1500);
  }
  const rebuildDirector=()=>{director?.finish();director=createCombatDirector({world,units,positions,camera,onFloat});director.setMotion(animate);};rebuildDirector();
  document.addEventListener('visibilitychange',()=>{if(document.hidden)director.finish();clock.getDelta();});
  const clock=new THREE.Clock();let time=0;
  function frame(){requestAnimationFrame(frame);const elapsed=clock.getDelta(),dt=Math.min(elapsed,.05);if(!isVisible||document.hidden){director.update(elapsed);return;}time+=dt;if(animate||director.isPlaying){units.forEach(u=>u?.mixer?.update(dt*(director.isPlaying?speed:1)));if(!director.isPlaying)units.slice(2).forEach((u,i)=>{u.group.position.y=positions[i+2].y+Math.sin(time*1.5+i)*.035;u.group.rotation.z=Math.sin(time*.9+i)*.015;});core.material.emissiveIntensity=1.5+Math.sin(time*2)*.5;spores.rotation.y=time*.012;spores.position.y=Math.sin(time*.3)*.15;crystals.forEach((c,i)=>c.rotation.y+=dt*.12);}
    distance=animate?THREE.MathUtils.lerp(distance,zoomTarget,Math.min(1,dt*10)):zoomTarget;
    const focus=handView&&!director.isPlaying?1:0;viewBlend=animate?THREE.MathUtils.lerp(viewBlend,focus,1-Math.exp(-dt*7)):focus;if(Math.abs(viewBlend-focus)<.001)viewBlend=focus;
    const menuLayout=actionMenuPosition({width:viewportWidth,height:viewportHeight,menuWidth,menuHeight});
    if(!menu.hidden){menu.style.setProperty('--menu-x',`${menuLayout.left}px`);menu.style.setProperty('--menu-y',`${menuLayout.top}px`);}
    // UI visibility, status effects and death animations must not reframe combat.
    camera.clearViewOffset();camera.updateProjectionMatrix();updateCamera();
    const feet=positions.map(pos=>{const p=pos.clone().project(camera);return {y:(-p.y*.5+.5)*viewportHeight};});
    const framingOffset=battlefieldFraming({playerFeet:feet.slice(0,latestState?.players.length??1),enemyFeet:feet.slice(2,2+(latestState?.enemies.length??2)),width:viewportWidth,height:viewportHeight,menuTop:menuLayout.top,handBlend:viewBlend});
    camera.setViewOffset(viewportWidth,viewportHeight,0,framingOffset,viewportWidth,viewportHeight);camera.updateProjectionMatrix();
    // Nearby canopies must not cover the actor when orbiting at hand height.
    trees.forEach(tree=>tree.visible=latestState?.enemy.floor!==4&&(viewBlend<.05||Math.hypot(tree.position.x-camera.position.x,tree.position.z-camera.position.z)>3.6));
    director.update(elapsed*speed);updateHand(dt);
    const unitPos=positions[active]||positions[0];activeRing.position.set(unitPos.x,.29,unitPos.z);activeRing.material.opacity=animate?.55+Math.sin(time*3)*.2:.6;
    const marked=units.find(u=>u.enemyId===latestState?.selectedEnemyId),markedAlive=latestState?.enemies.find(e=>e.id===latestState.selectedEnemyId)?.hp>0;
    targetRing.visible=latestState?.phase==='battle'&&!!marked&&markedAlive;
    if(targetRing.visible){targetRing.position.set(marked.group.position.x,.295,marked.group.position.z);targetMaterial.opacity=animate?.82+Math.sin(time*3)*.14:.95;}
    const playerLabels=labels.filter(el=>!el.hidden),enemyLabels=[...document.querySelectorAll('[data-enemy-plate]')].filter(el=>!el.hidden);
    const anchors=playerLabels.map(el=>{const projected=units[Number(el.dataset.unitSlot)].group.position.clone().project(camera);return{x:(projected.x*.5+.5)*viewportWidth,y:(-projected.y*.5+.5)*viewportHeight};});
    const plates=underUnitPositions({anchors,sizes:playerLabels.map(el=>({width:el.offsetWidth||110,height:el.offsetHeight||70})),width:viewportWidth,gap:5});
    playerLabels.forEach((el,i)=>{el.style.left=`${plates[i].left}px`;el.style.top=`${plates[i].top}px`;el.style.transform='none';el.style.right='auto';});
    const headAnchors=enemyLabels.map(el=>{const slot=Number(el.dataset.unitSlot),height=latestState?.enemies[slot-2]?.boss?2.75:2.1,p=units[slot].group.position.clone().add(new THREE.Vector3(0,height,0)).project(camera);return{x:(p.x*.5+.5)*viewportWidth,y:Math.max(viewBlend>.5&&viewportWidth<800?152:90,(-p.y*.5+.5)*viewportHeight-(el.offsetHeight||60)-12)};});
    const heads=underUnitPositions({anchors:headAnchors,sizes:enemyLabels.map(el=>({width:el.offsetWidth||120,height:el.offsetHeight||60})),width:viewportWidth,gap:8});
    enemyLabels.forEach((el,i)=>{el.style.left=`${heads[i].left}px`;el.style.top=`${heads[i].top}px`;el.style.transform='none';el.style.right='auto';const intent=document.querySelector(`[data-enemy-intent="${el.dataset.enemyPlate}"]`);if(intent){intent.style.left=`${heads[i].left+heads[i].width/2}px`;intent.style.top=`${Math.max(70,heads[i].top-intent.offsetHeight-8)}px`;intent.style.transform='translateX(-50%)';}});
    floating.forEach(({el,position})=>positionLabel(el,position));
    // Fade only the foreground avatar when its silhouette covers a live enemy.
    for(let i=0;i<2;i++){
      const unit=units[i];
      let fade=false;
      if(viewBlend>.35&&unit.group.visible){
        const head=positions[i].clone().add(new THREE.Vector3(0,1.65,0)).project(camera);
        fade=latestState.enemies.some((enemy,j)=>{
          if(enemy.hp<=0)return false;
          const point=positions[j+2].clone().add(new THREE.Vector3(0,1.25,0)).project(camera);
          return Math.abs(head.x-point.x)*camera.aspect<.56&&Math.abs(head.y-point.y)<.58;
        });
      }
      if(fade===unit.faded)continue;
      unit.faded=fade;
      unit.model.traverse(node=>{
        if(!node.isMesh)return;
        const material=node.material;
        material.transparent=fade;
        material.depthWrite=!fade;
        material.opacity=fade?.21:1;
        material.needsUpdate=true;
      });
    }
    renderer.render(scene,camera);
  }requestAnimationFrame(frame);document.getElementById('scene-loading')?.remove();onReady();
  new IntersectionObserver(entries=>{isVisible=entries[0].isIntersecting;clock.getDelta();}).observe(container);
  const api={update(state){
    latestState=state;active=state.active;
    const sceneKey=`${state.mode}:${state.stage}:${state.players.map(p=>p.roleId).join(':')}`;
    if(stage!==sceneKey){
      director.finish();stage=sceneKey;
      setTerrain(state.enemy.floor);
      const missing=required(state).filter(name=>!templates[name]&&modelNames.includes(name));
      if(missing.length)Promise.all(missing.map(loadModel)).then(()=>{
        if(stage!==sceneKey)return;
        const refresh=()=>{
          if(stage!==sceneKey)return;
          if(director.isPlaying){requestAnimationFrame(refresh);return;}
          stage=null;
          api.update(latestState);
        };
        refresh();
      });
      if(!missing.length)for(const unit of encounters[state.stage+1]?.formation??[])loadModel(unit.model);
      for(let i=0;i<2;i++){world.remove(units[i].group);units[i].group.traverse(n=>{if(n.isMesh)(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose());});units[i]=makeUnit(state.players[i]?.model||'Knight',i,false,state.enemy.floor);units[i].group.visible=!!state.players[i]&&(state.phase!=='lobby'||i===0);}
      for(let i=2;i<5;i++){world.remove(units[i].group);units[i].group.traverse(n=>{if(n.isMesh)(Array.isArray(n.material)?n.material:[n.material]).forEach(m=>m.dispose());});const enemy=state.enemies[i-2];units[i]=makeUnit(enemy?.model||'Skeleton_Minion',i,enemy?.boss,state.enemy.floor);units[i].enemyId=enemy?.id;units[i].group.visible=!!enemy;}
      rebuildDirector();resize();const theme=floors[(state.enemy.floor||1)-1];if(theme){scene.background.set(theme.background);scene.fog.color.set(theme.fog);light.color.set(theme.light);magicMat.color.set(theme.color);}
      renderer.domElement.setAttribute('aria-label',`3D 遺跡戰場，正在迎戰${state.enemies.map(e=>e.name).join('、')}`);
    }
    for(let i=0;i<2;i++)units[i].group.visible=!!state.players[i]&&(state.phase!=='lobby'||i===0);
    units.slice(2).forEach((u,i)=>u.group.visible=!!state.enemies[i]&&(state.enemies[i].hp>0||(director.isPlaying&&(director.enemyId===state.enemies[i].id||director.isDefeating(state.enemies[i].id)))));
  },setHandView(value,index=active){if(value&&!handView){handYaw=0;handPitch=0;}handView=!!value;handActor=index;if(handView)zoomTarget=Math.max(14,zoomTarget);},getHandAnchor(){const pos=units[handActor]?.handBone?.getWorldPosition(new THREE.Vector3())??positions[handActor].clone().add(new THREE.Vector3(0,1.1,0));const p=pos.project(camera);return {x:(p.x*.5+.5)*viewportWidth,y:(-p.y*.5+.5)*viewportHeight};},async play(event,options){playingEvent=event;for(let i=0;i<2;i++)if(playerActing(event,i,latestState?.players.length??1))setHolding(i,false);try{await director.play(event,options);}finally{playingEvent=null;if(latestState)units.slice(2).forEach((u,i)=>u.group.visible=(latestState.enemies[i]?.hp??0)>0);}},zoom(delta){zoom(delta);},resetCamera(){angle=.17;handYaw=0;handPitch=0;elevation=.54;distance=zoomTarget=14.6;const label=document.getElementById('zoom-value');if(label)label.textContent='100%';updateCamera();},setSpeed(fast){speed=fast?1.65:1;},setMotion(value){animate=value;director.setMotion(value);}};
  return api;
}
