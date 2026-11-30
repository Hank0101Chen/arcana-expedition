// A single consumer prevents polling and action responses from playing over one another.
export function createEventQueue(play,{onIdle=()=>{}}={}){
  let queue=[],seen=new Set(),running=null,generation=0,minimum=0;
  function enqueue(events){
    for(const e of events){if(e.id<=minimum||seen.has(e.id))continue;seen.add(e.id);queue.push(e);}
    queue.sort((a,b)=>a.id-b.id);
    if(running||!queue.length)return running??Promise.resolve();
    const token=generation;
    running=(async()=>{try{while(queue.length&&generation===token)await play(queue.shift());}finally{if(generation===token){running=null;onIdle();}}})();return running;
  }
  return {enqueue,reset(last=0){generation++;queue=[];seen=new Set();minimum=last;running=null;},get busy(){return !!running;}};
}
