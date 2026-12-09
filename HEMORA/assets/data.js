'use strict';
// Regras do sistema. O Firestore também verifica as permissões.
const TYPES = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

const today = () => new Date().toLocaleDateString('sv-SE');
const now = () => new Date().toISOString();
const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) =>
    x.toString(16).padStart(2, '0'),
  ).join('');

// Coleções usadas pelo sistema.
const TABLES = [
  'usuarios',
  'hospitais',
  'estoques',
  'campanhas',
  'interessados',
  'doacoes',
  'respostas_quiz',
  'notificacoes',
  'denuncias',
  'auditoria',
];
const emptyDB = () => Object.fromEntries(TABLES.map((t) => [t, []]));
let db = emptyDB(),
  authUid = null;
const save = () => {};
const one = (t, id) => (id == null ? undefined : db[t].find((r) => r.id === id));
const add = (t, r) => db[t].push({ id: uid(), ...r });
const me = () => {
  const u = one('usuarios', authUid);
  return u && u.email && !u.suspenso ? u : undefined;
};

// Níveis dos estoques de sangue.
const STOCK_LEVELS = ['critico', 'baixo', 'adequado', 'desconhecido'];
const stockFor = (h, t) => db.estoques.find((s) => s.hospital_id === h.id && s.sangue === t);
function effectiveLevel(st) {
  const age = Date.now() - Date.parse(st?.atualizado);
  return st &&
    STOCK_LEVELS.includes(st.nivel) &&
    Number.isFinite(age) &&
    age >= 0 &&
    age < 172800000
    ? st.nivel
    : 'desconhecido';
}
function initialStock(f) {
  return TYPES.map((t) => {
    const nivel = f['nivel_' + t] || 'desconhecido';
    need(STOCK_LEVELS.includes(nivel), 'Selecione um nível válido para ' + t);
    return { sangue: t, nivel };
  });
}
function hospitalFields(f) {
  const nome = (f.inst_nome || '').trim(),
    cidade = (f.inst_cidade || '').trim(),
    endereco = (f.inst_endereco || '').trim();
  need(nome && cidade && endereco, 'Preencha o nome, a cidade e o endereço da instituição.');
  need(
    [
      nome,
      cidade,
      endereco,
      f.inst_telefone || '',
      f.inst_horario || '',
      f.inst_descricao || '',
    ].every((v) => v.length <= 1900),
    'Dados da instituição muito longos.',
  );
  need(
    ['Hemocentro', 'Hospital', 'Banco de sangue', 'Serviço de hemoterapia'].includes(f.inst_tipo),
    'Selecione o tipo de instituição.',
  );
  return {
    nome,
    cidade,
    endereco,
    tipo: f.inst_tipo,
    telefone: f.inst_telefone || '',
    horario: f.inst_horario || '',
    descricao: f.inst_descricao || '',
  };
}
function createHospital(f, u) {
  const fields = hospitalFields(f),
    stocks = initialStock(f);
  need(
    !db.hospitais.some(
      (h) =>
        h.nome.toLowerCase() === fields.nome.toLowerCase() &&
        h.cidade.toLowerCase() === fields.cidade.toLowerCase() &&
        h.endereco.toLowerCase() === fields.endereco.toLowerCase(),
    ),
    'Já existe uma instituição com esse nome e endereço.',
  );
  const record = {
    id: uid(),
    ...fields,
    responsavel: u.papel === 'instituicao' ? u.id : null,
    status: 'pendente',
    criado: now(),
  };
  db.hospitais.push(record);
  for (const st of stocks)
    add('estoques', {
      id: record.id + '_' + st.sangue,
      ...st,
      hospital_id: record.id,
      atualizado: now(),
    });
  db.usuarios
    .filter((x) => x.papel === 'admin')
    .forEach((x) => notify(x.id, 'Nova instituição', record.nome + ' aguarda verificação.'));
  return record;
}

// Permissões das instituições e contas.
const approved = () =>
  db.hospitais
    .filter((h) => h.status === 'aprovado')
    .slice()
    .reverse()
    .sort((a, b) =>
      (b.aprovado_em || b.criado || '').localeCompare(a.aprovado_em || a.criado || ''),
    );
