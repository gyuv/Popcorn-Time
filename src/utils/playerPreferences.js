/**
 * Shared playback preference helpers for Web, iOS PWA, Electron, and Android:
 * - Preferred audio language selection (Tamil / English / Original non-Hindi)
 * - Highest non-Auto video quality selection across VidRift and HTML5 embeds
 */

export function pickPreferredAudioIndex(list, preferredLang = "tamil") {
  if (!Array.isArray(list) || list.length === 0) return -1;
  const priLow = String(preferredLang).toLowerCase() === "english" ? "english" : "tamil";
  const secLow = priLow === "english" ? "tamil" : "english";
  const rxPri =
    priLow === "tamil"
      ? /(\btamil\b|\bta\b|\btam\b)/i
      : /(\benglish\b|\ben\b|\beng\b)/i;
  const rxSec =
    secLow === "tamil"
      ? /(\btamil\b|\bta\b|\btam\b)/i
      : /(\benglish\b|\ben\b|\beng\b)/i;
  const rxHindi = /(\bhindi\b|\bhi\b|\bhin\b)/i;
  const isOrig = (s) => /^\s*original(\s|$|·)/i.test(String(s || ""));
  const labelOf = (item) =>
    typeof item === "string"
      ? item
      : String(item?.label || item?.name || item?.lang || item?.value || "");

  for (let i = 0; i < list.length; i++) {
    const lbl = labelOf(list[i]).toLowerCase();
    if (lbl.includes(priLow) || rxPri.test(lbl)) return i;
  }
  for (let i = 0; i < list.length; i++) {
    const lbl = labelOf(list[i]);
    if (isOrig(lbl) && !rxHindi.test(lbl)) return i;
  }
  for (let i = 0; i < list.length; i++) {
    const lbl = labelOf(list[i]).toLowerCase();
    if (lbl.includes(secLow) || rxSec.test(lbl)) return i;
  }
  return -1;
}

export function scoreQualityOption(option) {
  const valStr = String(
    option?.value ?? option?.id ?? option?.height ?? option ?? "",
  ).trim();
  const labelStr = String(
    option?.label || option?.name || option?.height || valStr,
  ).trim();
  const combined = `${labelStr} ${valStr}`.toLowerCase();
  if (!valStr || /^auto$/i.test(valStr) || /\bauto\b/i.test(labelStr)) {
    return -1;
  }
  const heightNum = Number(option?.height);
  if (Number.isFinite(heightNum) && heightNum >= 144) {
    return heightNum * 1_000_000 + (Number(option?.bitrate || option?.bandwidth) || 0);
  }
  if (/\b4k\b|\buhd\b|2160/.test(combined)) return 2160 * 1_000_000;
  if (/\b2k\b|\bqhd\b|1440/.test(combined)) return 1440 * 1_000_000;
  if (/\bfhd\b|full\s*hd|1080/.test(combined)) return 1080 * 1_000_000;
  if (/\bhd\b|720/.test(combined)) return 720 * 1_000_000;
  const numMatch = combined.match(/\b(\d{3,4})\s*p?\b/);
  if (numMatch) {
    const res = Number(numMatch[1]);
    if (res >= 144 && res <= 4320) {
      return res * 1_000_000 + (Number(option?.bitrate || option?.bandwidth) || 0);
    }
  }
  if (/original|source|max|ultra|best|highest/.test(combined)) return 500_000;
  if (/\bhigh\b/.test(combined)) return 400_000;
  if (/\bmed(ium)?\b/.test(combined)) return 300_000;
  if (/\blow\b/.test(combined)) return 100_000;
  return 1;
}

export function pickHighestQuality(qualities) {
  if (!Array.isArray(qualities) || qualities.length === 0) return null;
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < qualities.length; i++) {
    const q = qualities[i];
    const score = scoreQualityOption(q);
    if (score > bestScore) {
      bestScore = score;
      const value =
        q && typeof q === "object" && q.value != null
          ? String(q.value)
          : String(q);
      const label =
        q && typeof q === "object"
          ? String(q.label || q.name || value)
          : String(q);
      best = { value, label, index: i, score };
    }
  }
  return best;
}

