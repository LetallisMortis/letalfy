// Script que vai no <head> da página de vendas.
// /p/<id>.js: configuração do pixel cadastrado no painel (window.__lfcfg) + este código.
// /t.js (antigo): atributos data-px, data-pixel="1", data-capi="1", data-checkout="checkout,pay.".
export const TRACKER_JS = String.raw`(function(){
  var s=document.currentScript; if(!s||window.letalfy) return;
  var q=new URLSearchParams(location.search);
  if(q.get("preview")==="1"){window.letalfy={track:function(){}};return;}
  var C=window.__lfcfg||null, A=function(n){return s.getAttribute(n)};
  var API=new URL(s.src).origin+"/api/ev";
  var PX=C?C.px:(A("data-px")||""), USE_PIXEL=C?!!C.pixel:A("data-pixel")==="1", CAPI=C?true:A("data-capi")==="1", PC=C?C.id:"";
  var CK=C?C.ck:(A("data-checkout")||"checkout").split(",").map(function(x){return x.trim().toLowerCase();}).filter(Boolean);
  var ICM=C?C.ic:"link", ICT=C?(C.texts||[]):[], AUTO=/comprar|finalizar|checkout|garantir|quero|pagar|pedido|carrinho/i;
  function rid(n){var a=new Uint8Array(n||12);crypto.getRandomValues(a);return Array.prototype.map.call(a,function(b){return("0"+b.toString(16)).slice(-2);}).join("");}
  function ck(n){var m=document.cookie.match(new RegExp("(?:^|; )"+n+"=([^;]*)"));return m?decodeURIComponent(m[1]):"";}
  function setCk(n,v,days){var d=location.hostname.split(".").slice(-2).join(".");document.cookie=n+"="+encodeURIComponent(v)+"; max-age="+(days*86400)+"; path=/; SameSite=Lax"+(d.indexOf(".")>0?"; domain=."+d:"");}
  var vid=ck("lf_vid")||(function(){try{return localStorage.getItem("lf_vid")}catch(e){return ""}})()||rid(12);
  setCk("lf_vid",vid,365); try{localStorage.setItem("lf_vid",vid)}catch(e){}
  var fbclid=q.get("fbclid");
  if(fbclid && !ck("_fbc")) setCk("_fbc","fb.1."+Date.now()+"."+fbclid,90);
  var keys=["utm_source","utm_medium","utm_campaign","utm_content","utm_term","src","sck","fbclid","ttclid"];
  try{ if(keys.some(function(k){return q.get(k)})){var o={};keys.forEach(function(k){if(q.get(k))o[k]=q.get(k)});localStorage.setItem("lf_utm",JSON.stringify(o));} }catch(e){}
  function utms(){try{return JSON.parse(localStorage.getItem("lf_utm")||"{}")}catch(e){return {}}}
  if(USE_PIXEL && PX){
    if(!window.fbq){!function(f,b,e,v,n,t,x){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;x=b.getElementsByTagName(e)[0];x.parentNode.insertBefore(t,x)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");}
    window.fbq("init",PX,{external_id:vid});
  }
  var sent={};
  function track(name,data,once){
    if(once){if(sent[name])return;sent[name]=1;try{if(sessionStorage.getItem("lf_"+name))return;sessionStorage.setItem("lf_"+name,"1")}catch(e){}}
    var eid=name.toLowerCase()+"_"+rid(8);
    if(USE_PIXEL && PX && window.fbq) window.fbq("track",name,data||{},{eventID:eid});
    var body=JSON.stringify({n:name,eid:eid,vid:vid,u:location.href,r:document.referrer,fbp:ck("_fbp"),fbc:ck("_fbc"),px:PX,pc:PC,capi:CAPI?1:0,cd:data||null});
    try{ if(!(navigator.sendBeacon && navigator.sendBeacon(API,new Blob([body],{type:"text/plain"})))) fetch(API,{method:"POST",body:body,keepalive:true,headers:{"content-type":"text/plain"}}); }catch(e){}
  }
  function isCheckout(href){href=(href||"").toLowerCase();return CK.some(function(c){return href.indexOf(c)>=0});}
  function decorate(a){
    try{var u=new URL(a.href,location.href);var o=utms();Object.keys(o).forEach(function(k){if(!u.searchParams.get(k))u.searchParams.set(k,o[k])});
      if(!u.searchParams.get("lf_vid"))u.searchParams.set("lf_vid",vid);a.href=u.toString();}catch(e){}
  }
  function ic(){ if(ICM!=="off") track("InitiateCheckout",null,true); }
  function checkPath(){ var p=(location.pathname+location.hash).toLowerCase(); if(CK.some(function(c){return c.charAt(0)==="/"&&p.indexOf(c)===0||c.charAt(0)!=="/"&&c.indexOf(".")<0&&p.indexOf(c)>=0})) ic(); }
  document.addEventListener("click",function(e){
    var el=e.target&&e.target.closest?e.target.closest("a[href],button,[role=button],input[type=submit]"):null; if(!el) return;
    if(el.href && isCheckout(el.href)){decorate(el);ic();return;}
    var t=(el.innerText||el.value||el.getAttribute("aria-label")||"").toLowerCase().slice(0,120);
    if(ICM==="auto"&&AUTO.test(t)) ic();
    else if(ICM==="text"&&ICT.some(function(x){return t.indexOf(x)>=0})) ic();
  },true);
  // Páginas feitas em React/Lovable trocam de tela sem recarregar
  var last=location.pathname;
  function route(){ if(location.pathname===last) return; last=location.pathname; track("PageView"); checkPath(); }
  ["pushState","replaceState"].forEach(function(m){var o=history[m];history[m]=function(){var r=o.apply(this,arguments);setTimeout(route,0);return r;};});
  window.addEventListener("popstate",route);
  window.letalfy={track:track,vid:vid};
  track("PageView"); checkPath();
})();`;