const responsible = (h) => {
  const u = one('usuarios', h?.responsavel);
  return u?.papel === 'instituicao' && !u.suspenso ? u : undefined;
};
const operational = (h) => !!(h?.status === 'aprovado' && responsible(h));
const eligibleHospitals = () => approved().filter(operational);
const ownsHospital = (h, u = me()) =>
  !!(h && u?.papel === 'instituicao' && h.responsavel === u.id && !u.suspenso);
const canEditHospital = (h, u = me()) => !!(h && u && (u.papel === 'admin' || ownsHospital(h, u)));
const canStock = (h, u = me()) => ownsHospital(h, u);
const canDonate = (u) => !u?.suspenso && ['doador', 'solicitante'].includes(u?.papel);
const canCreateCampaign = (u) => !u?.suspenso && ['solicitante', 'instituicao'].includes(u?.papel);
const pendingCampaign = (c) => ['pendente', 'validada', 'suspenso'].includes(c.status);
const canConfirmDonation = (r, u = me()) =>
  !!(
    r &&
    r.status === 'pendente' &&
    u?.id !== r.usuario_id &&
    ownsHospital(one('hospitais', r.hospital_id), u) &&
    operational(one('hospitais', r.hospital_id)) &&
    canDonate(one('usuarios', r.usuario_id))
  );

// Suspende campanhas ligadas à instituição.
function suspendCampaigns(h, reason) {
  for (const c of db.campanhas.filter(
    (c) => c.hospital_id === h.id && ['pendente', 'validada', 'aprovado'].includes(c.status),
  )) {
    c.status = 'suspenso';
    c.revisoes ??= [];
    c.revisoes.push({
      papel: me()?.papel || 'sistema',
      decisao: 'Suspensa para nova análise',
      motivo: reason,
      data: now(),
    });
    if (c.autor_id) notify(c.autor_id, 'Campanha suspensa', c.titulo + ' — ' + reason);
  }
}
function suspendHospital(h, reason, status = 'suspenso') {
  h.status = status;
  h.motivo = reason;
  suspendCampaigns(h, reason);
}
function retirePersonalCampaign(c) {
  c.status = 'encerrado';
  c.titulo = 'Campanha pessoal encerrada';
  c.descricao = 'Informações retiradas a pedido do responsável pela publicação.';
  c.paciente = '';
  c.situacao = '';
  c.faixa_etaria = '';
  c.imagem = '';
  c.autorizacao_paciente = false;
  c.revisoes = [
    {
      decisao: 'Encerrada por exclusão da conta',
      motivo: 'Dados do beneficiário retirados',
      data: now(),
    },
  ];
}

// Tipos de campanha e dados do beneficiário.
const campaignTypes = { institucional: 'Institucional', paciente: 'Para uma pessoa' };
const ageGroups = {
  crianca: 'Criança',
  adolescente: 'Adolescente',
  adulto: 'Adulto',
  idoso: 'Pessoa idosa',
  reservado: 'Não informado',
};
const canPublishCampaign = (c) =>
  !!(
    c &&
    ownsHospital(one('hospitais', c.hospital_id)) &&
    operational(one('hospitais', c.hospital_id)) &&
    (c.tipo === 'institucional'
      ? one('usuarios', c.autor_id)?.papel === 'instituicao' &&
        !one('usuarios', c.autor_id)?.suspenso
      : canCreateCampaign(one('usuarios', c.autor_id)) &&
        !one('usuarios', c.autor_id)?.suspenso &&
        c.autorizacao_paciente)
  );
function checkCampaignType(f, u) {
  need(Object.hasOwn(campaignTypes, f.tipo), 'Selecione uma finalidade válida.');
  need(
    f.tipo !== 'institucional' || u.papel === 'instituicao',
    'Somente a própria instituição pode criar campanhas institucionais.',
  );
}
const canSeeCampaign = (c) =>
  !!(
    c &&
    (active().some((x) => x.id === c.id) ||
      (me() && (c.autor_id === me().id || canReviewCampaign(c))))
  );
const validCampaignImage = (v) =>
  typeof v === 'string' &&
  v.length <= 240000 &&
  /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v);
