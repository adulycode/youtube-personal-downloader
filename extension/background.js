importScripts('video-url.js');
// Draw the toolbar icon in code so existing installations can receive it
// without adding files that older updater allowlists would reject.
async function setDownloaderIcon() {
  const imageData = {};
  for (const size of [16,32,48,128]) {
    const canvas = new OffscreenCanvas(size,size);
    const ctx = canvas.getContext('2d',{willReadFrequently:true});
    ctx.scale(size/128,size/128);
    ctx.fillStyle = '#ff0033';
    ctx.beginPath();ctx.roundRect(4,16,120,86,24);ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();ctx.moveTo(48,35);ctx.lineTo(48,81);ctx.lineTo(84,58);ctx.closePath();ctx.fill();
    ctx.fillStyle = '#111827';
    ctx.beginPath();ctx.arc(99,98,29,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#ffffff';ctx.lineWidth=8;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(99,80);ctx.lineTo(99,106);ctx.moveTo(88,96);ctx.lineTo(99,107);ctx.lineTo(110,96);ctx.moveTo(86,117);ctx.lineTo(112,117);ctx.stroke();
    imageData[size]=ctx.getImageData(0,0,size,size);
  }
  await chrome.action.setIcon({imageData});
  await chrome.action.setTitle({title:'Soul Downloader · MP4 / MP3'});
}
let port = null;
let running = false;
let checkingUpdate = false;
async function checkForUpdate() {
  if (running || checkingUpdate) return {error:'มีงานกำลังทำงานอยู่ กรุณาลองอีกครั้ง'};
  checkingUpdate = true;
  await chrome.storage.local.set({updateStatus:'กำลังตรวจอัปเดตจาก GitHub…'});
  return new Promise(resolve => {
    let done = false;
    let connection;
    const finish = async result => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      connection?.disconnect();
      checkingUpdate = false;
      await chrome.storage.local.set({updateStatus:result.message,lastUpdateCheckAt:new Date().toISOString()});
      resolve(result);
      if (result.updated) chrome.runtime.reload();
    };
    const timer = setTimeout(()=>finish({message:'ตรวจอัปเดตหมดเวลา กรุณาลองอีกครั้ง',error:true}),420000);
    try {
      connection = chrome.runtime.connectNative('com.personal.youtube_downloader');
      connection.onMessage.addListener(data => {if(data.type === 'update_result') finish(data);});
      connection.onDisconnect.addListener(() => {
        const error = chrome.runtime.lastError?.message;
        if (!done) finish({message:error ? 'เชื่อมโปรแกรมช่วยไม่ได้ กรุณาอัปเดตชุดไฟล์ครั้งแรกก่อน' : 'โปรแกรมช่วยปิดการเชื่อมต่อ',error:true});
      });
      connection.postMessage({action:'check_update'});
    } catch {finish({message:'เชื่อมโปรแกรมช่วยไม่ได้',error:true});}
  });
}
function scheduleUpdates() {chrome.alarms.create('private-github-update',{delayInMinutes:2,periodInMinutes:360});}
chrome.runtime.onInstalled.addListener(scheduleUpdates);
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.set({installedAt:new Date().toISOString()}));
chrome.runtime.onStartup.addListener(scheduleUpdates);
chrome.alarms.onAlarm.addListener(alarm => {if(alarm.name === 'private-github-update') checkForUpdate().catch(()=>{});});
let writes = Promise.resolve();
let latestJob = null;
function state(value) {
  const snapshot = {...value,updatedAt:Date.now()};
  latestJob = snapshot;
  writes = writes.catch(()=>{}).then(()=>chrome.storage.local.set({job:snapshot}));
  return writes;
}
chrome.runtime.onStartup.addListener(() => state({busy:false,message:'พร้อมใช้งาน'}));
chrome.runtime.onInstalled.addListener(() => state({busy:false,message:'พร้อมใช้งาน'}));
async function handleMessage(msg, sender) {
  let response;
  const reply = value => {response = value;};
  if(sender.id !== chrome.runtime.id) return;
  if(msg.action === 'get_job') return {job:latestJob || (await chrome.storage.local.get('job')).job || {busy:false,message:'พร้อมใช้งาน'}};
  if(msg.action === 'pick_folder') {
    const stored = await chrome.storage.local.get('downloadDir');
    return new Promise(resolve => {
      let done = false, conn;
      const finish = async res => {
        if (done) return;
        done = true;
        conn?.disconnect();
        if (res.folder) await chrome.storage.local.set({downloadDir:res.folder});
        resolve(res);
      };
      try {
        conn = chrome.runtime.connectNative('com.personal.youtube_downloader');
        conn.onMessage.addListener(d => {if (d.type === 'folder_result') finish({ok:true,folder:d.folder || ''});});
        conn.onDisconnect.addListener(() => finish({error:chrome.runtime.lastError?.message || 'ปิดหน้าต่างเลือกโฟลเดอร์'}));
        conn.postMessage({action:'pick_folder',folder:msg.folder ?? stored.downloadDir ?? ''});
      } catch (e) {finish({error:e.message});}
    });
  }
  if(msg.action === 'check_update') {
    if (sender.tab || !sender.url?.startsWith(chrome.runtime.getURL(''))) return {error:'เปิดจากหน้าส่วนขยายเท่านั้น'};
    return checkForUpdate();
  }
  if (['start','cancel'].includes(msg.action)) {
    if (sender.tab && sender.frameId === 0 && isStoneOrigin(sender.origin)) {
      // The document that sent the message can outlive an episode URL change.
      if (sender.documentLifecycle && sender.documentLifecycle !== 'active') {
        return {error:'เปิดแท็บวิดีโอตอนปัจจุบันแล้วลองอีกครั้ง'};
      }
      const tab = await chrome.tabs.get(sender.tab.id);
      const episode = stoneEpisodeURL(tab.url);
      if (!episode || new URL(episode).origin !== sender.origin) {
        return {error:'เปิดหน้าวิดีโอที่รองรับก่อนใช้งาน'};
      }
      if (msg.action === 'start') {
        if (stoneEpisodeURL(msg.url) !== episode) {
          return {error:'หน้าวิดีโอเปลี่ยนแล้ว กรุณาลองอีกครั้ง'};
        }
        if (!isStoneStreamURL(msg.stream, new URL(episode).origin)) {
          return {error:'ไม่พบสตรีมของตอนที่เปิดอยู่ กรุณาเปิดเล่นแล้วลองอีกครั้ง'};
        }
        msg = {action:'start',url:episode,stream:msg.stream,format:'mp4'};
      }
    } else {
      const rawUrl = sender.tab ? (sender.url || sender.tab.url) : (await chrome.tabs.query({active:true,currentWindow:true}))[0]?.url;
      const current = youtubeVideoURL(rawUrl);
      if (!current) return {error:'เปิดหน้าวิดีโอที่รองรับก่อนใช้งาน'};
      if (msg.action === 'start') {
        if (youtubeVideoURL(msg.url) !== current) return {error:'หน้าวิดีโอเปลี่ยนแล้ว กรุณาลองอีกครั้ง'};
        const {stream, ...request} = msg;
        msg = {...request,url:current};
      }
    }
  }
  if(msg.action === 'cancel') {port?.postMessage({action:'cancel'}); return {ok:true};}
  if(msg.action !== 'start') return;
  if(running || checkingUpdate) return {error:'มีงานดาวน์โหลดหรือตรวจอัปเดตอยู่ กรุณารอสักครู่'};
  running = true;
  try {
    const prefs = await chrome.storage.local.get(['downloadDir','askFolder']);
    const folder = (msg.folder ?? prefs.downloadDir ?? '').trim();
    const askFolder = Boolean(msg.askFolder ?? prefs.askFolder);
    if (msg.folder !== undefined) chrome.storage.local.set({downloadDir:folder});
    if (msg.askFolder !== undefined) chrome.storage.local.set({askFolder});
    msg = {...msg,folder,askFolder};
    state({busy:true,stage:'connecting',message:'กำลังเชื่อมต่อโปรแกรมช่วย…'});
    const connection = chrome.runtime.connectNative('com.personal.youtube_downloader');
    port = connection;
    connection.onMessage.addListener(data => {
      if(data.type === 'folder_selected' && data.folder) chrome.storage.local.set({downloadDir:data.folder});
      if(data.type === 'progress') state({busy:true,message:data.message,percent:data.percent,stage:data.stage || 'downloading'});
      if(['done','error','cancelled'].includes(data.type)) {
        running = false;
        state({busy:false,stage:data.type,message:data.message,percent:data.type === 'done' ? 100 : 0});
        port = null;
        connection.disconnect();
      }
    });
    connection.onDisconnect.addListener(() => {
      const error = chrome.runtime.lastError?.message;
      if(port !== connection) return;
      port = null; running = false;
      state({busy:false,stage:'error',message:error ? 'เชื่อมต่อไม่ได้: '+error+' — ตรวจสอบการติดตั้งโปรแกรมช่วยและ Extension ID' : 'โปรแกรมช่วยปิดการเชื่อมต่อ'});
    });
    connection.postMessage(msg);
    reply({ok:true,job:latestJob});
  } catch(e) {running=false; state({busy:false,stage:'error',message:e.message}); reply({error:e.message});}
  return response;
}
chrome.runtime.onMessage.addListener((msg,sender,reply) => {
  handleMessage(msg,sender).then(reply).catch(e=>reply({error:e.message}));
  return true;
});
setTimeout(()=>setDownloaderIcon().catch(()=>{}),0);
