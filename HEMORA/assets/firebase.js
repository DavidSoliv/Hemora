// Configuração do projeto Firebase.
const config = {
  apiKey: 'AIzaSyComElps_4yVtWt1nx2Xk8xnHIjxMPn0b4',
  authDomain: 'hemora-d8495.firebaseapp.com',
  projectId: 'hemora-d8495',
  storageBucket: 'hemora-d8495.firebasestorage.app',
  messagingSenderId: '159784860947',
  appId: '1:159784860947:web:8d0ea2e57308bbec64eee6',
};
let auth,
  fs,
  A,
  F,
  busy = false,
  ready = false,
  revision = '',
  generation = 0;
const rootEl = document.getElementById('app');
rootEl.innerHTML =
  '<main class="main"><div class="panel"><h2>Conectando ao HEMORA…</h2><p>Carregando registros com segurança.</p></div></main>';
function fail(e) {
  console.error(e);
  rootEl.innerHTML =
    '<main class="main"><div class="panel"><h2>Não foi possível conectar</h2><p id="cloud-problem"></p><button class="btn" id="retry-cloud">Tentar novamente</button></div></main>';
  document.getElementById('cloud-problem').textContent = cloudError(e);
  document.getElementById('retry-cloud').onclick = () => location.reload();
}
function cloudError(e) {
  const errors = {
    'auth/invalid-credential': 'E-mail ou senha incorretos.',
    'auth/email-already-in-use': 'E-mail já cadastrado. Entre com sua senha.',
    'auth/operation-not-allowed': 'Habilite E-mail/senha em Authentication no Firebase.',
    'auth/network-request-failed': 'Sem conexão com o Firebase. Verifique a internet.',
    'auth/weak-password': 'Escolha uma senha com pelo menos 8 caracteres.',
    'auth/requires-recent-login': 'Entre novamente antes de alterar suas credenciais.',
    'permission-denied':
      'A operação foi bloqueada pelas regras do Firestore. Confira as permissões ou publique as regras da versão 0.6.0.',
    unavailable: 'Banco temporariamente indisponível. Tente novamente.',
    'failed-precondition':
      'O Firestore ainda não está configurado para esta consulta. Confira as instruções.',
  };
  return errors[e?.code] || e?.message || 'Não foi possível conectar ao Firebase.';
}
const ref = (table, id) => F.doc(fs, table, id);
const eq = (key, value) => F.where(key, '==', value);
const readDoc = async (table, id) => {
  if (!id) return null;
  const s = await F.getDocFromServer(ref(table, id));
  return s.exists() ? { ...s.data(), id: s.id } : null;
};
const queryRows = async (table, ...constraints) => {
  const s = await F.getDocsFromServer(F.query(F.collection(fs, table), ...constraints));
  return s.docs.map((d) => ({ ...d.data(), id: d.id }));
};
const merge = (...lists) =>
  [
    ...new Map(
      lists
        .flat()
        .filter(Boolean)
        .map((r) => [r.id, r]),
    ).values(),
  ].sort((a, b) => a.id.localeCompare(b.id));
function fingerprint(data) {
  return JSON.stringify(data);
}
window.cloudRevision = () => revision;
window.cloudError = cloudError;