function campaignFields(f) {
  const tipo = f.tipo,
    titulo = (f.titulo || '').trim(),
    descricao = (f.descricao || '').trim();
  need(
    Object.hasOwn(campaignTypes, tipo) &&
      titulo &&
      titulo.length <= 190 &&
      descricao &&
      descricao.length <= 4000,
    'Preencha o título, o tipo e a história da campanha.',
  );
  need(TYPES.includes(f.sangue) || f.sangue === 'todos', 'Selecione o tipo sanguíneo solicitado.');
  need(f.consent, 'Confirme a autorização para publicação.');
  const imagem = f.imagem || '';
  need(!imagem || validCampaignImage(imagem), 'Imagem inválida ou acima do limite.');
  if (tipo === 'paciente') {
    const paciente = (f.paciente || '').trim(),
      situacao = (f.situacao || '').trim();
    need(
      paciente &&
        paciente.length <= 120 &&
        Object.hasOwn(ageGroups, f.faixa_etaria) &&
        situacao &&
        situacao.length <= 600 &&
        f.autorizacao_paciente,
      'Informe a identificação autorizada, a faixa etária e a situação, e confirme a autorização do paciente ou responsável.',
    );
    return {
      tipo,
      titulo,
      descricao,
      sangue: f.sangue,
      paciente,
      faixa_etaria: f.faixa_etaria,
      situacao,
      imagem,
      autorizacao_paciente: true,
    };
  }
  return {
    tipo,
    titulo,
    descricao,
    sangue: f.sangue,
    paciente: '',
    faixa_etaria: '',
    situacao: '',
    imagem,
    autorizacao_paciente: false,
  };
}
// Verifica quem pode cancelar uma campanha.
function canCancelCampaign(c, u = me()) {
  if (
    !c ||
    !u ||
    !u.id ||
    !['pendente', 'validada', 'aprovado', 'rejeitado', 'suspenso'].includes(c.status)
  )
    return false;
  if (u.papel === 'solicitante') return c.autor_id === u.id;
  if (u.papel === 'instituicao') {
    const h = one('hospitais', c.hospital_id);
    return ownsHospital(h, u);
  }
  return false;
}
const canReviewCampaign = (c) =>
  !!(c && me() && (me().papel === 'admin' || ownsHospital(one('hospitais', c.hospital_id))));
const active = () =>
  db.campanhas
    .filter(
      (c) =>
        c.status === 'aprovado' &&
        canCreateCampaign(one('usuarios', c.autor_id)) &&
        c.prazo >= today() &&
        operational(one('hospitais', c.hospital_id)),
    )
    .slice()
    .reverse()
    .sort((a, b) => (b.publicado || b.criado || '').localeCompare(a.publicado || a.criado || ''));
const access = (h) =>
  !!(
    me() &&
    h?.status === 'aprovado' &&
    (me().papel === 'admin' || (me().papel === 'instituicao' && h.responsavel === me().id))
  );
function notify(id, titulo, mensagem, optional = false) {
  const u = one('usuarios', id);
  if (u && id === authUid && (!optional || u.avisos))
    add('notificacoes', {
      usuario_id: id,
      titulo,
      mensagem,
      categoria: optional ? 'alerta' : 'operacional',
      lida: false,
      criado: now(),
    });
}
function audit(acao) {
  if (me()) add('auditoria', { usuario_id: me().id, acao: acao.split(':')[0], criado: now() });
}
function need(v, msg = 'Confira os campos e as permissões.') {
  if (!v) throw Error(msg);
}
function role(...rs) {
  need(
    me() && (!rs.length || rs.includes(me().papel)),
    'Você não possui permissão para esta ação.',
  );
}

