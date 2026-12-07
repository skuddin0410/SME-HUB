/* SMB Circle sign-in pages: shared behaviour (preview). The real site must repeat every check on the server. */
(function(){
var $=function(s,r){return (r||document).querySelector(s);},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s));};
window.HUB={$:$,$$:$$};
// show / hide password
$$('.eye').forEach(function(b){b.addEventListener('click',function(){var i=b.parentNode.querySelector('input');var show=i.type==='password';i.type=show?'text':'password';b.textContent=show?'Hide':'Show';b.setAttribute('aria-pressed',show);b.setAttribute('aria-label',(show?'Hide':'Show')+' password');i.focus();});});
// password strength
var COMMON=['password','password1','12345678','123456789','qwerty123','letmein1','smbhub123','canada123','iloveyou','welcome1'];
function rules(v,email){return {len:v.length>=8,num:/\d/.test(v),mix:/[a-z]/.test(v)&&/[A-Z]/.test(v)||/[^A-Za-z0-9]/.test(v),common:v.length>0&&COMMON.indexOf(v.toLowerCase())<0&&!(email&&v.toLowerCase().indexOf(email.split('@')[0].toLowerCase())>=0)};}
function score(v,email){if(!v)return 0;var r=rules(v,email),s=0;if(r.len)s++;if(r.num)s++;if(r.mix)s++;if(r.common&&v.length>=12)s++;if(!r.common)s=1;return Math.max(1,Math.min(4,s));}
HUB.rules=rules;HUB.score=score;
HUB.okPw=function(v,email){var r=rules(v,email);return r.len&&r.num&&r.mix&&r.common;};
$$('[data-pw]').forEach(function(inp){var m=$('#'+inp.getAttribute('data-pw')),em=inp.getAttribute('data-email')||'';
 function up(){var v=inp.value,s=score(v,em),r=rules(v,em);if(m){m.querySelector('.meter').setAttribute('data-s',v?s:0);m.querySelector('.mtx').textContent=v?['','Too weak','Fair','Good','Strong'][s]:'Use 8 or more characters.';
  $$('[data-r]',m).forEach(function(li){li.classList.toggle('ok',!!r[li.getAttribute('data-r')]);});}}
 inp.addEventListener('input',up);up();});
// field errors
HUB.err=function(id,msg){var i=document.getElementById(id),e=document.getElementById(id+'-err');if(i)i.setAttribute('aria-invalid',msg?'true':'false');if(e)e.textContent=msg||'';};
$$('input.t,select.t').forEach(function(i){i.addEventListener(i.tagName==='SELECT'?'change':'input',function(){if(i.getAttribute('aria-invalid')==='true')HUB.err(i.id,'');});});
$$('input[type=checkbox]').forEach(function(i){i.addEventListener('change',function(){var e=document.getElementById(i.id+'-err');if(e)e.textContent='';});});
HUB.email=function(v){return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);};
HUB.busy=function(b,on,label){if(on){b.disabled=true;b.dataset.l=b.innerHTML;b.innerHTML='<span class="spin" aria-hidden="true"></span>'+(label||'Please wait');}else{b.disabled=false;if(b.dataset.l)b.innerHTML=b.dataset.l;}};
HUB.show=function(id){$$('[data-state]').forEach(function(s){s.classList.toggle('hide',s.getAttribute('data-state')!==id);});var f=$('[data-state="'+id+'"] h1');if(f){f.setAttribute('tabindex','-1');f.focus();}};
HUB.mask=function(e){var p=e.split('@');if(p.length<2)return e;var n=p[0];return n.slice(0,Math.min(2,n.length))+'•••'+'@'+p[1];};
HUB.countdown=function(btn,secs,label){var t=secs;btn.disabled=true;function tick(){if(t<=0){btn.disabled=false;btn.textContent=label;return;}btn.textContent=label+' in '+t+'s';t--;setTimeout(tick,1000);}tick();};
HUB.q=function(k){var m=new RegExp('[?&]'+k+'=([^&]*)').exec(location.search);return m?decodeURIComponent(m[1].replace(/\+/g,' ')):'';};
try{var ss=window.sessionStorage;HUB.set=function(k,v){try{ss.setItem('hub.'+k,v);}catch(e){}};HUB.get=function(k){try{return ss.getItem('hub.'+k);}catch(e){return null;}};}catch(e){HUB.set=function(){};HUB.get=function(){return null;};}
})();
