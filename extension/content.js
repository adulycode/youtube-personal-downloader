(() => {
  if (!isStoneOrigin(location.origin)) return;
  const adStyle = document.createElement('style');
  const pauseAdClose = 'div.absolute.inset-0[class~="z-[35]"] > a > button[aria-label="关闭暂停广告"]';
  const closedPauseAds = new WeakSet();
  // Hide only the player's ad overlays. Pre-roll still uses the site's own timer.
  adStyle.textContent = `
    .drama-play div.absolute.inset-0.z-50[class~="desktop:top-[6.2rem]"]:has(> div.absolute.rounded-full[class~="top-[11.2rem]"]),
    .drama-play div.absolute.inset-0[class~="z-[35]"]:has(> a > button[aria-label="关闭暂停广告"]) {
      visibility: hidden !important;
      pointer-events: none !important;
    }
  `;
  const mount = document.createElement('span');
  const ui = mount.attachShadow({mode:'open'});
  ui.innerHTML = `<style>
    :host{position:absolute;top:calc(100% + 16px);left:50%;transform:translateX(-50%);display:block;color:#fff}
    :host([data-fallback]){top:auto;bottom:84px;left:auto;right:16px;transform:none;z-index:25}
    :host([data-fallback]) button{background:#172943}
    button{display:grid;justify-items:center;gap:3px;min-width:44px;min-height:44px;padding:2px 4px;border:0;border-radius:6px;background:transparent;color:inherit;font:600 12px/1.2 system-ui;text-shadow:0 1px 3px #000;cursor:pointer}
    button:hover{background:#ffffff24}
    button:focus-visible{outline:2px solid #fff;outline-offset:2px}
    button[aria-disabled=true]{cursor:wait}
    #status:not(:empty){position:absolute;right:calc(100% + 8px);top:0;min-width:150px;width:max-content;max-width:min(280px,65vw);padding:8px 10px;border-radius:6px;background:#172943;color:#fff;font:12px/1.5 system-ui;overflow-wrap:anywhere;pointer-events:none}
  </style>
  <button type="button" aria-describedby="status">
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>
    <span>MP4</span>
  </button>
  <span id="status" role="status"></span>`;
  const button = ui.querySelector('button');
  const status = ui.querySelector('#status');
  button.setAttribute('aria-label','ดาวน์โหลดตอนนี้เป็น MP4');

  let busy = false;
  let tracking = false;
  let episode = '';
  let oldStream = '';
  let episodeStream = '';
  let attachPending = false;
  const isPlaybackRequest = entry =>
    entry.initiatorType === 'xmlhttprequest' && isStoneStreamURL(entry.name, location.origin);
  let streamEntry = performance.getEntriesByType('resource').findLast(isPlaybackRequest);
  let streamEpisode = stoneEpisodeURL(location.href);
  function attach() {
    if (!adStyle.isConnected) document.documentElement?.append(adStyle);
    const current = stoneEpisodeURL(location.href);
    if (current !== episode) {
      if (episode) oldStream = episodeStream;
      episode = current;
      episodeStream = '';
      status.textContent = '';
    }
    if (!current) {
      mount.remove();
      return;
    }
    const player = document.querySelector('.drama-play');
    if (!player) {
      mount.remove();
      return;
    }
    const closeAd = player.querySelector(pauseAdClose);
    if (closeAd && !closedPauseAds.has(closeAd)) {
      closedPauseAds.add(closeAd);
      closeAd.click();
    }
    const share = Array.from(player.querySelectorAll('button[aria-label="分享"]'))
      .find(control => control.getClientRects().length);
    mount.toggleAttribute('data-fallback', !share);
    if (share) {
      if (share.nextElementSibling !== mount) share.after(mount);
    } else if (mount.parentElement !== player) {
      player.append(mount);
    }
    if (streamEpisode === current && streamEntry?.name !== oldStream) {
      episodeStream = streamEntry?.name || '';
    }
  }
  function scheduleAttach() {
    if (attachPending) return;
    attachPending = true;
    requestAnimationFrame(() => {
      attachPending = false;
      attach();
    });
  }
  function render(job) {
    busy = Boolean(job.busy);
    button.setAttribute('aria-disabled',String(busy));
    if (tracking) {
      status.textContent = job.message || '';
      if (!busy) tracking = false;
    }
  }
  chrome.storage.local.get('job').then(({job})=>render(job || {})).catch(()=>{});
  chrome.storage.onChanged.addListener(changes => {
    if (changes.job) render(changes.job.newValue || {});
  });
  async function startDownload() {
    if (busy) return {error:'มีงานดาวน์โหลดอยู่ กรุณารอสักครู่'};
    attach();
    const video = (mount.closest('.drama-play') || document.querySelector('.drama-play'))?.querySelector('.dplayer video');
    const stream = episodeStream;
    if (!episode || !video?.played.length) {
      const error = 'กดเล่นตอนนี้ก่อน แล้วลองดาวน์โหลดอีกครั้ง';
      status.textContent = error;
      return {error};
    }
    if (!stream) {
      const error = 'พบว่าตอนนี้เล่นแล้ว แต่ยังจับลิงก์วิดีโอไม่ได้ ลองรีเฟรชหน้าเว็บแล้วเปิดเล่นอีกครั้ง';
      status.textContent = error;
      return {error};
    }
    tracking = true;
    render({busy:true,message:'กำลังเริ่มดาวน์โหลด…'});
    try {
      const result = await chrome.runtime.sendMessage({action:'start',url:episode,stream});
      if (result?.ok) {
        if (tracking && result.job?.busy) render(result.job);
        return result;
      }
      const error = result?.error || 'เริ่มดาวน์โหลดไม่ได้';
      render({busy:false,message:error});
      return {error};
    } catch {
      const error = 'กรุณารีเฟรชหน้าเว็บ แล้วลองอีกครั้ง';
      render({busy:false,message:error});
      return {error};
    }
  }
  button.addEventListener('click', startDownload);
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message.action === 'stone_download') {
      startDownload().then(reply, () => reply({error:'กรุณารีเฟรชหน้าเว็บ แล้วลองอีกครั้ง'}));
      return true;
    }
    if (message.action === 'stone_cancel') {
      Promise.resolve().then(() => chrome.runtime.sendMessage({action:'cancel'}))
        .then(reply, () => reply({error:'ยกเลิกไม่ได้'}));
      return true;
    }
  });
  new PerformanceObserver(list => {
    const entry = list.getEntries().findLast(isPlaybackRequest);
    if (entry && (!streamEntry || entry.startTime >= streamEntry.startTime)) {
      streamEntry = entry;
      streamEpisode = stoneEpisodeURL(location.href);
      scheduleAttach();
    }
  }).observe({type:'resource',buffered:true});
  new MutationObserver(scheduleAttach).observe(document,{childList:true,subtree:true});
  window.navigation?.addEventListener('currententrychange',scheduleAttach);
  window.addEventListener('popstate',scheduleAttach);
  window.addEventListener('resize',scheduleAttach);
  attach();
})();

