import assert from 'node:assert/strict';
import {actionMenuPosition,underUnitPositions,overlaps,battlefieldFraming} from '../dist/hud-layout.js';
for(const sample of [
 {width:1280,height:720,menuWidth:652,menuHeight:280},
 {width:1920,height:1080,menuWidth:844,menuHeight:342},
 {width:630,height:1000,menuWidth:365,menuHeight:250},
 {width:390,height:844,menuWidth:366,menuHeight:245},
 {width:320,height:568,menuWidth:296,menuHeight:220},
 {width:844,height:390,menuWidth:290,menuHeight:160}
]){
 const position=actionMenuPosition({...sample,actorX:200,actorY:200});
 assert.ok(Math.abs(position.left+sample.menuWidth/2-sample.width/2)<=1);
 assert.ok(position.top>=55);
 assert.ok(position.top+sample.menuHeight<=sample.height-(sample.width<600||(sample.width<900&&sample.height>=600)?120:18));
 assert.deepEqual(actionMenuPosition({...sample,actorX:600,actorY:450}),position,'Switching actors must not move the fixed hand.');
 const narrow=sample.width<600,plateWidth=narrow?(sample.width<360?90:110):154,height=75;
 const anchors=[{x:sample.width*.4,y:position.top-height-20},{x:sample.width*.32,y:position.top-height-50},{x:sample.width*.61,y:position.top-height-40}];
 const plates=underUnitPositions({anchors,sizes:anchors.map(()=>({width:plateWidth,height})),width:sample.width});
 for(const [i,p] of plates.entries()){
   assert.equal(p.top,Math.round(anchors[i].y+8),'Health must remain below the model feet.');
   assert.ok(!overlaps(p,{...position,width:sample.menuWidth,height:sample.menuHeight}));
   assert.ok(p.left>=0&&p.left+p.width<=sample.width);
   assert.ok(plates.every((other,j)=>i===j||!overlaps(p,other)));
 }
}
console.log('HUD layout passed: fixed bottom-center hand, actor-independent position, and separate foot-anchored health plates across six viewports.');
// Closing the hand must be a continuous transition, even at the old .01 cutoff.
for(const width of [390,1280]){
 const sample={width,height:844,menuTop:450,playerFeet:[{y:620},{y:580}],enemyFeet:[{y:450},{y:500}]};
 const overview=battlefieldFraming({...sample,handBlend:0}),shoulder=battlefieldFraming({...sample,handBlend:1});
 assert.ok(Number.isFinite(overview)&&Number.isFinite(shoulder));
 let previous=overview;
 for(let i=1;i<=1000;i++){
   const current=battlefieldFraming({...sample,handBlend:i/1000});
   assert.ok(Math.abs(current-previous)<1,'Opening/closing the hand must not jump the camera at a HUD visibility threshold.');
   previous=current;
 }
 assert.equal(battlefieldFraming({...sample,handBlend:-1}),overview);
 assert.equal(battlefieldFraming({...sample,handBlend:2}),shoulder);
}
console.log('Camera framing passed: continuous hand transitions, stable home anchors and bounded blend.');
for(const width of [320,390,714,1280]){
 const anchors=[{x:width*.28,y:200},{x:width*.14,y:160},{x:width*.48,y:110},{x:width*.75,y:170},{x:width*.77,y:80}],sizes=anchors.map((_,i)=>({width:i<2?110:94,height:70}));
 const plates=underUnitPositions({anchors,sizes,width,gap:5});
 for(let i=0;i<plates.length;i++){assert.ok(plates[i].left>=0&&plates[i].left+plates[i].width<=width);assert.ok(plates[i].top>=anchors[i].y);for(let j=i+1;j<plates.length;j++)assert.ok(!overlaps(plates[i],plates[j]));}
}