// Carrega somente os dados permitidos para a conta.
async function load() {
  const result = emptyDB(),
    current = auth.currentUser?.uid || null;
  const profile = current ? await readDoc('usuarios', current) : null;
  const admin = profile?.papel === 'admin' && !profile.suspenso;
  const institution = profile?.papel === 'instituicao' && !profile.suspenso;
  const activeUser = profile && !profile.suspenso;
  if (admin) {
    await Promise.all(TABLES.map(async (t) => (result[t] = await queryRows(t))));
  } else {
    result.usuarios = profile ? [profile] : [];
    const hs = await queryRows('hospitais', eq('status', 'aprovado'));
    const owned = institution ? await queryRows('hospitais', eq('responsavel', current)) : [];
    result.hospitais = merge(hs, owned);
    const owners = await Promise.all(
      [...new Set(result.hospitais.map((h) => h.responsavel).filter(Boolean))].map((id) =>
        readDoc('vinculos', id),
      ),
    );
    const ownerLinks = new Map(owners.filter(Boolean).map((x) => [x.id, x]));
    // Consulta os registros por instituição.
    const perHospital = await Promise.all(
      result.hospitais.map(async (h) => {
        const own = institution && h.responsavel === current;
        const stocks = await queryRows('estoques', eq('hospital_id', h.id));
        const campaigns = own
          ? await queryRows('campanhas', eq('hospital_id', h.id))
          : h.status === 'aprovado' &&
              ownerLinks.get(h.responsavel)?.papel === 'instituicao' &&
              !ownerLinks.get(h.responsavel)?.suspenso
            ? await queryRows('campanhas', eq('hospital_id', h.id), eq('status', 'aprovado'))
            : [];
        const donations = own ? await queryRows('doacoes', eq('hospital_id', h.id)) : [];
        return { stocks, campaigns, donations };
      }),
    );
    result.estoques = merge(...perHospital.map((x) => x.stocks));
    result.campanhas = merge(
      ...perHospital.map((x) => x.campaigns),
      activeUser ? await queryRows('campanhas', eq('autor_id', current)) : [],
    );
    result.doacoes = merge(
      ...perHospital.map((x) => x.donations),
      activeUser ? await queryRows('doacoes', eq('usuario_id', current)) : [],
    );
    if (activeUser) {
      await Promise.all(
        ['interessados', 'respostas_quiz', 'notificacoes', 'denuncias', 'auditoria'].map(
          async (t) => (result[t] = await queryRows(t, eq('usuario_id', current))),
        ),
      );
    }
    // Usa apenas o papel e o estado de outras contas.
    const ids = new Set(
      [
        ...result.hospitais.map((h) => h.responsavel),
        ...result.campanhas.map((c) => c.autor_id),
        ...result.doacoes.map((r) => r.usuario_id),
      ].filter((id) => id && id !== current),
    );
    const links = await Promise.all(
      [...ids].map((id) => (ownerLinks.has(id) ? ownerLinks.get(id) : readDoc('vinculos', id))),
    );
    result.usuarios = merge(result.usuarios, links);
  }
  for (const t of TABLES) result[t] = merge(result[t]);
  need((auth.currentUser?.uid || null) === current, 'A sessão mudou. Recarregue a página.');
  return { data: result, current };
}
function install(snapshot) {
  db = snapshot.data;
  authUid = snapshot.current;
  revision = fingerprint(db);
}
async function refresh(force = false) {
  if (busy && !force) return;
  const g = ++generation;
  const snap = await load();
  if (g !== generation || (busy && !force)) return;
  const previous = revision,
    previousUser = authUid;
  install(snap);
  if (!ready || previousUser !== authUid) {
    ready = true;
    window.hemoraRender();
  } else if (previous !== revision) window.hemoraRefresh();
}
function clean(record) {
  return JSON.parse(JSON.stringify(record));
}
function linkRecord(u) {
  return { id: u.id, papel: u.papel, suspenso: !!u.suspenso, rev: u.rev || 0 };
}

// Salva as alterações em um lote.
async function commit(before, after, actor) {
  const batch = F.writeBatch(fs);
  let count = 0;
  const put = (t, id, value) => {
    batch.set(ref(t, id), clean(value));
    count++;
  };
  const del = (t, id) => {
    batch.delete(ref(t, id));
    count++;
  };
  for (const t of TABLES) {
    const old = new Map(before[t].map((x) => [x.id, x]));
    for (const raw of after[t]) {
      const prior = old.get(raw.id);
      old.delete(raw.id);
      if (JSON.stringify(prior) === JSON.stringify(raw)) continue;
      // Não altera os dados de outras contas.
      if (t === 'usuarios' && !raw.email) continue;
      const row = { ...raw, rev: (prior?.rev ?? -1) + 1 };
      put(t, row.id, row);
      if (t === 'usuarios') put('vinculos', row.id, linkRecord(row));
    }
    for (const [id, prior] of old) {
      if (t === 'usuarios' && !prior.email) continue;
      del(t, id);
      if (t === 'usuarios')
        put('vinculos', id, { ...linkRecord(prior), suspenso: true, rev: (prior.rev ?? 0) + 1 });
    }
  }
  if (count > 400)
    throw Error(
      'A operação excede o limite seguro de gravações. Divida a operação e tente novamente.',
    );
  if (count) await batch.commit();
}

// Registra a conta e cria o perfil.
async function signUp(f) {
  const email = (f.email || '').trim().toLowerCase();
  need(
    f.nome?.trim() &&
      f.nome.length <= 190 &&
      /^\S+@\S+\.\S+$/.test(email) &&
      f.senha?.length >= 8 &&
      f.consent &&
      ['doador', 'solicitante', 'instituicao'].includes(f.papel),
    'Confira o nome, o e-mail, a senha (8 caracteres) e o consentimento.',
  );
  if (f.papel === 'instituicao') {
    hospitalFields(f);
    initialStock(f);
  }
  need(!auth.currentUser, 'Saia da conta atual antes de cadastrar outra.');
  let cred,
    created = false,
    committed = false;
  try {
    cred = await A.createUserWithEmailAndPassword(auth, email, f.senha);
    created = true;
  } catch (e) {
    if (e.code !== 'auth/email-already-in-use') throw e;
    cred = await A.signInWithEmailAndPassword(auth, email, f.senha);
  }
  try {
    const existing = await readDoc('usuarios', cred.user.uid),
      tomb = await readDoc('vinculos', cred.user.uid);
    need(!existing && !tomb, 'Esta conta já existe ou foi encerrada. Use a tela de login.');
    install(await load());
    const before = structuredClone(db);
    const x = {
      id: cred.user.uid,
      nome: f.nome.trim(),
      email,
      papel: f.papel,
      sangue: TYPES.includes(f.sangue) ? f.sangue : '',
      cidade: f.cidade || '',
      telefone: '',
      nascimento: '',
      avisos: true,
      suspenso: false,
      criado: now(),
    };
    db.usuarios.push(x);
    if (x.papel === 'instituicao') x.cidade = createHospital(f, x).cidade;
    notify(x.id, 'Bem-vindo(a) ao HEMORA', 'Sua conta foi criada.');
    audit('Nova conta');
    await commit(before, db, x.id);
    committed = true;
    install(await load());
    return {
      page:
        x.papel === 'instituicao'
          ? 'gestao'
          : x.papel === 'solicitante'
            ? 'solicitacoes'
            : 'inicio',
      msg:
        x.papel === 'instituicao'
          ? 'Cadastro enviado para análise administrativa.'
          : 'Conta criada!',
    };
  } catch (e) {
    if (created && !committed) {
      try {
        await A.deleteUser(cred.user);
      } catch {}
    }
    await A.signOut(auth);
    throw e;
  }
}