(() => {
  if (isStoneOrigin(location.origin)) return;
  let host, ui, job = {}, scheduled = false, lastURL = '', starting = false, polling = false, revision = 0;
  const get = id => ui.querySelector('#' + id);
  function extensionActive() {
    if (chrome.runtime?.id) return true;
    host?.remove();
    return false;
  }
  function receiveJob(next) {
    if (!next || starting) return;
    if (next.updatedAt && job.updatedAt && next.updatedAt < job.updatedAt) return;
    revision++;
    job=next;
    render();
  }
  async function refreshJob() {
    if (!extensionActive() || polling || starting || !ui || (!job.busy && get('menu').hidden)) return;
    polling=true;
    try {const r=await chrome.runtime.sendMessage({action:'get_job'});receiveJob(r?.job);} catch {} finally {polling=false;}
  }
  function isOpen() {
    return !!ui && !get('menu').hidden && (!get('menu').showPopover || get('menu').matches(':popover-open'));
  }
  function close() {
    if (!ui) return;
    try { if (get('menu').matches(':popover-open')) get('menu').hidePopover(); } catch {}
    get('menu').hidden = true;
    get('toggle').setAttribute('aria-expanded', 'false');
  }
  function position() {
    if (!ui || get('menu').hidden) return;
    const rect = get('toggle').getBoundingClientRect();
    const menu = get('menu');
    const width = Math.min(320, innerWidth - 24);
    menu.style.width = width + 'px';
    menu.style.left = Math.max(12, Math.min(rect.right - width, innerWidth - width - 12)) + 'px';
    const height = menu.getBoundingClientRect().height;
    menu.style.top = Math.max(12, Math.min(rect.bottom + 8, innerHeight - height - 12)) + 'px';
  }
  function render() {
    if (!ui) return;
    get('start').disabled = !!job.busy;
    get('start').textContent = job.busy ? 'กำลังทำงาน…' : 'ดาวน์โหลดลงเครื่อง';
    get('cancel').hidden = !job.busy;
    get('cancel').disabled = starting || job.stage === 'cancelling';
    get('format').disabled = !!job.busy;
    get('quality').disabled = !!job.busy || get('format').value === 'mp3';
    get('folder').disabled = !!job.busy;
    get('pickFolder').disabled = !!job.busy;
    get('askFolder').disabled = !!job.busy;
    get('status').textContent = job.message || 'เลือกไฟล์ที่ต้องการดาวน์โหลด';
    get('status').dataset.stage=job.stage || '';
    const percent = Number.isFinite(job.percent) ? Math.max(0,Math.min(100,job.percent)) : null;
    get('progressArea').hidden = !job.busy && job.stage !== 'done';
    if (percent === null) get('downloadProgress').removeAttribute('value');
    else get('downloadProgress').value=percent;
    get('percent').textContent = percent === null ? (job.stage === 'processing' ? 'กำลังรวม/แปลงไฟล์' : 'กำลังเตรียม…') : percent.toFixed(1)+'%';
    get('toggle').classList.toggle('busy', !!job.busy);
    get('toggle').classList.toggle('spin', !!job.busy && percent === null);
    get('ring').toggleAttribute('hidden', !job.busy);
    get('arc').style.strokeDashoffset = percent === null ? 72 : 100 - percent;
    get('toggle').title = job.busy ? job.message : 'ดาวน์โหลด MP4 / MP3';
    get('caption').textContent = job.busy ? (percent === null ? 'กำลังทำงาน' : Math.round(percent)+'%') : 'Download';
    position();
  }
  function create() {
    document.querySelectorAll('#personal-youtube-downloader').forEach(e=>e.remove());
    host = document.createElement('div');
    host.id = 'personal-youtube-downloader';
    ui = host.attachShadow({mode:'open'});
    ui.innerHTML = `<style>
      :host{display:inline-flex;flex:0 0 auto;align-items:center;margin:0 4px;vertical-align:middle;font:14px system-ui;color:#f1f5f9}
      :host([data-shorts]){flex-direction:column;margin:0 0 8px;width:48px;min-height:64px;pointer-events:auto}
      :host([data-shorts]) #toggle,:host([data-float]) #toggle{width:48px;height:48px}
      :host([data-float]){position:fixed;right:20px;bottom:84px;z-index:2147483646;flex-direction:column;margin:0;width:48px;min-height:64px;pointer-events:auto}
      :host([data-float]) #toggle{background:#18191acc;box-shadow:0 4px 16px #0006}
      #caption{display:none;font-size:11px;line-height:16px;margin-top:4px;color:#f1f5f9}
      :host([data-shorts]) #caption,:host([data-float]) #caption{display:block;text-shadow:0 1px 3px #000c}
      *{box-sizing:border-box}[hidden]{display:none!important}
      button,select{font:inherit;color:inherit}button{cursor:pointer}
      #toggle{position:relative;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:#ffffff1a;color:#75a7ff}
      #toggle:hover,#toggle[aria-expanded=true]{background:#ffffff30}#toggle:focus-visible,button:focus-visible,select:focus-visible{outline:2px solid #7eb0ff;outline-offset:3px}
      #toggle>svg:first-child{width:30px;height:30px}
      #ring{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg);pointer-events:none}
      #toggle.spin #ring{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(270deg)}}
      #arc{transition:stroke-dashoffset .2s ease}
      #menu{position:fixed;inset:auto;margin:0;z-index:2147483647;width:320px;max-height:calc(100vh - 24px);overflow:auto;padding:18px;background:#202124;color:#f1f5f9;border:1px solid #494b50;border-radius:16px;box-shadow:0 12px 40px #0008;text-align:left}
      header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}strong{font-size:17px}
      #close{border:0;background:transparent;font-size:24px;line-height:1;padding:2px 5px;color:#cbd5e1}
      label{display:block;margin:12px 0 6px;color:#cbd5e1;font-size:12px}select,input[type=text]{width:100%;background:#303238;border:1px solid #60636c;border-radius:8px;padding:10px;font:inherit;color:inherit}
      .folder-row{display:flex;gap:6px;align-items:center}.folder-row input{flex:1;min-width:0;padding:8px 10px;font-size:12px}#pickFolder{flex:0 0 auto;padding:8px 12px;border:1px solid #60636c;border-radius:8px;background:#303238;font-size:12px;white-space:nowrap}
      #askRow{display:flex;align-items:center;gap:8px;margin:10px 0 2px;font-size:12px;color:#e2e8f0;cursor:pointer}#askRow input{width:15px;height:15px;margin:0;accent-color:#3970ff}
      #start,#cancel{width:100%;padding:11px;border:0;border-radius:9px;margin-top:14px;background:#3970ff;font-weight:600}#cancel{background:#41444b;margin-top:8px}
      button:disabled{opacity:.5;cursor:default}#status{margin:12px 0 8px;font-size:12px;line-height:1.6;overflow-wrap:anywhere}small{font-size:11px;color:#aab2c0;line-height:1.6}
      #progressArea{margin-top:14px}#downloadProgress{display:block;width:100%;height:10px;accent-color:#4f83ff}#percent{display:block;text-align:right;margin-top:5px;font-size:13px;font-weight:600}
      #status[data-stage=error]{color:#fda4af}#status[data-stage=done]{color:#86efac}
    </style>
    <button id="toggle" title="ดาวน์โหลด MP4 / MP3" aria-label="ดาวน์โหลดวิดีโอหรือเสียง" aria-expanded="false">
      <svg viewBox="0 0 128 128" aria-hidden="true"><rect x="4" y="16" width="120" height="86" rx="24" fill="#ff0033"/><path d="M48 35V81L84 58Z" fill="white"/><circle cx="99" cy="98" r="29" fill="#111827"/><path d="M99 80V106M88 96L99 107L110 96M86 117H112" fill="none" stroke="white" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <svg id="ring" viewBox="0 0 40 40" aria-hidden="true" hidden><circle cx="20" cy="20" r="18.75" fill="none" stroke="#73a6ff38" stroke-width="2.5"/><circle id="arc" cx="20" cy="20" r="18.75" fill="none" stroke="#73a6ff" stroke-width="2.5" stroke-linecap="round" pathLength="100" stroke-dasharray="100" stroke-dashoffset="72"/></svg>
    </button>
    <span id="caption">Download</span>
    <section id="menu" role="dialog" aria-label="ดาวน์โหลดจาก YouTube" hidden>
      <header><strong>ดาวน์โหลด</strong><button id="close" aria-label="ปิด">×</button></header>
      <label for="format">รูปแบบไฟล์</label><select id="format"><option value="mp4">วิดีโอ MP4</option><option value="mp3">เสียง MP3 · 192 kbps</option></select>
      <label for="quality">ความละเอียดสูงสุด</label><select id="quality"><option value="720">720p</option><option value="1080" selected>1080p</option><option value="2160">4K</option></select>
      <label for="folder">โฟลเดอร์ที่บันทึก</label>
      <div class="folder-row"><input id="folder" type="text" placeholder="ค่าเริ่มต้น: Downloads\YouTube Personal"><button id="pickFolder" type="button">เลือก…</button></div>
      <label id="askRow"><input id="askFolder" type="checkbox"><span>ถามที่เก็บทุกครั้งก่อนดาวน์โหลด</span></label>
      <button id="start">ดาวน์โหลดลงเครื่อง</button><button id="cancel" hidden>ยกเลิกดาวน์โหลด</button>
      <div id="progressArea" hidden><progress id="downloadProgress" max="100" aria-label="ความคืบหน้าดาวน์โหลด"></progress><span id="percent"></span></div>
      <div id="status" role="status" aria-live="polite"></div><small id="folderHint">บันทึกใน Downloads / YouTube Personal<br>ใช้กับเนื้อหาที่คุณมีสิทธิ์ดาวน์โหลด</small>
    </section>`;
    get('toggle').onclick = () => {
      if (!chrome.runtime?.id) {location.reload();return;}
      if (isOpen()) {close();return;}
      get('menu').hidden = false;
      try {
        if (get('menu').showPopover) {
          get('menu').setAttribute('popover','manual');
          if (!get('menu').matches(':popover-open')) get('menu').showPopover();
        }
      } catch {}
      get('toggle').setAttribute('aria-expanded','true');
      position();get('format').focus();refreshJob();
    };
    get('close').onclick = () => {close();get('toggle').focus();};
    get('format').onchange = () => {get('quality').disabled = get('format').value === 'mp3';};
    const updateHint = () => {
      const custom = get('folder').value.trim();
      get('folderHint').innerHTML = 'บันทึกใน ' + (custom ? custom.replace(/[<>&]/g,'') : 'Downloads / YouTube Personal') + '<br>ใช้กับเนื้อหาที่คุณมีสิทธิ์ดาวน์โหลด';
    };
    get('folder').onchange = async () => {
      if (!extensionActive()) return;
      const val = get('folder').value.trim();
      updateHint();
      try {await chrome.storage.local.set({downloadDir:val});} catch {}
    };
    get('askFolder').onchange = async () => {
      if (!extensionActive()) return;
      try {await chrome.storage.local.set({askFolder:get('askFolder').checked});} catch {}
    };
    get('pickFolder').onclick = async () => {
      get('pickFolder').disabled = true;
      try {
        const r = await chrome.runtime.sendMessage({action:'pick_folder',folder:get('folder').value.trim()});
        if (r?.folder) {get('folder').value = r.folder;updateHint();}
      } catch {} finally {get('pickFolder').disabled = !!job.busy;}
    };
    Promise.resolve().then(() => chrome.storage.local.get(['downloadDir','askFolder'])).then(s => {
      if (typeof s.downloadDir === 'string') get('folder').value = s.downloadDir;
      if (typeof s.askFolder === 'boolean') get('askFolder').checked = s.askFolder;
      updateHint();
    }).catch(()=>{});
    get('start').onclick = async () => {
      const url = youtubeVideoURL(location.href);
      if (!url) {close();return;}
      const folder = get('folder').value.trim();
      const askFolder = get('askFolder').checked;
      starting=true;
      revision++;
      job={busy:true,stage:'connecting',message:askFolder ? 'กำลังเปิดหน้าต่างเลือกโฟลเดอร์…' : 'กำลังส่งคำสั่งและเชื่อมต่อโปรแกรมช่วย…'};
      render();position();
      try {
        const response = await Promise.race([
          chrome.runtime.sendMessage({action:'start',url,format:get('format').value,quality:Number(get('quality').value),folder,askFolder}),
          new Promise((_,reject)=>setTimeout(()=>reject(new Error('timeout')),8000))
        ]);
        starting=false;
        if (!response?.ok) receiveJob({busy:false,stage:'error',message:response?.error || 'เชื่อมส่วนขยายไม่ได้ กรุณารีเฟรชหน้า YouTube แล้วลองอีกครั้ง'});
        else {if(response.job) receiveJob(response.job);await refreshJob();}
      } catch {starting=false;receiveJob({busy:false,stage:'error',message:'เชื่อมส่วนขยายไม่ได้ กรุณารีเฟรชหน้า YouTube (F5) แล้วลองอีกครั้ง'});}
    };
    get('cancel').onclick = async () => {
      job={...job,stage:'cancelling',message:'กำลังยกเลิกดาวน์โหลด…'};render();
      try {const r=await chrome.runtime.sendMessage({action:'cancel'});if(r?.error) get('status').textContent=r.error;} catch {get('status').textContent='กรุณารีเฟรชหน้า YouTube';}
    };
    render();
  }
  function visible(element) {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 64 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  }
  function shortsAnchor() {
    // Modern Shorts extracts its action bar outside ytd-reel-video-renderer.
    // Older layouts keep #actions in the reel and may omit is-active entirely.
    const bars = Array.from(document.querySelectorAll('ytd-shorts reel-action-bar-view-model, ytd-reel-video-renderer #actions'))
      .filter(visible).sort((a,b) => {
        const center = e => {const r=e.getBoundingClientRect();return Math.abs((r.top+r.bottom)/2-innerHeight/2);};
        return center(a)-center(b);
      });
    for (const bar of bars) {
      const buttons = Array.from(bar.querySelectorAll('button')).filter(visible);
      const share = buttons.find(b => /^(share|แชร์|แบ่งปัน)$/i.test(b.getAttribute('aria-label') || b.getAttribute('title') || ''));
      const entry = share?.closest('button-view-model, ytd-button-renderer, yt-button-shape');
      if (entry && entry.parentElement === bar) return {target:bar,after:entry};
      return {target:bar};
    }
    return null;
  }
  function mount() {
    scheduled = false;
    if (!extensionActive()) return;
    const url = youtubeVideoURL(location.href);
    if (url !== lastURL) {close();lastURL=url;}
    if (!url) {host?.remove();return;}
    const isFacebook = /(^|\.)facebook\.com$|^fb\.watch$/.test(location.hostname);
    if (isFacebook) {
      if (!document.body) return;
      if (!host) create();
      host.toggleAttribute('data-shorts',false);
      host.toggleAttribute('data-float',true);
      host.dataset.videoUrl=url;
      if (host.parentElement !== document.body) document.body.append(host);
      return;
    }
    const shorts = location.pathname.startsWith('/shorts/');
    const anchor = shorts ? shortsAnchor() : null;
    const target = shorts ? anchor?.target
      : document.querySelector('ytd-watch-metadata #actions #top-level-buttons-computed')
        || document.querySelector('ytd-watch-metadata #actions #menu')
        || document.querySelector('ytd-watch-metadata #actions')
        || document.querySelector('ytd-watch-metadata #title');
    if (!target) {host?.remove();return;}
    if (!host) create();
    host.toggleAttribute('data-float',false);
    host.toggleAttribute('data-shorts',shorts);
    host.dataset.videoUrl=url;
    if (anchor?.after) {
      if (anchor.after.nextElementSibling !== host) anchor.after.after(host);
    } else if (host.parentElement !== target) target.append(host);
  }
  function schedule() {if (!scheduled && extensionActive()) {scheduled=true;setTimeout(mount,150);}}
  const initialRevision=revision;
  Promise.resolve().then(() => chrome.storage.local.get('job')).then(({job:s})=>{
    if(revision===initialRevision) receiveJob(s||{});
  }).catch(()=>{});
  chrome.storage.onChanged.addListener(c=>{
    if(c.job) receiveJob(c.job.newValue||{});
    if(ui && c.downloadDir) {get('folder').value = c.downloadDir.newValue || '';get('folder').dispatchEvent(new Event('input'));}
    if(ui && c.askFolder) get('askFolder').checked = !!c.askFolder.newValue;
  });
  setInterval(refreshJob,1000);
  document.addEventListener('pointerdown',event=>{if(host&&!event.composedPath().includes(host))close();},true);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&ui&&!get('menu').hidden){close();get('toggle').focus();}});
  window.addEventListener('resize',()=>{position();schedule();});
  window.addEventListener('scroll',()=>{close();schedule();},true);
  new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['is-active','hidden','aria-hidden','video-id']});
  document.addEventListener('yt-navigate-finish',schedule);
  window.addEventListener('popstate',schedule);
  mount();
})();
