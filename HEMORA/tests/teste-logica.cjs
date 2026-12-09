const vm = require('node:vm'),
  fs = require('node:fs'),
  assert = require('node:assert/strict'),
  crypto = require('node:crypto');
const ctx = vm.createContext({ crypto: crypto.webcrypto, console });
vm.runInContext(fs.readFileSync(__dirname + '/../assets/data.js', 'utf8'), ctx);
vm.runInContext(
  `
const assert = (v,m)=>{if(!v)throw Error(m)};
const denied = fn=>{try{fn()}catch{return true}return false};
db=emptyDB();
function make(id,papel){return {id,papel,nome:id,email:id+'@hemora.test',suspenso:false,cidade:'São Paulo',avisos:true,sangue:'O+'}}
db.usuarios=[make('a','admin'),make('i','instituicao'),make('j','instituicao'),make('s','solicitante'),make('t','solicitante'),make('d','doador')];
authUid='i';
const formInst={inst_nome:'Hemocentro de teste',inst_cidade:'São Paulo',inst_endereco:'Rua de teste',inst_tipo:'Hemocentro'};
applyAction('hospital',formInst);
const h=db.hospitais[0];assert(h.status==='pendente','Instituição pendente');assert(db.estoques.length===8,'Oito estoques');
authUid='s';const f={hospital:h.id,tipo:'paciente',titulo:'Campanha teste',descricao:'História de teste',sangue:'O+',paciente:'Pessoa de teste',situacao:'Teste',faixa_etaria:'adulto',autorizacao_paciente:true,consent:true,prazo:'2099-01-01'};
assert(denied(()=>applyAction('campaign',f)),'Pedido deve ser recusado sem aprovação institucional');
authUid='a';applyAction('hospital_status',{id:h.id,status:'aprovado'});assert(operational(h),'Hospital ativo');
authUid='s';assert(denied(()=>applyAction('campaign',{...f,tipo:'institucional'})),'Solicitante não cria institucional');
applyAction('campaign',f);const c=db.campanhas[0];assert(c.status==='pendente'&&active().length===0,'Pedido privado');
authUid='t';assert(denied(()=>applyAction('campaign_status',{id:c.id,status:'encerrado'})),'Outro solicitante não cancela');
authUid='j';assert(denied(()=>applyAction('campaign_status',{id:c.id,status:'aprovado',verificado:true})),'Outra instituição não publica');
authUid='a';assert(denied(()=>applyAction('campaign_status',{id:c.id,status:'aprovado',verificado:true})),'Admin não publica');
authUid='i';applyAction('campaign_status',{id:c.id,status:'aprovado',verificado:true});assert(active().length===1,'Publicação institucional');
authUid='d';applyAction('interest',{id:c.id});assert(db.interessados[0].id==='d_'+c.id,'Interesse individual');
applyAction('donation',{hospital:h.id,data:today()});const r=db.doacoes[0];
authUid='j';assert(denied(()=>applyAction('donation_status',{id:r.id,status:'confirmada'})),'Outra instituição não confirma');
authUid='i';applyAction('donation_status',{id:r.id,status:'confirmada'});assert(r.status==='confirmada','Doação confirmada');
authUid='d';assert(userNotes().some(n=>n.id==='donation:'+r.id&&!n.lida),'Aviso derivado');applyAction('read_notifications',{});assert(userNotes().find(n=>n.id==='donation:'+r.id).lida,'Marcar aviso lido');
authUid='i';applyAction('campaign',{...f,tipo:'institucional'});assert(db.campanhas.length===2,'Campanha institucional');
authUid='a';applyAction('hospital_status',{id:h.id,status:'suspenso',motivo:'teste'});assert(active().length===0,'Campanhas retiradas');
console.log('PASS: cadastro institucional, estoques, papéis, autoria, aprovação, interesse, confirmação, notificações e suspensão.');
`,
  ctx,
);
