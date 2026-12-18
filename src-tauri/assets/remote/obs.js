(function(){
var params=new URLSearchParams(location.search);var showNext=params.get('fila')!=='0';var showReq=params.get('pedidos')!=='0';
var $=function(id){return document.getElementById(id)};
function fill(id,items){var list=$(id);list.textContent='';items.forEach(function(t){var li=document.createElement('li');li.textContent=t;list.appendChild(li);});}
function render(s){$('title').textContent=s.title||'Fluxo Music';$('artist').textContent=s.artist||'';
$('cover').style.backgroundImage=/^https:\/\//.test(s.thumbnail||'')?'url("'+s.thumbnail.replace(/["\\]/g,'')+'")':'none';
$('progress').style.width=Math.max(0,Math.min(100,Number(s.progressPercent)||0))+'%';
fill('nextList',(s.upNext||[]).slice(0,5));$('nextBox').classList.toggle('hidden',!showNext||!(s.upNext||[]).length);
fill('reqList',(s.requests||[]).slice(0,5));$('reqBox').classList.toggle('hidden',!showReq||!(s.requests||[]).length);}
function poll(){fetch('obs/state',{cache:'no-store'}).then(function(r){return r.json();}).then(render).catch(function(){});}
poll();setInterval(poll,1500);})();