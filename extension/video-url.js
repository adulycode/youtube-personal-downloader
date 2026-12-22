globalThis.youtubeVideoURL = function(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return null;
    if (['youtube.com','www.youtube.com','m.youtube.com','music.youtube.com'].includes(u.hostname)) {
      const id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/)?.[1];
      return /^[\w-]{11}$/.test(id || '') ? `https://www.youtube.com/watch?v=${id}` : null;
    }
    if (['facebook.com','www.facebook.com','m.facebook.com','web.facebook.com'].includes(u.hostname)) {
      const reel = u.pathname.match(/^\/reels?\/(\d{5,30})\/?$/)?.[1];
      if (reel) return `https://www.facebook.com/reel/${reel}`;
      if (/^\/watch\/?$/.test(u.pathname)) {
        const v = u.searchParams.get('v');
        return /^\d{5,30}$/.test(v || '') ? `https://www.facebook.com/watch/?v=${v}` : null;
      }
      const vid = u.pathname.match(/(?:^|\/)videos\/(?:[^/]+\/)?(\d{5,30})\/?$/)?.[1];
      if (vid) return `https://www.facebook.com/watch/?v=${vid}`;
      const share = u.pathname.match(/^\/share\/([rv])\/([A-Za-z0-9_-]{6,64})\/?$/);
      if (share) return `https://www.facebook.com/share/${share[1]}/${share[2]}/`;
    }
    if (u.hostname === 'fb.watch') {
      const token = u.pathname.match(/^\/([A-Za-z0-9_-]{4,64})\/?$/)?.[1];
      if (token) return `https://fb.watch/${token}/`;
    }
    return null;
  } catch {return null;}
};

globalThis.isStoneOrigin = origin =>
  origin === 'https://stone.wgssxzmb.cc' || origin === 'https://stone.mwfygywc.cc' ||
  origin === 'https://yeguodj.com';

globalThis.stoneEpisodeURL = function(value) {
  try {
    const url = new URL(value);
    const episode = url.pathname.match(/^\/drama\/video\/(\d{1,12})(?:\/ep-(\d{1,6}))?\/?$/);
    if (!isStoneOrigin(url.origin) || url.username || url.password || !episode) return null;
    // Stone uses the series URL while playing episode one.
    return url.origin + `/drama/video/${episode[1]}/ep-${episode[2] || '1'}/`;
  } catch {return null;}
};

globalThis.isStoneStreamURL = function(value, pageOrigin) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const knownOrigin = url.origin === 'https://op.orwebn.cn' || (pageOrigin === 'https://yeguodj.com' &&
      ['https://op.rfcbyf.cn', 'https://op.micgqv.cn', 'https://op.mlqqin.cn'].includes(url.origin));
    return knownOrigin && !url.username && !url.password &&
      !url.hash && /^\/(?:videos\d+\/[a-f0-9]+|m3m)\/[a-f0-9]+\.m3u8$/i.test(url.pathname);
  } catch {return false;}
};