// Valida e executa as ações solicitadas.
function applyAction(a, f) {
  const id = f.id,
    u = me(),
    h = one('hospitais', f.hospital),
    c = one('campanhas', id),
    r = one('doacoes', id);
  let page = '',
    msg = 'Alterações salvas.';
  const validDate = (v) =>
    /^\d{4}-\d{2}-\d{2}$/.test(v || '') &&
    !isNaN(Date.parse(v)) &&
    new Date(v).toISOString().slice(0, 10) === v;
  switch (a) {
    case 'profile':
      role();
      need(
        f.nome &&
          (!f.sangue || TYPES.includes(f.sangue)) &&
          (!f.nascimento || (validDate(f.nascimento) && f.nascimento <= today())),
      );
      Object.assign(u, {
        nome: f.nome,
        sangue: f.sangue,
        cidade: f.cidade,
        telefone: f.telefone,
        nascimento: f.nascimento,
        avisos: !!f.avisos,
      });
      break;
    case 'interest':
      role('doador', 'solicitante');
      need(
        active().some((x) => x.id === id),
        'Campanha indisponível.',
      );
      if (db.interessados.some((x) => x.usuario_id === u.id && x.campanha_id === id)) {
        db.interessados = db.interessados.filter(
          (x) => !(x.usuario_id === u.id && x.campanha_id === id),
        );
        msg = 'Interesse removido.';
      } else {
        add('interessados', { id: u.id + '_' + id, usuario_id: u.id, campanha_id: id });
        msg = 'Interesse registrado!';
      }
      break;
    case 'campaign':
      role('solicitante', 'instituicao');
      need(
        operational(h) &&
          (u.papel !== 'instituicao' || access(h)) &&
          validDate(f.prazo) &&
          f.prazo >= today(),
        'Selecione uma instituição autorizada e um prazo válido.',
      );
      {
        checkCampaignType(f, u);
        const fields = campaignFields(f);
        const record = {
          id: uid(),
          autor_id: u.id,
          hospital_id: h.id,
          ...fields,
          prazo: f.prazo,
          status: 'pendente',
          criado: now(),
          revisoes: [],
        };
        db.campanhas.push(record);
        if (h.responsavel && one('usuarios', h.responsavel)?.papel === 'instituicao')
          notify(
            h.responsavel,
            'Nova solicitação de doação',
            record.titulo + ' aguarda aprovação da instituição.',
          );
        else
          db.usuarios
            .filter((x) => x.papel === 'admin')
            .forEach((x) =>
              notify(
                x.id,
                'Instituição sem responsável',
                h.nome +
                  ' recebeu uma solicitação. Vincule uma conta institucional em Gestão para permitir a análise.',
              ),
            );
        audit('Solicitação enviada: ' + record.titulo);
        page = 'solicitacoes';
        msg = 'Solicitação enviada à instituição responsável.';
        break;
      }
    case 'campaign_edit': {
      role('solicitante', 'instituicao');
      need(
        c &&
          c.autor_id === u.id &&
          ['pendente', 'validada', 'rejeitado', 'suspenso'].includes(c.status),
        'Apenas o autor pode editar pedidos ainda não publicados.',
      );
      const inst = one('hospitais', f.hospital || c.hospital_id);
      need(
        !c.publicado || inst?.id === c.hospital_id,
        'Uma campanha já publicada não pode trocar de instituição. Encerre-a e crie uma nova.',
      );
      need(
        operational(inst) &&
          (u.papel !== 'instituicao' || access(inst)) &&
          validDate(f.prazo) &&
          f.prazo >= today(),
        'Confira a instituição e o prazo.',
      );
      checkCampaignType(f, u);
      const fields = campaignFields({
        ...f,
        imagem: f.remover_imagem ? '' : f.imagem || c.imagem || '',
      });
      Object.assign(c, fields, {
        hospital_id: inst.id,
        prazo: f.prazo,
        status: 'pendente',
        atualizado: now(),
      });
      c.revisoes ??= [];
      c.revisoes.push({
        papel: u.papel,
        usuario_id: u.id,
        decisao: 'Pedido atualizado e reenviado',
        motivo: '',
        data: now(),
      });
      if (inst.responsavel)
        notify(inst.responsavel, 'Solicitação atualizada', c.titulo + ' aguarda nova análise.');
      audit('Solicitação atualizada: ' + c.titulo);
      page = 'solicitacoes';
      msg = 'Alterações enviadas para análise.';
      break;
    }
    case 'campaign_status': {
      role();
      need(c, 'Solicitação não encontrada.');
      const target = f.status;
      const institution = one('hospitais', c.hospital_id);
      let label;
      if (target === 'encerrado') {
        need(canCancelCampaign(c, u), 'Você não possui permissão para cancelar esta campanha.');
        label =
          pendingCampaign(c) || c.status === 'rejeitado'
            ? 'Solicitação cancelada'
            : 'Campanha encerrada';
      } else if (target === 'aprovado') {
        need(
          canPublishCampaign(c) && pendingCampaign(c),
          'Somente a instituição responsável pode aprovar e publicar esta campanha.',
        );
        need(f.verificado, 'Confirme a verificação da solicitação e as autorizações.');
        need(c.prazo >= today(), 'O prazo desta solicitação expirou.');
        label = 'Aprovada e publicada pela instituição';
        c.publicado = now();
        c.revisoes = [];
      } else if (target === 'rejeitado') {
        need(canReviewCampaign(c) && pendingCampaign(c), 'Você não pode recusar esta solicitação.');
        need((f.motivo || '').trim() && f.motivo.length <= 500, 'Informe o motivo da recusa.');
        label = 'Não aprovada';
      } else if (target === 'moderado') {
        need(
          canReviewCampaign(c) && c.status === 'aprovado',
          'Você não pode retirar esta campanha.',
        );
        need((f.motivo || '').trim() && f.motivo.length <= 500, 'Informe o motivo da retirada.');
        label = 'Retirada por moderação';
      } else throw Error('Decisão inválida.');
      c.status = target;
      c.revisoes ??= [];
      c.revisoes.push({
        papel: u.papel,
        usuario_id: u.id,
        decisao: label,
        motivo: f.motivo || '',
        data: now(),
      });
      if (c.autor_id)
        notify(
          c.autor_id,
          'Solicitação atualizada',
          c.titulo + ' — ' + label + (f.motivo ? '. ' + f.motivo : ''),
        );
      if (
        target === 'encerrado' &&
        institution?.responsavel &&
        institution.responsavel !== u.id &&
        institution.responsavel !== c.autor_id
      )
        notify(institution.responsavel, 'Campanha encerrada', c.titulo + ' — ' + label);
      if (target === 'aprovado')
        db.usuarios
          .filter(
            (x) =>
              x.papel === 'doador' &&
              x.cidade &&
              x.cidade.toLowerCase() === institution.cidade.toLowerCase() &&
              (!x.sangue || c.sangue === 'todos' || x.sangue === c.sangue),
          )
          .forEach((x) =>
            notify(x.id, 'Nova campanha de doação', c.titulo + ' — ' + institution.nome, true),
          );
      audit('Solicitação: ' + c.titulo + ' — ' + label);
      msg = label + '.';
      break;
    }
    case 'hospital':
      role('instituicao', 'admin');
      {
        const record = createHospital(f, u);
        audit('Instituição cadastrada: ' + record.nome);
        msg = 'Instituição enviada para verificação.';
        break;
      }
    case 'hospital_status':
      role('admin');
      {
        const x = one('hospitais', id);
        need(x && ['aprovado', 'rejeitado', 'suspenso'].includes(f.status));
        need(x.status !== f.status, 'A instituição já está nessa situação.');
        if (f.status === 'aprovado') {
          need(responsible(x), 'Vincule um responsável institucional ativo antes de aprovar.');
          need(
            x.status === 'pendente' || x.status === 'suspenso',
            'O responsável deve corrigir e reenviar o cadastro rejeitado.',
          );
          x.status = 'aprovado';
          x.aprovado_em = now();
          x.motivo = '';
          x.verificado = { nome: x.nome, cidade: x.cidade, endereco: x.endereco, tipo: x.tipo };
        } else {
          need(
            f.status !== 'suspenso' || x.status === 'aprovado',
            'Somente instituições aprovadas podem ser suspensas por esta operação.',
          );
          need((f.motivo || '').trim() && f.motivo.length <= 500, 'Informe a justificativa.');
          suspendHospital(x, f.motivo.trim(), f.status);
        }
        if (x.responsavel)
          notify(
            x.responsavel,
            'Cadastro institucional',
            x.nome +
              ' — ' +
              (f.status === 'aprovado'
                ? 'Cadastro aprovado. Campanhas suspensas exigem nova análise.'
                : f.status + ': ' + x.motivo),
          );
        audit('Instituição: ' + x.nome + ' — ' + f.status);
        break;
      }
    case 'hospital_owner': {
      role('admin');
      const x = one('hospitais', id),
        owner = one('usuarios', f.responsavel);
      need(
        x && owner?.papel === 'instituicao' && !owner.suspenso,
        'Selecione uma conta institucional válida.',
      );
      const oldOwner = x.responsavel;
      if (oldOwner !== owner.id && x.status === 'aprovado') {
        suspendHospital(x, 'Responsável institucional alterado.', 'pendente');
        if (oldOwner) notify(oldOwner, 'Vínculo encerrado', x.nome + ' foi transferida.');
      }
      x.responsavel = owner.id;
      for (const sample of db.campanhas.filter(
        (c) => c.id === 'c1' && c.hospital_id === x.id && c.tipo === 'institucional' && !c.autor_id,
      )) {
        sample.autor_id = owner.id;
        sample.status = 'suspenso';
      }
      notify(owner.id, 'Vínculo institucional', x.nome + ' foi vinculada à sua conta.');
      const pending = db.campanhas.filter(
        (c) => c.hospital_id === x.id && pendingCampaign(c),
      ).length;
      if (pending)
        notify(
          owner.id,
          'Solicitações aguardando análise',
          x.nome + ' possui ' + pending + ' solicitação(ões) pendente(s).',
        );
      audit('Responsável institucional atualizado: ' + x.nome);
      break;
    }
    case 'hospital_edit':
      role('admin', 'instituicao');
      {
        const x = one('hospitais', id);
        need(canEditHospital(x), 'Você não pode editar esta instituição.');
        const fields = hospitalFields(f);
        need(
          !db.hospitais.some(
            (h) =>
              h.id !== id &&
              h.nome.toLowerCase() === fields.nome.toLowerCase() &&
              h.cidade.toLowerCase() === fields.cidade.toLowerCase() &&
              h.endereco.toLowerCase() === fields.endereco.toLowerCase(),
          ),
          'Já existe uma instituição com esse nome e endereço.',
        );
        const critical = ['nome', 'cidade', 'endereco', 'tipo'].some(
          (k) => (x[k] || '') !== (fields[k] || ''),
        );
        if (x.status === 'aprovado' && critical) {
          x.verificado ??= { nome: x.nome, cidade: x.cidade, endereco: x.endereco, tipo: x.tipo };
          suspendHospital(
            x,
            'Dados de identificação alterados; nova verificação necessária.',
            'pendente',
          );
        }
        Object.assign(x, fields);
        if (x.status === 'rejeitado' && ownsHospital(x, u)) {
          x.status = 'pendente';
          x.motivo = 'Cadastro corrigido e reenviado.';
        }
        if (x.status === 'pendente')
          db.usuarios
            .filter((y) => y.papel === 'admin')
            .forEach((y) =>
              notify(y.id, 'Cadastro para verificação', x.nome + ' aguarda análise.'),
            );
        audit('Cadastro institucional atualizado: ' + x.nome);
        break;
      }
    case 'stock_all':
      role('admin', 'instituicao');
      {
        const x = one('hospitais', id);
        need(canStock(x), 'Você não pode atualizar este estoque.');
        need(
          TYPES.every((t) => STOCK_LEVELS.includes(f['nivel_' + t])),
          'Preencha os oito tipos sanguíneos.',
        );
        const values = initialStock(f);
        for (const v of values) {
          const old = stockFor(x, v.sangue),
            before = effectiveLevel(old);
          const record = { ...v, hospital_id: id, atualizado: now() };
          if (old) Object.assign(old, record);
          else add('estoques', { id: id + '_' + v.sangue, ...record });
          if (x.status === 'aprovado' && v.nivel === 'critico' && before !== 'critico')
            db.usuarios
              .filter(
                (y) =>
                  y.cidade &&
                  y.cidade.toLowerCase() === x.cidade.toLowerCase() &&
                  (!y.sangue || y.sangue === v.sangue),
              )
              .forEach((y) =>
                notify(
                  y.id,
                  'Estoque em alerta',
                  x.nome + ' registrou necessidade de ' + v.sangue + '.',
                  true,
                ),
              );
        }
        audit('Estoques atualizados: ' + x.nome);
        msg = 'Os oito estoques foram atualizados.';
        break;
      }
    case 'stock':
      role('admin', 'instituicao');
      {
        let x = one('hospitais', id);
        need(
          canStock(x) &&
            TYPES.includes(f.sangue) &&
            ['critico', 'baixo', 'adequado', 'desconhecido'].includes(f.nivel),
        );
        let st = db.estoques.find((s) => s.hospital_id === id && s.sangue === f.sangue);
        let v = { hospital_id: id, sangue: f.sangue, nivel: f.nivel, atualizado: now() };
        if (st) Object.assign(st, v);
        else add('estoques', { id: id + '_' + f.sangue, ...v });
        if (operational(x) && f.nivel === 'critico')
          db.usuarios
            .filter(
              (y) =>
                y.cidade &&
                y.cidade.toLowerCase() === x.cidade.toLowerCase() &&
                (!y.sangue || y.sangue === f.sangue),
            )
            .forEach((y) =>
              notify(
                y.id,
                'Estoque em alerta',
                x.nome + ' registrou necessidade de ' + f.sangue + '.',
                true,
              ),
            );
        audit('Estoque atualizado');
        break;
      }
    case 'donation': {
      role('doador', 'solicitante');
      need(
        operational(h) && validDate(f.data) && f.data <= today(),
        'Instituição ou data inválida.',
      );
      need(
        !db.doacoes.some(
          (x) =>
            x.usuario_id === u.id &&
            x.hospital_id === h.id &&
            x.data === f.data &&
            x.status !== 'rejeitada',
        ),
        'Registro já existente.',
      );
      let campaign = null;
      if (f.campanha) {
        campaign = one('campanhas', f.campanha);
        need(
          campaign &&
            active().some((x) => x.id === campaign.id) &&
            campaign.hospital_id === h.id &&
            f.data >= new Date(campaign.publicado || campaign.criado).toLocaleDateString('sv-SE') &&
            f.data <= campaign.prazo,
          'Selecione uma campanha ativa da mesma instituição e uma data dentro do período.',
        );
      }
      db.doacoes = db.doacoes.filter(
        (x) =>
          !(
            x.usuario_id === u.id &&
            x.hospital_id === h.id &&
            x.data === f.data &&
            x.status === 'rejeitada'
          ),
      );
      add('doacoes', {
        id: u.id + '_' + h.id + '_' + f.data,
        usuario_id: u.id,
        nome_doador: u.nome,
        hospital_id: h.id,
        campanha_id: campaign?.id || null,
        data: f.data,
        status: 'pendente',
        criado: now(),
      });
      notify(h.responsavel, 'Registro de doação', 'Há um novo registro aguardando confirmação.');
      msg = 'Registro enviado para confirmação institucional.';
      break;
    }
    case 'donation_status': {
      role('instituicao');
      need(
        canConfirmDonation(r, u) && ['confirmada', 'rejeitada'].includes(f.status),
        'Somente o responsável institucional pode validar doações de terceiros.',
      );
      r.status = f.status;
      r.validado_por = u.id;
      r.validado_em = now();
      notify(r.usuario_id, 'Registro de doação', 'Sua solicitação foi ' + f.status + '.');
      audit('Doação: ' + f.status);
      break;
    }
    case 'account_status': {
      role('admin');
      const x = one('usuarios', id);
      need(
        x &&
          x.papel !== 'admin' &&
          ['suspenso', 'ativo'].includes(f.status) &&
          String(f.motivo || '').trim() &&
          f.motivo.length <= 500,
        'Informe uma conta e justificativa válidas.',
      );
      need(!!x.suspenso !== (f.status === 'suspenso'), 'Conta já está nessa situação.');
      x.suspenso = f.status === 'suspenso';
      x.motivo_suspensao = f.motivo;
      if (x.suspenso) {
        for (const inst of db.hospitais.filter((h) => h.responsavel === x.id))
          suspendHospital(
            inst,
            'Responsável suspenso.',
            inst.status === 'rejeitado'
              ? 'rejeitado'
              : inst.status === 'pendente'
                ? 'pendente'
                : 'suspenso',
          );
        for (const camp of db.campanhas.filter(
          (c) => c.autor_id === x.id && ['aprovado', 'pendente', 'validada'].includes(c.status),
        )) {
          camp.status = 'suspenso';
          camp.revisoes ??= [];
          camp.revisoes.push({ decisao: 'Suspensa', motivo: 'Conta autora suspensa', data: now() });
        }
      }
      notify(x.id, 'Situação da conta', f.status + ' — ' + f.motivo);
      audit('Situação da conta alterada: ' + x.id + ' — ' + f.status);
      break;
    }
    case 'read_notifications':
      role();
      u.notificacoes_vistas_em = now();
      // Um único marcador de leitura evita gravar cada aviso separadamente.
      msg = 'Todas as notificações foram marcadas como lidas.';
      break;
    case 'report':
      role();
      need(c && active().some((x) => x.id === id) && f.motivo && f.motivo.length <= 500);
      add('denuncias', { usuario_id: u.id, campanha_id: id, motivo: f.motivo, status: 'pendente' });
      msg = 'Denúncia enviada.';
      break;
    case 'resolve':
      role('admin');
      need(one('denuncias', id));
      one('denuncias', id).status = 'resolvida';
      audit('Denúncia analisada');
      break;
    case 'quiz':
      role();
      {
        let pontos = ['b', 'a', 'b'].filter((x, i) => f['q' + (i + 1)] === x).length;
        add('respostas_quiz', { usuario_id: u.id, pontos, criado: now() });
        msg = 'Você acertou ' + pontos + ' de 3. Confira as explicações.';
        break;
      }
    default:
      throw Error('Ação desconhecida.');
  }
  save();
  return { page, msg };
}