// Executa as ações e atualiza os dados.
async function cloudAction(action, f, expected) {
  if (busy) throw Error('Aguarde a operação em andamento.');
  busy = true;
  ++generation;
  try {
    if (action === 'register') return await signUp(f);
    if (action === 'login') {
      const c = await A.signInWithEmailAndPassword(auth, f.email.trim().toLowerCase(), f.senha);
      const p = await readDoc('usuarios', c.user.uid);
      if (!p || p.suspenso) {
        await A.signOut(auth);
        throw Error(
          p
            ? 'Conta suspensa.'
            : 'Cadastro incompleto. Volte ao cadastro e use o mesmo e-mail e senha.',
        );
      }
      install(await load());
      return { page: 'inicio', msg: 'Bem-vindo(a) ao HEMORA!' };
    }
    if (action === 'logout') {
      await A.signOut(auth);
      install(await load());
      return { page: 'home', msg: 'Você saiu da conta.' };
    }
    const fresh = await load();
    install(fresh);
    need(
      expected === revision,
      'Os registros mudaram. Recarregue a página antes de enviar o formulário.',
    );
    const u = me();
    need(u, 'Entre com uma conta ativa.');
    if (action === 'password' || action === 'delete_account') {
      const password = action === 'password' ? f.atual : f.senha;
      await A.reauthenticateWithCredential(
        auth.currentUser,
        A.EmailAuthProvider.credential(u.email, password),
      );
      if (action === 'password') {
        need(f.nova?.length >= 8, 'Use pelo menos 8 caracteres.');
        await A.updatePassword(auth.currentUser, f.nova);
        return { msg: 'Senha alterada.' };
      }
      need(u.papel !== 'admin', 'Conta administrativa protegida.');
      need(
        !db.hospitais.some((h) => h.responsavel === u.id),
        'Transfira seus vínculos institucionais antes de excluir a conta.',
      );
      const before = structuredClone(db);
      db.campanhas = db.campanhas.filter((c) => c.autor_id !== u.id);
      for (const t of [
        'interessados',
        'doacoes',
        'respostas_quiz',
        'notificacoes',
        'denuncias',
        'auditoria',
      ])
        db[t] = db[t].filter((r) => r.usuario_id !== u.id);
      db.usuarios = db.usuarios.filter((x) => x.id !== u.id);
      await commit(before, db, u.id);
      try {
        await A.deleteUser(auth.currentUser);
      } catch (e) {
        await A.signOut(auth);
        return {
          page: 'home',
          msg: 'Dados retirados. Solicite ao administrador a remoção da credencial restante.',
        };
      }
      await A.signOut(auth);
      return { page: 'home', msg: 'Conta excluída.' };
    }
    const before = structuredClone(db);
    let result;
    try {
      result = applyAction(action, f);
      await commit(before, db, u.id);
    } catch (e) {
      db = before;
      throw e;
    }
    install(await load());
    return result;
  } finally {
    busy = false;
  }
}
window.cloudAction = cloudAction;
try {
  const base = 'https://www.gstatic.com/firebasejs/12.0.0/';
  const [core, aa, ff] = await Promise.all([
    import(base + 'firebase-app.js'),
    import(base + 'firebase-auth.js'),
    import(base + 'firebase-firestore.js'),
  ]);
  A = aa;
  F = ff;
  const app = core.initializeApp(config);
  auth = A.getAuth(app);
  fs = F.getFirestore(app);
  await A.setPersistence(auth, A.browserSessionPersistence);
  await auth.authStateReady();
  await refresh(true);
  A.onAuthStateChanged(auth, () => {
    if (!busy) refresh().catch(fail);
  });
  // Atualiza os dados a cada 30 segundos.
  setInterval(() => {
    if (!document.hidden && ready && !busy)
      refresh().catch((e) => console.warn('Sincronização', e));
  }, 30000);
  window.addEventListener('focus', () => {
    if (ready && !busy) refresh().catch((e) => console.warn('Sincronização', e));
  });
} catch (e) {
  fail(e);
}