export function buildElectronEmbedInitScript(preferredLang = "tamil") {
  const primary = String(preferredLang).toLowerCase() === "english" ? "English" : "Tamil";
  const secondary = primary === "English" ? "Tamil" : "English";
  return `(function(){
    var primary = ${JSON.stringify(primary)};
    var secondary = ${JSON.stringify(secondary)};
    var priLow = primary.toLowerCase();
    var secLow = secondary.toLowerCase();
    try {
      if (location && location.protocol && location.protocol.startsWith('http')) {
        localStorage.setItem('vidrift:audio-lang', primary);
        localStorage.setItem('vidrift:orion:dub', primary);
        if (!window.__ptUserServerPicked) localStorage.removeItem('vidrift:provider');
      }
    } catch(e) {}
    if (window.__ptEmbedPrefWatcher) return;
    window.__ptEmbedPrefWatcher = true;
    var rxPri = priLow === 'tamil' ? /(\\btamil\\b|\\bta\\b|\\btam\\b)/i : /(\\benglish\\b|\\ben\\b|\\beng\\b)/i;
    var rxSec = secLow === 'tamil' ? /(\\btamil\\b|\\bta\\b|\\btam\\b)/i : /(\\benglish\\b|\\ben\\b|\\beng\\b)/i;
    var rxHindi = /(\\bhindi\\b|\\bhi\\b|\\bhin\\b)/i;
    function isOrig(s){ return /^\\s*original(\\s|$|·)/i.test(String(s||'')); }
    function pickAudio(list, getter){
      var i, lbl;
      for(i=0;i<list.length;i++){ lbl=String(getter(list[i])||'').toLowerCase(); if(lbl.indexOf(priLow)>=0||rxPri.test(lbl)) return i; }
      for(i=0;i<list.length;i++){ lbl=String(getter(list[i])||''); if(isOrig(lbl)&&!rxHindi.test(lbl)) return i; }
      for(i=0;i<list.length;i++){ lbl=String(getter(list[i])||'').toLowerCase(); if(lbl.indexOf(secLow)>=0||rxSec.test(lbl)) return i; }
      return -1;
    }
    function scoreQuality(q){
      var v = String((q&&q.value!=null?q.value:(q&&q.height!=null?q.height:q))||'').trim();
      var l = String((q&&(q.label||q.name||q.height))||v).trim();
      var c = (l+' '+v).toLowerCase();
      if(!v || /^auto$/i.test(v) || /\\bauto\\b/i.test(l)) return -1;
      var h = q && Number(q.height);
      if(h && isFinite(h) && h>=144) return h*1000000 + ((q&&(Number(q.bitrate)||Number(q.bandwidth)))||0);
      if(/\\b4k\\b|\\buhd\\b|2160/.test(c)) return 2160000000;
      if(/\\b2k\\b|\\bqhd\\b|1440/.test(c)) return 1440000000;
      if(/\\bfhd\\b|full\\s*hd|1080/.test(c)) return 1080000000;
      if(/\\bhd\\b|720/.test(c)) return 720000000;
      var m = c.match(/\\b(\\d{3,4})\\s*p?\\b/);
      if(m){ var r=Number(m[1]); if(r>=144&&r<=4320) return r*1000000; }
      if(/original|source|max|ultra|best|highest/.test(c)) return 500000;
      if(/\\bhigh\\b/.test(c)) return 400000;
      if(/\\bmed(ium)?\\b/.test(c)) return 300000;
      if(/\\blow\\b/.test(c)) return 100000;
      return 1;
    }
    function pickBestQuality(list){
      var best = null, bestScore = -1;
      for(var i=0;i<list.length;i++){
        var s = scoreQuality(list[i]);
        if(s > bestScore){ bestScore = s; best = list[i]; }
      }
      if(!best) return null;
      return (best && typeof best === 'object' && best.value != null) ? String(best.value) : String(best);
    }
    function checkNative(){
      if(!window.__ptUserAudioPicked){
        var v = document.querySelector('video');
        if(v && v.audioTracks && v.audioTracks.length > 1){
          var idx = pickAudio(v.audioTracks, function(t){ return (t.label||'')+' '+(t.language||''); });
          if(idx >= 0 && !v.audioTracks[idx].enabled){
            for(var j=0;j<v.audioTracks.length;j++) v.audioTracks[j].enabled = (j===idx);
          }
        }
      }
      if(!window.__ptUserQualityPicked){
        try {
          if(typeof window.jwplayer === 'function'){
            var jwp = window.jwplayer();
            var lvls = jwp && jwp.getQualityLevels && jwp.getQualityLevels();
            if(Array.isArray(lvls) && lvls.length > 1 && jwp.getCurrentQuality && jwp.getCurrentQuality() === 0 && !window.__ptJwQualApplied){
              var bq = -1, bs = -1;
              for(var k=0;k<lvls.length;k++){ var sc = scoreQuality(lvls[k]); if(sc > bs){ bs = sc; bq = k; } }
              if(bq >= 0){ window.__ptJwQualApplied = true; jwp.setCurrentQuality(bq); }
            }
          }
        } catch(e) {}
        try {
          if(window.art && window.art.hls && Array.isArray(window.art.hls.levels) && window.art.hls.levels.length > 1 && !window.__ptArtQualApplied){
            var ah = window.art.hls, bIdx = 0, bSc = -1;
            for(var a=0;a<ah.levels.length;a++){
              var lv = ah.levels[a];
              var asc = ((lv.height||0)*1000000) + (lv.bitrate||0);
              if(asc > bSc){ bSc = asc; bIdx = a; }
            }
            window.__ptArtQualApplied = true;
            ah.startLevel = bIdx;
            ah.currentLevel = bIdx;
          }
        } catch(e) {}
      }
    }
    var lastAudio = null, lastSource = null, appliedQualKey = null;
    window.addEventListener('message', function(ev){
      var d = ev && ev.data;
      if(!d || d.type !== 'vidrift:state') return;
      if(!window.__ptUserAudioPicked){
        var list = Array.isArray(d.audios) ? d.audios : [];
        if(list.length > 0){
          var aIdx = pickAudio(list, function(a){ return typeof a==='string'?a:(a&&(a.label||a.name||a.lang||a.value)); });
          if(aIdx >= 0){
            var aItem = list[aIdx];
            var aVal = (aItem && aItem.value != null) ? String(aItem.value) : String(aIdx);
            if(String(d.audio) !== aVal && lastAudio !== aVal){
              lastAudio = aVal;
              window.postMessage({ type: 'vidrift:set', audio: aVal }, '*');
            }
          }
        } else {
          var srcs = Array.isArray(d.sources) ? d.sources : [];
          if(srcs.length > 1){
            var sIdx = pickAudio(srcs, function(s){ return typeof s==='string'?s:(s&&(s.label||s.name||s.value)); });
            if(sIdx >= 0){
              var sItem = srcs[sIdx];
              var sVal = (sItem && sItem.value != null) ? String(sItem.value) : String(sIdx);
              if(String(d.source) !== sVal && lastSource !== sVal){
                lastSource = sVal;
                window.postMessage({ type: 'vidrift:set', source: sVal }, '*');
              }
            }
          }
        }
      }
      if(!window.__ptUserQualityPicked){
        var qs = Array.isArray(d.qualities) ? d.qualities : [];
        var bestVal = pickBestQuality(qs);
        if(bestVal){
          var streamKey = String(d.server||'')+'|'+String(d.source||'')+'|'+qs.length;
          if(appliedQualKey !== streamKey){
            appliedQualKey = streamKey;
            if(String(d.quality||'').toLowerCase() !== bestVal.toLowerCase()){
              window.postMessage({ type: 'vidrift:set', quality: bestVal }, '*');
            }
          }
        }
      }
    });
    checkNative();
    try { window.postMessage({ type: 'vidrift:get-state' }, '*'); } catch(e) {}
    var tries = 0;
    var timer = setInterval(function(){
      tries++;
      if(tries > 18){ clearInterval(timer); return; }
      checkNative();
      try { window.postMessage({ type: 'vidrift:get-state' }, '*'); } catch(e) {}
    }, 1200);
  })();`;
}
