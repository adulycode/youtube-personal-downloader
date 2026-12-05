const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const manifest=JSON.parse(fs.readFileSync('extension/manifest.json'));
for(const origin of ['https://stone.mwfygywc.cc','https://stone.wgssxzmb.cc','https://yeguodj.com']) {
  const match=manifest.content_scripts.find(group=>group.matches.includes(origin+'/*'));
  assert.deepEqual(match.js,['video-url.js','content.js']);
  let changed, observed, parent, useShare=true;
  const pending=[];
  const button={setAttribute(){},addEventListener(){}};
  const status={textContent:''};
  const mount={dataset:{},get parentElement(){return parent;},remove(){parent=null;},
    toggleAttribute(name,on){this.dataset[name]=on;},attachShadow(){return {querySelector:s=>s==='button'?button:status};}};
  let closeCount=0;
  const closeAd={click(){closeCount++;}};
  const player={
    querySelector:selector=>selector.includes('关闭暂停广告')?closeAd:null,
    querySelectorAll:()=>useShare?[share]:[],
    append(){parent=player;}
  };
  const share={getClientRects:()=>[1],get nextElementSibling(){return parent===this?mount:null;},after(){parent=this;}};
  const adStyle={isConnected:false};
  const context={
    URL,location:{origin,href:origin+'/'},
    requestAnimationFrame:fn=>pending.push(fn),
    window:{navigation:{addEventListener:(name,fn)=>{assert.equal(name,'currententrychange');changed=fn;}},addEventListener(){}},
    chrome:{runtime:{id:'test',onMessage:{addListener(){}}},storage:{local:{get:async()=>({})},onChanged:{addListener(){}}}},
    document:{createElement:tag=>tag==='style'?adStyle:mount,querySelector:s=>s==='.drama-play'?player:null,
      documentElement:{append(element){assert.equal(element,adStyle);element.isConnected=true;}}},
    performance:{getEntriesByType:()=>[]},
    PerformanceObserver:class{observe(){}},MutationObserver:class{constructor(fn){observed=fn;}observe(){}}
  };
  vm.createContext(context);
  for(const file of match.js) vm.runInContext(fs.readFileSync('extension/'+file,'utf8'),context);
  assert.equal(adStyle.isConnected,true);
  assert.equal(parent,null);
  context.location.href=origin+'/drama/video/3736/';
  changed();observed();assert.equal(pending.length,1);
  pending.shift()();assert.equal(parent,share);
  assert.equal(mount.dataset['data-fallback'],false);
  assert.equal(closeCount,1);
  useShare=false;
  context.location.href=origin+'/drama/video/3736/ep-2/';
  changed();pending.shift()();assert.equal(parent,player);
  assert.equal(mount.dataset['data-fallback'],true);
  useShare=true;observed();pending.shift()();assert.equal(parent,share);
  assert.equal(closeCount,1);
  context.location.href=origin+'/';
  changed();pending.shift()();assert.equal(parent,null);
  console.log('PASS: home -> episode 3736 -> next episode -> home for '+origin);
}
