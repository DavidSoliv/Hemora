// Verificação isolada da lógica, dos modelos HTML e do controlador de leitura.
const vm = require('node:vm');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const read = (name) => fs.readFileSync(path.join(__dirname,'../assets',name),'utf8');

function context(page) {
  const storage={getItem:()=>null,removeItem:()=>{},setItem:()=>{}};
  const ctx=vm.createContext({console,crypto:require('node:crypto').webcrypto,sessionStorage:storage,
    document:{body:{dataset:{page}},querySelector:()=>null},window:{addEventListener:()=>{}}});
  for (const filename of ['data.js','icons.js','app.js']) vm.runInContext(read(filename),ctx);
  return ctx;
}
const ctx=context('notificacoes');
vm.runInContext(`
db=emptyDB();authUid='d';
db.usuarios=[{id:'d',email:'d@example.invalid',nome:'Doador',papel:'doador',suspenso:false,avisos:true,cidade:'São Paulo'},
{id:'o',email:'o@example.invalid',nome:'Outro',papel:'doador',suspenso:false}];
for(let i=0;i<425;i++) db.notificacoes.push({id:'n'+i,usuario_id:'d',titulo:'Aviso '+i,mensagem:'Teste',criado:new Date(Date.UTC(2025,0,1,0,i)).toISOString(),lida:i<5});
db.notificacoes.push({id:'foreign',usuario_id:'o',titulo:'Privado',criado:'2025-01-01T00:00:00.000Z',lida:false});
`,ctx);
assert.equal(vm.runInContext('userNotes().length',ctx),425);
assert.equal(vm.runInContext('userNotes().filter(n=>!n.lida).length',ctx),420);
const before=vm.runInContext('JSON.stringify(db.notificacoes)',ctx);
let html=vm.runInContext('content()',ctx);
assert.equal((html.match(/class="notification-row /g)||[]).length,425);
assert(!html.includes('Privado'));
assert.equal((html.match(/is-unread/g)||[]).length,420);
assert.equal(vm.runInContext("applyAction('read_notifications',{}).msg",ctx),'Todas as notificações foram marcadas como lidas.');
assert.equal(vm.runInContext('JSON.stringify(db.notificacoes)',ctx),before);
assert.equal(vm.runInContext('userNotes().filter(n=>!n.lida).length',ctx),0);
html=vm.runInContext('content()',ctx);
assert.equal((html.match(/class="notification-row /g)||[]).length,425);
assert.equal((html.match(/is-read/g)||[]).length,425);
assert(html.includes('disabled'));
vm.runInContext("db.notificacoes.push({id:'new',usuario_id:'d',titulo:'Novo',criado:new Date(Date.now()+10000).toISOString(),lida:false})",ctx);
assert.equal(vm.runInContext('userNotes().filter(n=>!n.lida).length',ctx),1);
const about=vm.runInContext('content()',context('sobre'));
assert(about.includes('id="privacidade"') && !about.includes('about-team') && !about.includes('Professor orientador'));
assert(about.includes('Cuidar das pessoas vai além de incentivar a doação de sangue') && !about.includes('Firebase Authentication') && !about.includes('Cloud Firestore'));
assert.equal((about.match(/<img /g)||[]).length,2);
for(const src of [...about.matchAll(/<img src="([^"]+)"/g)]) assert(fs.existsSync(path.join(__dirname,'..',src[1])));
const login=vm.runInContext('content()',context('login'));
assert(login.includes('login-wrap') && login.includes('auth-switch'));
assert(!vm.runInContext('content()',context('cadastro')).includes('login-wrap'));
console.log('PASS: 425 notificações, marcação sem gravações por aviso, isolamento entre contas, novo aviso não lido, templates Sobre/Login/Cadastro.');

// Adaptador DOM e voz: permite conferir a sequência de anúncios sem enviar áudio.
class El {
  constructor(tag,text='',attrs={},children=[]) {
    this.tagName=tag.toUpperCase(); this.innerText=text; this.textContent=text; this.attrs=attrs;
    this.nodeType=1; this.childNodes=children; children.forEach(c=>c.parentElement=this);
  }
  getAttribute(k){return this.attrs[k]||null}
  getClientRects(){return [{}]}
  closest(s){if(this.matches(s))return this;return this.parentElement?.closest(s)||null}
  matches(s){return s.split(',').some(q=>q.trim().toUpperCase()===this.tagName || q.trim()===':focus-visible' || (q.startsWith('[') && q.endsWith(']') && this.attrs[q.slice(1,-1)]!==undefined))}
  querySelector(){return null}
  querySelectorAll(){return []}
}
const txt=(text)=>({nodeType:3,textContent:text});
const h=new El('h1','Página inicial',{},[txt('Página inicial')]);
const long='Um texto longo sobre a solidariedade. '.repeat(150);
const p=new El('p',long,{},[txt(long)]);
const password=new El('input','',{ 'aria-label':'Senha' });password.type='password';password.value='segredo-privado';
const main=new El('main','',{},[h,p,password]);
const local=new Map(), session=new Map(), handlers={}, winHandlers={}, spoken=[];
const store=m=>({getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v)});
let blocked=false;
const speech={getVoices:()=>[{lang:'pt-BR'}],cancel:()=>{},speak:u=>{spoken.push(u.text); if(blocked)u.onerror?.({error:'not-allowed'});else{u.onstart?.();u.onend?.()}}};
class Utterance{constructor(t){this.text=t}}
const status=new El('span'); const pause=new El('button','','data-reading-pause');
pause.attrs={'data-reading-pause':''};
const toggle=new El('input','',{'data-reading-toggle':''});toggle.type='checkbox';toggle.checked=true;
const pageBtn=new El('button','',{'data-reading-page':''}); const off=new El('button','',{'data-reading-off':''});
const doc={querySelector:s=>s==='main'?main:s==='[data-reading-toggle]'?toggle:null,
querySelectorAll:s=>s==='[data-reading-status]'?[status]:s==='[data-reading-pause]'?[pause]:[],getElementById:()=>null,addEventListener:(name,fn)=>handlers[name]=fn,hidden:false};
const voiceCtx=vm.createContext({window:{speechSynthesis:speech,SpeechSynthesisUtterance:Utterance,addEventListener:(n,f)=>winHandlers[n]=f},SpeechSynthesisUtterance:Utterance,document:doc,localStorage:store(local),sessionStorage:store(session),Element:El,Node:{TEXT_NODE:3,ELEMENT_NODE:1},getComputedStyle:()=>({visibility:'visible',display:'block'}),setTimeout,clearTimeout,console});
vm.runInContext(read('reading.js'),voiceCtx);
const invoke=code=>vm.runInContext(code,voiceCtx);
handlers.change({target:toggle});
assert.equal(local.get('hemora-reading'),'1');
assert(spoken.includes('Página inicial'));
assert(spoken.join(' ').includes('Senha, campo de senha'));
assert(!spoken.join(' ').includes('segredo-privado'));
assert(spoken.join(' ').length>5000);
let count=spoken.length;
invoke("Reading.afterRender('home')"); assert(spoken.length>count);
count=spoken.length;
invoke("Reading.afterRender('home')");assert.equal(spoken.length,count);
handlers.click({target:password});assert(spoken.at(-1).includes('Senha'));
handlers.click({target:pause});count=spoken.length;handlers.click({target:h});assert.equal(spoken.length,count);
handlers.click({target:pause});assert(spoken.length>count);
blocked=true;handlers.click({target:pageBtn});assert(status.textContent.includes('Retomar leitura'));
blocked=false;handlers.click({target:pause});assert(status.textContent.includes('ativo'));
handlers.click({target:off});assert.equal(local.get('hemora-reading'),'0');count=spoken.length;
handlers.click({target:h});assert.equal(spoken.length,count);
console.log('PASS: conteúdo longo sem truncamento, clique, pausa, retomada, proteção de senhas, bloqueio de áudio, preferência e redesenho.');
