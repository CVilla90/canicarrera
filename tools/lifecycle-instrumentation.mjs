/** Installed before app boot, only in the isolated lifecycle test browser. */
export const lifecycleInstrumentation=`(() => {
  const stats=window.__lifecycleResources={encoders:{video:0,audio:0},ports:0,raf:0,gpu:{}};
  for(const [name,kind] of [['VideoEncoder','video'],['AudioEncoder','audio']]) {
    const Native=window[name];if(!Native)continue;
    window[name]=new Proxy(Native,{construct(Target,args){
      const instance=Reflect.construct(Target,args);stats.encoders[kind]++;
      const close=instance.close.bind(instance);let closed=false;
      instance.close=()=>{try{return close();}finally{if(!closed){closed=true;stats.encoders[kind]--;}}};
      return instance;
    }});
  }
  const NativeChannel=window.MessageChannel;
  window.MessageChannel=new Proxy(NativeChannel,{construct(Target,args){
    const channel=Reflect.construct(Target,args);stats.ports+=2;
    for(const port of [channel.port1,channel.port2]) {const close=port.close.bind(port);let closed=false;
      port.close=()=>{if(!closed){closed=true;stats.ports--;}return close();};}
    return channel;
  }});
  const pending=new Set(),raf=requestAnimationFrame.bind(window),cancel=cancelAnimationFrame.bind(window);
  window.requestAnimationFrame=callback=>{const id=raf(time=>{pending.delete(id);stats.raf=pending.size;callback(time);});pending.add(id);stats.raf=pending.size;return id;};
  window.cancelAnimationFrame=id=>{pending.delete(id);stats.raf=pending.size;cancel(id);};
  for(const name of ['Buffer','Texture','Framebuffer','Renderbuffer','Program']) {
    stats.gpu[name]=0;
    let live=new WeakSet();
    window.addEventListener('webglcontextlost',()=>{stats.gpu[name]=0;live=new WeakSet();},true);
    for(const Constructor of [window.WebGLRenderingContext,window.WebGL2RenderingContext]) {
      if(!Constructor)continue;
      const prototype=Constructor.prototype,create=prototype['create'+name],remove=prototype['delete'+name];
      prototype['create'+name]=function(...args){const object=create.apply(this,args);if(object&&!live.has(object)){live.add(object);stats.gpu[name]++;}return object;};
      prototype['delete'+name]=function(object){if(object&&live.has(object)){live.delete(object);stats.gpu[name]--;}return remove.call(this,object);};
    }
  }
})();`;
