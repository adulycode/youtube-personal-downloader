const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const root=path.resolve(__dirname,'..');
let listener,receive,disconnected,nativeRequest;
const stonePages=['https://stone.wgssxzmb.cc/drama/video/4165/ep-7/',
  'https://stone.mwfygywc.cc/drama/video/4165/ep-7/', 'https://yeguodj.com/drama/video/4165/ep-7/'];
let stonePage=stonePages[0];
const stored={};
const connection={
  onMessage:{addListener:f=>receive=f},onDisconnect:{addListener:f=>disconnected=f},
  postMessage:msg=>{nativeRequest=msg;},disconnect:()=>disconnected?.()
};
const context={URL,Date,setTimeout,clearTimeout,chrome:{
  tabs:{query:async()=>[{url:'https://www.youtube.com/shorts/1Ujb6FTm59I'}],get:async()=>({url:stonePage})},
  runtime:{id:'test',onStartup:{addListener:()=>{}},onInstalled:{addListener:()=>{}},
    onMessage:{addListener:f=>listener=f},connectNative:()=>connection},
  alarms:{create:()=>{},onAlarm:{addListener:()=>{}}},
  storage:{local:{set:async s=>Object.assign(stored,s),get:async()=>stored}}
}};
vm.createContext(context);
context.importScripts=file=>vm.runInContext(fs.readFileSync(path.join(root,'extension',file),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(root,'extension/background.js'),'utf8'),context);
const send=(message,sender={})=>new Promise(resolve=>listener(message,{id:'test',...sender},resolve));
(async()=>{
  const started=await send({action:'start',url:'https://www.youtube.com/watch?v=1Ujb6FTm59I',format:'mp4',quality:1080});
  assert(started.ok);assert(started.job.busy);assert.equal(started.job.stage,'connecting');
  receive({type:'progress',stage:'downloading',message:'42.5%',percent:42.5});
  let current=await send({action:'get_job'});
  assert.equal(current.job.percent,42.5);assert(current.job.busy);
  receive({type:'progress',stage:'processing',message:'merging'});
  current=await send({action:'get_job'});
  assert.equal(current.job.stage,'processing');assert.equal(current.job.percent,undefined);
  receive({type:'done',message:'saved'});
  current=await send({action:'get_job'});
  assert.equal(current.job.stage,'done');assert.equal(current.job.percent,100);assert.equal(current.job.busy,false);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(stored.job.stage,'done');
  console.log('PASS: start acknowledgment and job polling track progress, processing and completion');
  const stream='https://op.orwebn.cn/videos5/abcd/abcd.m3u8';
  const firstEpisode='https://stone.mwfygywc.cc/drama/video/4165/ep-1/';
  stonePage='https://stone.mwfygywc.cc/drama/video/4165/';
  assert.equal(context.stoneEpisodeURL(stonePage),firstEpisode);
  assert.equal(context.stoneEpisodeURL(stonePage+'details/'),null);
  const firstSender={url:stonePage,origin:new URL(stonePage).origin,tab:{id:42},frameId:0};
  const firstRequest={action:'start',url:firstEpisode,stream};
  assert((await send({...firstRequest,url:firstEpisode.replace('ep-1','ep-2')},firstSender)).error);
  assert((await send(firstRequest,firstSender)).ok);
  assert.equal(nativeRequest.url,firstEpisode);
  assert.equal(nativeRequest.format,'mp4');
  receive({type:'done',message:'saved'});
  console.log('PASS: the Stone series URL downloads episode one');
  stonePage=firstEpisode.replace('ep-1','ep-2');
  const changedRequest={...firstRequest,url:stonePage};
  assert((await send(firstRequest,firstSender)).error);
  assert((await send(changedRequest,{...firstSender,origin:'https://stone.wgssxzmb.cc'})).error);
  assert((await send(changedRequest,{...firstSender,documentLifecycle:'cached'})).error);
  assert((await send(changedRequest,firstSender)).ok, 'Current tab episode must work after changing the URL without reloading');
  assert.equal(nativeRequest.url,stonePage);
  receive({type:'done',message:'saved'});
  const homeSender={...firstSender,url:new URL(firstEpisode).origin+'/'};
  assert((await send(changedRequest,homeSender)).ok, 'A script loaded at the site homepage must recognize the current episode');
  assert((await send({action:'cancel'},homeSender)).ok);
  assert.equal(nativeRequest.action,'cancel');
  receive({type:'done',message:'saved'});
  console.log('PASS: Stone uses the current tab episode after in-page navigation without reloading');
  for (const page of stonePages) {
    stonePage=page;
    const sender={url:page,origin:new URL(page).origin,tab:{id:42},frameId:0};
    const request={action:'start',url:page,stream,format:'mp3'};
    assert((await send({...request,stream:'https://example.com/abcd.m3u8'},sender)).error);
    assert((await send({...request,url:page.replace('ep-7','ep-8')},sender)).error);
    assert((await send({...request,url:stonePages.find(other=>other!==page)},sender)).error);
    assert((await send(request,{...sender,frameId:1})).error);
    assert((await send(request,sender)).ok);
    assert.equal(nativeRequest.stream,stream);
    assert.equal(nativeRequest.format,'mp4');
    receive({type:'done',message:'saved'});
    for (const mirror of ['op.rfcbyf.cn','op.micgqv.cn','op.mlqqin.cn']) {
      const mirrorStream=stream.replace('op.orwebn.cn',mirror);
      const result=await send({...request,stream:mirrorStream},sender);
      if (sender.origin === 'https://yeguodj.com') {
        assert(result.ok);
        assert.equal(nativeRequest.stream,mirrorStream);
        receive({type:'done',message:'saved'});
      } else {
        assert(result.error);
      }
    }
  }
  console.log('PASS: Stone download requires the active episode, main frame, and supported stream');
})().catch(error=>{console.error(error);process.exit(1)});
