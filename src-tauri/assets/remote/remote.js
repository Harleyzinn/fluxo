(function(){
var params=new URLSearchParams(location.search);var key=params.get('k')||sessionStorage.getItem('fluxoKey')||'';
if(key){sessionStorage.setItem('fluxoKey',key);history.replaceState(null,'',location.pathname);}
var $=function(id){return document.getElementById(id)};
function api(path,method){return fetch(path,{method:method||'GET',headers:{'X-Fluxo-Key':key},cache:'no-store'}).then(function(r){if(r.status===401)throw new Error('Codigo de pareamento invalido. Escaneie o QR de novo.');if(!r.ok)throw new Error('O Fluxo nao respondeu.');return r.json();});}
function render(s){$('status').textContent='';$('title').textContent=s.title||'Nada tocando';$('artist').textContent=s.artist||'';
$('cover').style.backgroundImage=/^https:\/\//.test(s.thumbnail||'')?'url("'+s.thumbnail.replace(/["\\]/g,'')+'")':'none';
$('progress').style.width=Math.max(0,Math.min(100,Number(s.progressPercent)||0))+'%';$('play').innerHTML=s.playing?'&#9208;':'&#9654;';
var list=$('nextList');list.textContent='';(s.upNext||[]).forEach(function(t){var li=document.createElement('li');li.textContent=t;list.appendChild(li);});}
function poll(){api('api/state').then(render).catch(function(e){$('status').textContent=e.message;});}
function act(a){api('api/action/'+a,'POST').then(function(){setTimeout(poll,250);}).catch(function(e){$('status').textContent=e.message;});}
[['prev','prev'],['play','play-pause'],['nextBtn','next'],['voldown','vol-down'],['volup','vol-up']].forEach(function(p){$(p[0]).addEventListener('click',function(){act(p[1]);});});
poll();setInterval(poll,2000);})();