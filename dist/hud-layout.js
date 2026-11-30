const clamp=(value,min,max)=>Math.min(Math.max(value,min),Math.max(min,max));

// Center the hand at the bottom. Narrow portrait screens reserve a control row.
export function actionMenuPosition({width,height,menuWidth,menuHeight}) {
  const bottom=width<600||(width<900&&height>=600)?120:18;
  return {left:Math.round(Math.max(8,(width-menuWidth)/2)),top:Math.round(Math.max(height<600?55:100,height-menuHeight-bottom))};
}

export const overlaps=(a,b,gap=0)=>a.left<b.left+b.width+gap&&a.left+a.width+gap>b.left&&a.top<b.top+b.height+gap&&a.top+a.height+gap>b.top;

// Frame from fixed home positions, never from animated actors or live HUD sizes.
// Blending the reserved space with the camera avoids a jump when the hand closes.
export function battlefieldFraming({playerFeet,enemyFeet,width,height,menuTop,handBlend}){
  const blend=clamp(handBlend,0,1),enemyBottom=Math.max(0,...enemyFeet.map(p=>p.y+8));
  const playerBottom=Math.max(enemyBottom,...playerFeet.map(p=>p.y+88));
  const bottom=playerBottom+(enemyBottom-playerBottom)*blend;
  const overviewBoundary=height-(width<800?220:170),handBoundary=menuTop-20;
  return bottom-(overviewBoundary+(handBoundary-overviewBoundary)*blend);
}

// Health plates stay below their actors. Separate only the plates that overlap,
// retaining their own vertical anchor rather than moving them above a model.
export function underUnitPositions({anchors,sizes,width,gap=8}){
  const edge=8,plates=anchors.map((a,i)=>({left:clamp(a.x-sizes[i].width/2,edge,width-sizes[i].width-edge),top:a.y+8,...sizes[i],index:i}));
  // Five combatants cannot fit in one row on phones. Place each plate at or
  // below its own feet, moving only colliding plates to the next available row.
  if(plates.reduce((n,p)=>n+p.width,0)+gap*(plates.length-1)>width-edge*2){
    const placed=[];
    for(const plate of [...plates].sort((a,b)=>a.top-b.top||a.left-b.left)){
      let blocker;while((blocker=placed.find(p=>overlaps(plate,p,gap))))plate.top=blocker.top+blocker.height+gap;
      placed.push(plate);
    }
    return plates.map(p=>({...p,left:Math.round(p.left),top:Math.round(p.top)}));
  }
  const groups=plates.map(p=>[p]);
  for(let i=0;i<groups.length;i++)for(let j=i+1;j<groups.length;){
    if(groups[i].some(a=>groups[j].some(b=>overlaps(a,b,gap)))){groups[i].push(...groups.splice(j,1)[0]);i=-1;break;}else j++;
  }
  for(const group of groups){if(group.length<2)continue;group.sort((a,b)=>anchors[a.index].x-anchors[b.index].x);const total=group.reduce((n,p)=>n+p.width,0)+gap*(group.length-1),center=group.reduce((n,p)=>n+anchors[p.index].x,0)/group.length;let left=clamp(center-total/2,edge,width-total-edge);for(const plate of group){plate.left=left;left+=plate.width+gap;}}
  if(plates.some((p,i)=>plates.some((other,j)=>j>i&&overlaps(p,other,gap)))){
    const ordered=[...plates].sort((a,b)=>anchors[a.index].x-anchors[b.index].x),total=ordered.reduce((n,p)=>n+p.width,0)+gap*(ordered.length-1);
    let left=clamp(anchors.reduce((n,a)=>n+a.x,0)/anchors.length-total/2,edge,width-total-edge);
    for(const plate of ordered){plate.left=left;left+=plate.width+gap;}
  }
  return plates.sort((a,b)=>a.index-b.index).map(p=>({...p,left:Math.round(p.left),top:Math.round(p.top)}));
}
