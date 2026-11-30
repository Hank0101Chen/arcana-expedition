import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from '../dist/vendor/three/three.module.js';

// Node has no browser import map. Resolve only the two imports before running
// the actual director against real Three.js objects, without a WebGL renderer.
const source=readFileSync(new URL('../dist/combat.js',import.meta.url),'utf8')
  .replace("from 'three'",`from '${new URL('../dist/vendor/three/three.module.js',import.meta.url).href}'`)
  .replace(/from '\.\/presentation-state\.js[^']*'/,`from '${new URL('../dist/presentation-state.js',import.meta.url).href}'`);
const {createCombatDirector}=await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const world=new THREE.Group(),positions=[[-2,0,1],[-3,0,0],[0,0,-2],[2,0,0],[3,0,-1]].map(p=>new THREE.Vector3(...p));
const units=positions.map((p,i)=>{
  const group=new THREE.Group(),model=new THREE.Group();
  model.add(new THREE.Mesh(new THREE.BoxGeometry(1,2,1),new THREE.MeshStandardMaterial()));
  group.add(model);group.position.copy(p);world.add(group);
  return {group,model,clips:[],enemyId:i>=2?`enemy-${i}`:undefined,roleId:i===0?'knight':'mage'};
});
const camera=new THREE.PerspectiveCamera(40,16/9,.1,120);camera.position.set(2,8,14);camera.lookAt(0,1,0);camera.setViewOffset(1280,720,0,83,1280,720);
const initial={position:camera.position.toArray(),rotation:camera.quaternion.toArray(),projection:camera.projectionMatrix.toArray()};
const director=createCombatDirector({world,units,positions,camera});
const before={players:[{hp:52,shield:0}],enemies:[{id:'enemy-2',hp:20,shield:0},{id:'enemy-3',hp:30,shield:0}]};
const after=structuredClone(before);after.enemies[0].hp=12;
const events=[
  {kind:'card',type:'attack',actor:0,targetId:'enemy-2',visualBefore:before,visualAfter:after},
  {kind:'enemy',model:'Skeleton_Minion',style:'slash',enemyId:'enemy-2',targets:[0],visualBefore:after,visualAfter:after,hits:[{damage:5,blocked:0}]},
  {kind:'enemySupport',type:'guard',value:5,enemyId:'enemy-3',visualBefore:after,visualAfter:after}
];
for(const event of events){
  let completed=false;const playing=director.play(event).then(()=>completed=true);
  for(let i=0;i<90;i++){
    director.update(.05);
    assert.deepEqual(camera.position.toArray(),initial.position,'Combat must not nudge the camera at impact or completion.');
    assert.deepEqual(camera.quaternion.toArray(),initial.rotation);
    assert.deepEqual(camera.projectionMatrix.toArray(),initial.projection);
  }
  await playing;assert.ok(completed);assert.equal(director.isPlaying,false,'An animation must release the input queue.');
}
console.log('Combat camera passed: player attacks, enemy attacks and support leave the camera fixed and complete normally.');
