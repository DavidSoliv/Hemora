import fs from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  collection,
  query,
  where,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore';
const env = await initializeTestEnvironment({
  projectId: 'demo-hemora',
  firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});
await env.clearFirestore();
const as = (id) => env.authenticatedContext(id, { email: id + '@example.test' }).firestore();
const guest = env.unauthenticatedContext().firestore();
const admin = as('admin'),
  instit = as('instit'),
  other = as('outro'),
  requester = as('sol'),
  donor = as('doador');
const now = '2026-12-06T12:00:00.000Z';
const profile = (id, papel) => ({
  id,
  rev: 0,
  nome: id,
  email: id + '@example.test',
  papel,
  sangue: '',
  cidade: 'SP',
  telefone: '',
  nascimento: '',
  avisos: true,
  suspenso: false,
  criado: now,
});
const link = (p) => ({ id: p.id, rev: p.rev, papel: p.papel, suspenso: p.suspenso });
const register = async (db, p) => {
  const b = writeBatch(db);
  b.set(doc(db, 'usuarios', p.id), p);
  b.set(doc(db, 'vinculos', p.id), link(p));
  return b.commit();
};
const hosp = {
  id: 'h',
  rev: 0,
  nome: 'Unidade de teste',
  cidade: 'SP',
  endereco: 'Rua de teste',
  tipo: 'Hemocentro',
  telefone: '',
  horario: '',
  descricao: '',
  responsavel: 'instit',
  status: 'pendente',
  criado: now,
};
const camp = {
  id: 'c',
  rev: 0,
  autor_id: 'sol',
  hospital_id: 'h',
  tipo: 'paciente',
  titulo: 'Campanha de teste',
  descricao: 'Teste',
  sangue: 'O+',
  paciente: 'Pessoa de teste',
  faixa_etaria: 'adulto',
  situacao: 'Descrição teste',
  imagem: '',
  autorizacao_paciente: true,
  prazo: '2099-01-01',
  status: 'pendente',
  criado: now,
  revisoes: [],
};
const lookup = (d, t, k, v, ...extra) =>
  getDocs(query(collection(d, t), where(k, '==', v), ...extra));