// Gera avisos a partir dos registros disponíveis.
function userNotes(u = me()) {
  if (!u) return [];
  const rows = db.notificacoes.filter((n) => n.usuario_id === u.id).map((n) => ({
    ...n,
    lida: !!n.lida || (!!n.criado && n.criado <= (u.notificacoes_vistas_em || '')),
  }));
  const emit = (id, titulo, mensagem, criado) => {
    if (!criado) return;
    rows.push({ id, titulo, mensagem, criado, lida: criado <= (u.notificacoes_vistas_em || '') });
  };
  for (const h of db.hospitais) {
    if (h.responsavel === u.id && h.status !== 'pendente')
      emit(
        'hospital:' + h.id,
        'Cadastro institucional',
        h.nome + ' — ' + h.status,
        h.aprovado_em || h.criado,
      );
    if (u.papel === 'admin' && h.status === 'pendente')
      emit('hospital:' + h.id, 'Instituição em análise', h.nome, h.criado);
  }
  for (const c of db.campanhas) {
    const h = one('hospitais', c.hospital_id);
    const last = c.revisoes?.at(-1);
    if (c.autor_id === u.id && last)
      emit('campaign:' + c.id, 'Situação da campanha', c.titulo + ' — ' + last.decisao, last.data);
    if (ownsHospital(h, u) && pendingCampaign(c) && c.autor_id !== u.id)
      emit(
        'request:' + c.id,
        'Solicitação de doação',
        c.titulo + ' aguarda análise.',
        c.atualizado || c.criado,
      );
    if (
      u.papel === 'doador' &&
      u.avisos &&
      c.status === 'aprovado' &&
      active().some((x) => x.id === c.id) &&
      h?.cidade?.toLowerCase() === u.cidade?.toLowerCase() &&
      (!u.sangue || c.sangue === u.sangue || c.sangue === 'todos')
    )
      emit('public:' + c.id, 'Campanha de doação', c.titulo, c.publicado || c.criado);
  }
  for (const r of db.doacoes) {
    if (r.usuario_id === u.id && r.status !== 'pendente')
      emit('donation:' + r.id, 'Registro de doação', 'Seu registro foi ' + r.status, r.validado_em);
    if (ownsHospital(one('hospitais', r.hospital_id), u) && r.status === 'pendente')
      emit(
        'pending:' + r.id,
        'Registro de doação',
        'Há um registro aguardando confirmação.',
        r.criado,
      );
  }
  if (u.avisos && u.cidade)
    for (const st of db.estoques) {
      const h = one('hospitais', st.hospital_id);
      if (
        h?.status === 'aprovado' &&
        h.cidade.toLowerCase() === u.cidade.toLowerCase() &&
        effectiveLevel(st) === 'critico' &&
        (!u.sangue || u.sangue === st.sangue)
      )
        emit('stock:' + st.id, 'Estoque crítico', h.nome + ' — ' + st.sangue, st.atualizado);
    }
  return rows.sort((a, b) => (b.criado || '').localeCompare(a.criado || ''));
}
