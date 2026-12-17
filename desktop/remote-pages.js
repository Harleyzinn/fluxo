// Pages served by the app's own HTTP servers: the phone remote (on the local network,
// behind a pairing key) and the OBS overlay (on 127.0.0.1 only). Scripts are served
// as separate files so the pages can run under a strict Content-Security-Policy, and
// every value from the app is written with textContent, never as HTML.

const PAGE_CSP = "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src https: data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const REMOTE_HTML = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><title>Fluxo Remoto</title>
<style>
*{box-sizing:border-box;margin:0}ul{padding:0}body{font-family:system-ui,Segoe UI,Roboto,Arial,sans-serif;background:#09090b;color:#eef;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:24px 18px calc(24px + env(safe-area-inset-bottom));gap:18px}
#cover{width:min(72vw,320px);aspect-ratio:1;border-radius:14px;background:#16161c center/cover no-repeat;box-shadow:0 12px 40px #0008}
h1{font-size:1.25rem;text-align:center}#artist{color:#9aa;text-align:center;margin-top:4px}
.bar{width:min(86vw,360px);height:6px;border-radius:3px;background:#222;overflow:hidden}.bar i{display:block;height:100%;width:0;background:#00ffcc}
.row{display:flex;gap:14px;align-items:center;justify-content:center}
button{border:0;border-radius:50%;width:64px;height:64px;background:#1b1b22;color:#fff;font-size:1.5rem;touch-action:manipulation}
button.big{width:84px;height:84px;background:#00ffcc;color:#001;font-size:2rem}button.small{width:52px;height:52px;font-size:1.1rem}
#next{width:min(86vw,360px)}#next h2{font-size:.8rem;letter-spacing:.08em;color:#00ffcc;margin-bottom:6px}#next li{list-style:none;padding:8px 0;border-bottom:1px solid #222;font-size:.9rem}
#status{font-size:.8rem;color:#f66;min-height:1em;text-align:center}
</style></head><body>
<div id="cover"></div><div><h1 id="title">Conectando...</h1><p id="artist"></p></div>
<div class="bar"><i id="progress"></i></div>
<div class="row"><button id="prev" aria-label="Anterior">&#9198;</button><button id="play" class="big" aria-label="Tocar ou pausar">&#9199;</button><button id="nextBtn" aria-label="Proxima">&#9197;</button></div>
<div class="row"><button class="small" id="voldown" aria-label="Diminuir volume">&#8722;</button><button class="small" id="volup" aria-label="Aumentar volume">+</button></div>
<p id="status" role="status"></p>
<section id="next"><h2>A SEGUIR</h2><ul id="nextList"></ul></section>
<script src="remote.js"></script></body></html>`;

const REMOTE_JS = `(function(){
var params=new URLSearchParams(location.search);var key=params.get('k')||sessionStorage.getItem('fluxoKey')||'';
if(key){sessionStorage.setItem('fluxoKey',key);history.replaceState(null,'',location.pathname);}
var $=function(id){return document.getElementById(id)};
function api(path,method){return fetch(path,{method:method||'GET',headers:{'X-Fluxo-Key':key},cache:'no-store'}).then(function(r){if(r.status===401)throw new Error('Codigo de pareamento invalido. Escaneie o QR de novo.');if(!r.ok)throw new Error('O Fluxo nao respondeu.');return r.json();});}
function render(s){$('status').textContent='';$('title').textContent=s.title||'Nada tocando';$('artist').textContent=s.artist||'';
$('cover').style.backgroundImage=/^https:\\/\\//.test(s.thumbnail||'')?'url("'+s.thumbnail.replace(/["\\\\]/g,'')+'")':'none';
$('progress').style.width=Math.max(0,Math.min(100,Number(s.progressPercent)||0))+'%';$('play').innerHTML=s.playing?'&#9208;':'&#9654;';
var list=$('nextList');list.textContent='';(s.upNext||[]).forEach(function(t){var li=document.createElement('li');li.textContent=t;list.appendChild(li);});}
function poll(){api('api/state').then(render).catch(function(e){$('status').textContent=e.message;});}
function act(a){api('api/action/'+a,'POST').then(function(){setTimeout(poll,250);}).catch(function(e){$('status').textContent=e.message;});}
[['prev','prev'],['play','play-pause'],['nextBtn','next'],['voldown','vol-down'],['volup','vol-up']].forEach(function(p){$(p[0]).addEventListener('click',function(){act(p[1]);});});
poll();setInterval(poll,2000);})();`;

const OBS_HTML = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>Fluxo OBS</title>
<style>
*{box-sizing:border-box;margin:0}ul{padding:0}html,body{background:transparent;font-family:system-ui,Segoe UI,Arial,sans-serif;color:#fff;overflow:hidden}
.card{display:flex;gap:14px;align-items:center;padding:14px;margin:10px;border-radius:14px;background:#0b0b10d9;max-width:560px;box-shadow:0 8px 28px #0007}
#cover{width:84px;height:84px;border-radius:10px;background:#222 center/cover;flex:none}.info{min-width:0;flex:1}
#title{font-size:1.15rem;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#artist{color:#bbc;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bar{height:5px;border-radius:3px;background:#ffffff26;margin-top:10px;overflow:hidden}.bar i{display:block;height:100%;width:0;background:#00ffcc;transition:width .9s linear}
.list{margin:0 10px 10px;max-width:560px;padding:10px 14px;border-radius:12px;background:#0b0b10c4}.list h2{font-size:.72rem;letter-spacing:.1em;color:#00ffcc;margin-bottom:4px}
.list li{list-style:none;font-size:.9rem;padding:3px 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hidden{display:none}
</style></head><body>
<div class="card"><div id="cover"></div><div class="info"><div id="title">Fluxo Music</div><div id="artist"></div><div class="bar"><i id="progress"></i></div></div></div>
<div class="list" id="nextBox"><h2>A SEGUIR</h2><ul id="nextList"></ul></div>
<div class="list hidden" id="reqBox"><h2>PEDIDOS DO CHAT</h2><ul id="reqList"></ul></div>
<script src="obs.js"></script></body></html>`;

const OBS_JS = `(function(){
var params=new URLSearchParams(location.search);var showNext=params.get('fila')!=='0';var showReq=params.get('pedidos')!=='0';
var $=function(id){return document.getElementById(id)};
function fill(id,items){var list=$(id);list.textContent='';items.forEach(function(t){var li=document.createElement('li');li.textContent=t;list.appendChild(li);});}
function render(s){$('title').textContent=s.title||'Fluxo Music';$('artist').textContent=s.artist||'';
$('cover').style.backgroundImage=/^https:\\/\\//.test(s.thumbnail||'')?'url("'+s.thumbnail.replace(/["\\\\]/g,'')+'")':'none';
$('progress').style.width=Math.max(0,Math.min(100,Number(s.progressPercent)||0))+'%';
fill('nextList',(s.upNext||[]).slice(0,5));$('nextBox').classList.toggle('hidden',!showNext||!(s.upNext||[]).length);
fill('reqList',(s.requests||[]).slice(0,5));$('reqBox').classList.toggle('hidden',!showReq||!(s.requests||[]).length);}
function poll(){fetch('obs/state',{cache:'no-store'}).then(function(r){return r.json();}).then(render).catch(function(){});}
poll();setInterval(poll,1500);})();`;

module.exports = { PAGE_CSP, REMOTE_HTML, REMOTE_JS, OBS_HTML, OBS_JS };