try {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    const p = profile('admin', 'admin');
    await setDoc(doc(d, 'usuarios', 'admin'), p);
    await setDoc(doc(d, 'vinculos', 'admin'), link(p));
  });
  await assertFails(register(requester, profile('sol', 'admin')));
  await assertSucceeds(register(requester, profile('sol', 'solicitante')));
  await assertSucceeds(register(donor, profile('doador', 'doador')));
  await assertSucceeds(register(other, profile('outro', 'instituicao')));
  // A real institutional registration atomically writes profile, link, hospital, stocks, welcome notice and audit.
  const b = writeBatch(instit),
    p = profile('instit', 'instituicao');
  b.set(doc(instit, 'usuarios', 'instit'), p);
  b.set(doc(instit, 'vinculos', 'instit'), link(p));
  b.set(doc(instit, 'hospitais', 'h'), hosp);
  for (const sangue of ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']) {
    const id = 'h_' + sangue;
    b.set(doc(instit, 'estoques', id), {
      id,
      rev: 0,
      hospital_id: 'h',
      sangue,
      nivel: 'adequado',
      atualizado: now,
    });
  }
  b.set(doc(instit, 'notificacoes', 'n'), {
    id: 'n',
    rev: 0,
    usuario_id: 'instit',
    titulo: 'Bem-vindo',
    mensagem: 'Conta criada',
    categoria: 'operacional',
    lida: false,
    criado: now,
  });
  b.set(doc(instit, 'auditoria', 'a'), {
    id: 'a',
    rev: 0,
    usuario_id: 'instit',
    acao: 'Nova conta',
    criado: now,
  });
  await assertSucceeds(b.commit());
  console.log('PASS registro atômico e bloqueio de autopromoção');
  await assertFails(getDoc(doc(guest, 'usuarios', 'sol')));
  await assertFails(getDoc(doc(instit, 'usuarios', 'sol')));
  await assertFails(getDocs(collection(requester, 'usuarios')));
  await assertSucceeds(getDoc(doc(requester, 'usuarios', 'sol')));
  await assertSucceeds(getDoc(doc(guest, 'vinculos', 'instit')));
  await assertFails(getDocs(collection(guest, 'vinculos')));
  await assertSucceeds(lookup(guest, 'hospitais', 'status', 'aprovado'));
  await assertFails(getDoc(doc(guest, 'hospitais', 'h')));
  await assertSucceeds(lookup(instit, 'hospitais', 'responsavel', 'instit'));
  await assertFails(updateDoc(doc(instit, 'hospitais', 'h'), { status: 'aprovado', rev: 1 }));
  await assertFails(setDoc(doc(requester, 'campanhas', 'c'), camp));
  await assertSucceeds(
    updateDoc(doc(admin, 'hospitais', 'h'), {
      status: 'aprovado',
      rev: 1,
      aprovado_em: now,
      motivo: '',
      verificado: {
        nome: hosp.nome,
        cidade: hosp.cidade,
        endereco: hosp.endereco,
        tipo: hosp.tipo,
      },
    }),
  );
  await assertSucceeds(lookup(guest, 'hospitais', 'status', 'aprovado'));
  await assertSucceeds(lookup(guest, 'estoques', 'hospital_id', 'h'));
  await assertFails(updateDoc(doc(other, 'estoques', 'h_O+'), { nivel: 'critico', rev: 1 }));
  await assertSucceeds(updateDoc(doc(instit, 'estoques', 'h_O+'), { nivel: 'critico', rev: 1 }));
  console.log('PASS privacidade de contas, instituição e estoques');
  await assertFails(
    setDoc(doc(requester, 'campanhas', 'c'), {
      ...camp,
      tipo: 'institucional',
      paciente: '',
      situacao: '',
      faixa_etaria: '',
      autorizacao_paciente: false,
    }),
  );
  await assertSucceeds(setDoc(doc(requester, 'campanhas', 'c'), camp));
  await assertFails(getDoc(doc(guest, 'campanhas', 'c')));
  await assertFails(getDoc(doc(other, 'campanhas', 'c')));
  await assertSucceeds(lookup(requester, 'campanhas', 'autor_id', 'sol'));
  await assertSucceeds(lookup(instit, 'campanhas', 'hospital_id', 'h'));
  await assertSucceeds(
    lookup(guest, 'campanhas', 'hospital_id', 'h', where('status', '==', 'aprovado')),
  );
  const approval = { status: 'aprovado', rev: 1, publicado: now, revisoes: [] };
  await assertFails(updateDoc(doc(admin, 'campanhas', 'c'), approval));
  await assertFails(updateDoc(doc(requester, 'campanhas', 'c'), approval));
  await assertFails(updateDoc(doc(other, 'campanhas', 'c'), approval));
  await assertSucceeds(updateDoc(doc(instit, 'campanhas', 'c'), approval));
  await assertSucceeds(getDoc(doc(guest, 'campanhas', 'c')));
  await assertSucceeds(
    lookup(guest, 'campanhas', 'hospital_id', 'h', where('status', '==', 'aprovado')),
  );
  await assertFails(updateDoc(doc(other, 'campanhas', 'c'), { status: 'encerrado', rev: 2 }));
  await assertFails(
    updateDoc(doc(requester, 'campanhas', 'c'), { status: 'aprovado', titulo: 'Alterado', rev: 2 }),
  );
  await assertFails(updateDoc(doc(instit, 'campanhas', 'c'), { status: 'moderado', rev: 1 }));
  console.log('PASS autoria, publicação, consultas e revisões');
  const d = {
    id: 'doador_h_2026-12-06',
    rev: 0,
    usuario_id: 'doador',
    nome_doador: 'doador',
    hospital_id: 'h',
    campanha_id: null,
    data: '2026-12-06',
    status: 'pendente',
    criado: now,
  };
  await assertFails(setDoc(doc(donor, 'doacoes', d.id), { ...d, status: 'confirmada' }));
  await assertSucceeds(setDoc(doc(donor, 'doacoes', d.id), d));
  await assertFails(getDoc(doc(requester, 'doacoes', d.id)));
  await assertSucceeds(lookup(donor, 'doacoes', 'usuario_id', 'doador'));
  await assertSucceeds(lookup(instit, 'doacoes', 'hospital_id', 'h'));
  await assertFails(
    updateDoc(doc(other, 'doacoes', d.id), {
      rev: 1,
      status: 'confirmada',
      validado_por: 'outro',
      validado_em: now,
    }),
  );
  await assertSucceeds(
    updateDoc(doc(instit, 'doacoes', d.id), {
      rev: 1,
      status: 'confirmada',
      validado_por: 'instit',
      validado_em: now,
    }),
  );
  await assertSucceeds(getDocs(collection(admin, 'usuarios')));
  await assertSucceeds(getDocs(collection(admin, 'campanhas')));
  await assertSucceeds(
    updateDoc(doc(admin, 'hospitais', 'h'), { status: 'suspenso', rev: 2, motivo: 'Teste' }),
  );
  await assertFails(getDoc(doc(guest, 'campanhas', 'c')));
  console.log('PASS confirmação de doação e bloqueio após suspensão');
} finally {
  await env.cleanup();
}
