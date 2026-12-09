'use strict';
const page = document.body.dataset.page,
  root = document.querySelector('#app');

// Formatação e componentes da interface.
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icon = (n) =>
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" ` +
  `stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[n] || ICONS.heart}"/></svg>`;
const url = (p) => (p === 'home' ? 'index' : p) + '.html';
const link = (p, t, i = 'arrow', cl = 'btn') =>
  `<a class="${cl}" href="${url(p)}">${icon(i)}${esc(t)}</a>`;
const title = (t, s = '') => `<div class="heading"><h1>${esc(t)}</h1><p>${esc(s)}</p></div>`;
const panel = (s, cl = '') => `<section class="panel ${cl}">${s}</section>`;
const form = (a, body, t, id = '', cl = 'btn') =>
  `<form data-action="${a}"><input type="hidden" name="id" value="${esc(id)}">${body}<button class="${cl}" type="submit">${esc(t)}</button></form>`;
const input = (n, l, v = '', type = 'text', req = true) =>
  `<label>${esc(l)}` +
  `<input name="${n}` +
  `" type="${type}` +
  `" value="${esc(v)}` +
  `" ${req ? 'required' : ''}` +
  ` maxlength="190" ${type === 'password' ? 'autocomplete="off"' : ''}></label>`;
const select = (n, l, opts, v = '') =>
  `<label>${esc(l)}` +
  `<select name="${n}` +
  `" required>${Object.entries(opts)
    .map(([k, x]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(x)}</option>`)
    .join('')}</select></label>`;
const check = (n, l, on = false, req = false) =>
  `<label class="checkline"><input type="checkbox" name="${n}" ${on ? 'checked' : ''} ${req ? 'required' : ''}>${esc(l)}</label>`;
const blood = (v = '', optional = false) =>
  select(
    'sangue',
    'Tipo sanguíneo',
    {
      ...(optional ? { '': 'Prefiro não informar' } : {}),
      ...Object.fromEntries(TYPES.map((t) => [t, t])),
    },
    v,
  ).replace(optional ? ' required' : '__never__', '');
const hospitals = (only = false, selected = '') =>
  select(
    'hospital',
    'Instituição',
    {
      '': 'Selecione uma instituição',
      ...Object.fromEntries(
        eligibleHospitals()
          .filter((h) => !only || ownsHospital(h))
          .map((h) => [h.id, h.nome]),
      ),
    },
    selected,
  );
const action = (a, id, status, label) =>
  form(
    a,
    `<input type="hidden" name="status" value="${esc(status)}">`,
    label,
    id,
    'btn small outline',
  );
const decisionForm = (a, id, target, label) =>
  `<details><summary>${esc(label)}` +
  `</summary>${form(
    a,
    `<input type="hidden" name="status" value="${esc(target)}"><label>Justificativa<textarea name="motivo" required maxlength="500"></textarea></label>`,
    label,
    id,
    'btn small outline',
  )}</details>`;
const datebr = (d) => (d ? d.slice(0, 10).split('-').reverse().join('/') : '—');
const levels = {
  critico: 'Crítico',
  baixo: 'Baixo',
  adequado: 'Adequado',
  desconhecido: 'Sem informação',
};
const status = (s) =>
  ({
    aprovado: 'Aprovado',
    pendente: 'Aguardando análise',
    validada: 'Validada pela instituição',
    rejeitado: 'Não aprovada',
    suspenso: 'Suspensa — requer reavaliação',
    encerrado: 'Encerrado',
    confirmada: 'Confirmada',
    rejeitada: 'Rejeitada',
    resolvida: 'Resolvida',
  })[s] || s;
const nav = {
  inicio: ['Início', 'home'],
  perfil: ['Meu perfil', 'user'],
  estoques: ['Estoques', 'chart'],
  campanhas: ['Campanhas', 'heart'],
  mapa: ['Mapa de doação', 'map'],
  historico: ['Minha jornada', 'clock'],
  carteira: ['Carteirinha', 'card'],
  educacao: ['Aprenda', 'book'],
  quiz: ['Quiz educativo', 'star'],
  notificacoes: ['Notificações', 'bell'],
  config: ['Configurações', 'gear'],
};
const roleNames = {
  doador: 'Doador',
  solicitante: 'Solicitante de campanha',
  instituicao: 'Instituição',
  admin: 'Administrador',
};
const brand = (p) =>
  `<a href="${url(p)}" class="brand"><img src="assets/logo.svg" alt=""><div>HEMORA<small>Toda vida merece um amanhã.</small></div></a>`;
const stockgrid = (h) =>
  `<div class="stock-grid">${TYPES.map((t) => {
    const st = db.estoques.find((s) => s.hospital_id === h.id && s.sangue === t);
    const l = effectiveLevel(st);
    return (
      `<div class="stock ${l}` +
      `" title="Atualizado: ${esc(datebr(st?.atualizado))}">` +
      `<strong>${t}</strong>` +
      `<span>${levels[l]}</span>` +
      `<i>${l === 'adequado' ? '✓' : l === 'desconhecido' ? '–' : '!'}</i></div>`
    );
  }).join('')}</div>`;

// Páginas das instituições e estoques.
const institutionUrl = (h) => 'instituicao.html#id=' + encodeURIComponent(String(h.id));
function institutionRouteId() {
  const hash = String(location.hash || '').replace(/^#/, ''),
    query = new URLSearchParams(location.search || '');
  if (hash.startsWith('id=')) return new URLSearchParams(hash).get('id');
  return query.get('id');
}
function institutionUnavailable(id) {
  const u = me(),
    visible = db.hospitais.filter(
      (h) =>
        h.status === 'aprovado' ||
        (u && (u.papel === 'admin' || (u.papel === 'instituicao' && h.responsavel === u.id))),
    );
  return (
    title(
      id ? 'Instituição indisponível' : 'Escolha uma instituição',
      id
        ? 'Não foi possível abrir este cadastro. Selecione uma instituição disponível abaixo.'
        : 'Selecione uma instituição para consultar suas informações e estoques.',
    ) +
    link('estoques', 'Voltar às instituições', 'arrow', 'btn outline') +
    `<div class="institution-catalog">${list(visible, institutionCard, 'Nenhuma instituição disponível.')}</div>`
  );
}
const institutionLink = (h, label = 'Ver instituição', cl = 'btn outline') =>
  `<a class="${cl}" href="${institutionUrl(h)}">${esc(label)} ${icon('arrow')}</a>`;
const institutionFields = (h = {}) =>
  `<div class="institution-fields">${input('inst_nome', 'Nome da instituição', h.nome || '')}` +
  `${select(
    'inst_tipo',
    'Tipo de instituição',
    {
      Hemocentro: 'Hemocentro',
      Hospital: 'Hospital',
      'Banco de sangue': 'Banco de sangue',
      'Serviço de hemoterapia': 'Serviço de hemoterapia',
    },
    h.tipo || 'Hemocentro',
  )}` +
  `${input('inst_cidade', 'Cidade', h.cidade || '')}` +
  `${input('inst_endereco', 'Endereço completo', h.endereco || '')}` +
  `${input('inst_telefone', 'Telefone de atendimento', h.telefone || '', 'tel', false)}` +
  `${input('inst_horario', 'Horário de atendimento', h.horario || '', 'text', false)}` +
  `<label class="full-field">Sobre a instituição<textarea name="inst_descricao" maxlength="1900" ` +
  `placeholder="Informações sobre atendimento e doação">${esc(h.descricao || '')}</textarea></label></div>`;
const stockFields = (h) =>
  `<div class="stock-editor">${TYPES.map((t) =>
    select('nivel_' + t, t, levels, h ? effectiveLevel(stockFor(h, t)) : 'desconhecido'),
  ).join('')}</div>`;
const institutionForm = (h) =>
  `<h3>Dados da instituição</h3>${institutionFields(h)}<h3>Estoques sanguíneos</h3>` +
  `<p class="muted">Informe a situação atual de cada tipo. Se não souber, mantenha Sem ` +
  `informação.</p>${stockFields(h)}`;
function stockSummary(h) {
  return TYPES.map((t) => ({ t, l: effectiveLevel(stockFor(h, t)) }));
}
function alertTags(h) {
  const summary = stockSummary(h),
    alerts = summary.filter((x) => ['critico', 'baixo'].includes(x.l));
  return (
    `<div class="institution-alerts">${
      alerts.length
        ? alerts
            .sort((a, b) => Number(b.l === 'critico') - Number(a.l === 'critico'))
            .map(
              (x) =>
                `<span class="stock-tag ${x.l}">${x.l === 'critico' ? '!' : '↓'} ${x.t} · ${levels[x.l]}</span>`,
            )
            .join('')
        : summary.every((x) => x.l === 'adequado')
          ? '<span class="stock-tag adequado">✓ Estoques adequados</span>'
          : '<span class="stock-tag desconhecido">Sem alertas informados</span>'
    }` +
    `${
      summary.some((x) => x.l === 'desconhecido')
        ? '<span class="stock-tag desconhecido">Dados incompletos</span>'
        : ''
    }</div>`
  );
}
function institutionCard(h) {
  const sum = stockSummary(h);
  return (
    `<article class="panel institution-card" data-search="${esc(h.nome + ' ' + h.cidade + ' ' + h.endereco)}` +
    `" data-levels="${esc(sum.map((x) => x.l).join(' '))}` +
    `" data-blood="${esc(
      sum
        .filter((x) => ['baixo', 'critico'].includes(x.l))
        .map((x) => x.t)
        .join(' '),
    )}` +
    `" data-stock-pairs="${esc(sum.map((x) => x.t + ':' + x.l).join(' '))}">` +
    `<a class="institution-title" href="${institutionUrl(h)}">` +
    `<span class="institution-symbol">${icon('map')}</span>` +
    `<div><small>${esc(h.tipo || 'Instituição de saúde')}</small>` +
    `<h2>${esc(h.nome)}</h2>` +
    `<p>${esc(h.cidade)}` +
    ` · ${esc(h.endereco)}</p>` +
    `</div></a>${alertTags(h)}` +
    `${
      !operational(h)
        ? '<p class="muted">Consulta de estoques · não recebe solicitações no momento</p>'
        : ''
    }` +
    `<div class="institution-bottom">${institutionLink(h, 'Ver estoques', 'btn outline')}` +
    `<small>${sum.filter((x) => x.l === 'critico').length} em nível crítico</small></div></article>`
  );
}
function institutionDetail() {
  const id = institutionRouteId(),
    h = id ? db.hospitais.find((x) => String(x.id) === id) : undefined,
    u = me(),
    owner =
      h && u && (u.papel === 'admin' || (u.papel === 'instituicao' && h.responsavel === u.id));
  if (!h || (h.status !== 'aprovado' && !owner)) return institutionUnavailable(id);
  return (
    `<a class="text-link" href="estoques.html">← Todas as instituições</a>` +
    title(h.nome, h.tipo || 'Instituição de saúde') +
    (`<div class="institution-detail-layout">${panel(
      `<span class="tag">${esc(status(h.status))}</span>` +
        `<h2>Informações da instituição</h2><p>${esc(
          h.descricao || 'Consulte as informações de atendimento e as necessidades de sangue.',
        )}` +
        `</p>${item('Endereço', h.endereco || 'Não informado')}` +
        `${item('Cidade', h.cidade || 'Não informada')}` +
        `${item('Telefone', h.telefone || 'Não informado')}` +
        `${item('Horário', h.horario || 'Consulte a instituição')}` +
        `${item('Tipo de instituição', h.tipo || 'Instituição de saúde')}` +
        `<a class="btn outline" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.endereco + ' ' + h.cidade + ' ' + h.nome)}` +
        `" target="_blank" rel="noopener noreferrer">${icon('map')} Abrir no Google Maps</a>`,
    )}` +
      `${panel(
        `<h2>Estoques sanguíneos</h2><p class="muted">Situação por tipo sanguíneo. Dados com mais de 48 horas são exibidos ` +
          `como sem informação.</p>${stockgrid(h)}` +
          `<div class="stock-updates">${TYPES.map(
            (t) => `<small>${t}: ${esc(datebr(stockFor(h, t)?.atualizado))}</small>`,
          ).join(
            '',
          )}</div><p class="muted">Confirme a disponibilidade diretamente com a instituição antes de se deslocar.</p>`,
      )}` +
      `</div>${
        !operational(h)
          ? panel(
              '<p class="muted">Esta instituição não está habilitada para receber novas solicitações de campanha ou registros de doação.</p>',
            )
          : ''
      }` +
      `${
        canEditHospital(h, u)
          ? panel(
              '<h2>Gerenciar instituição</h2>' +
                (h.motivo ? '<p class="info">' + esc(h.motivo) + '</p>' : '') +
                ('<details><summary>Editar dados</summary>' +
                  '<p class="muted">Alterar nome, endereço, cidade ou tipo exige nova verificação. Cadastros rejeitados voltam à ' +
                  'análise após correção.</p>') +
                form(
                  'hospital_edit',
                  institutionFields(h),
                  h.status === 'rejeitado' ? 'Corrigir e reenviar' : 'Salvar dados',
                  h.id,
                ) +
                '</details>' +
                (canStock(h, u)
                  ? '<details><summary>Atualizar os oito estoques</summary>' +
                    form('stock_all', stockFields(h), 'Salvar estoques', h.id) +
                    '</details>'
                  : ''),
            )
          : ''
      }<h2 class="institution-section-title">Campanhas desta instituição</h2>` +
      `<div class="cards">${list(
        active().filter((c) => String(c.hospital_id) === String(h.id)),
        campaign,
        'Nenhuma campanha ativa.',
      )}</div>`)
  );
}
function mapbox() {
  const hs = approved();
  return (
    `<div class="map"><img src="assets/map.svg" alt="Mapa esquemático de referência, sem coordenadas geográficas">` +
    `<span class="map-label">Mapa esquemático • sem geolocalização</span>${hs
      .slice(0, 3)
      .map(
        (h, i) =>
          `<a class="pin pin${i}" href="${institutionUrl(h)}" aria-label="${esc(h.nome)}">${icon('drop')}</a>`,
      )
      .join('')}<div class="map-callout">` +
    `<strong>${esc(hs[0]?.nome || 'Encontre instituições')}</strong>` +
    `<br><span>Consulte necessidades</span><br>${link('mapa', 'Ver instituições', 'arrow', 'text-link')}</div></div>`
  );
}

// Campanhas e página de detalhes.
const campaignUrl = (c) => 'campanha.html#id=' + encodeURIComponent(c.id);
const campaignType = (c) => campaignTypes[c.tipo] || 'Institucional';
const campaignBlood = (c) => (c.sangue === 'todos' ? 'Todos os tipos' : c.sangue);
const campaignImage = (c) =>
  validCampaignImage(c.imagem)
    ? `<img class="campaign-photo" src="${esc(c.imagem)}" alt="Imagem autorizada da campanha">`
    : '<img src="assets/bag.svg" alt="">';
function campaign(c) {
  const h = one('hospitais', c.hospital_id);
  return (
    `<article class="campaign-card ${validCampaignImage(c.imagem) ? 'has-photo' : ''}">` +
    `<a class="campaign-art" href="${campaignUrl(c)}` +
    `" aria-label="Ver ${esc(c.titulo)}` +
    `">${campaignImage(c)}</a>` +
    `<div class="campaign-body"><span class="tag">${esc(campaignBlood(c))}` +
    ` · ${esc(campaignType(c))}</span>` +
    `<h3><a href="${campaignUrl(c)}` +
    `">${esc(c.titulo)}</a>` +
    `</h3><p>${esc(h?.nome)}` +
    `</p>${
      c.tipo === 'paciente'
        ? `<p><strong>${esc(c.paciente)}</strong> · ${esc(ageGroups[c.faixa_etaria] || '')}</p>`
        : ''
    }` +
    `<p class="muted">${icon('clock')}` +
    ` Até ${datebr(c.prazo)}</p>` +
    `<p class="campaign-excerpt">${esc(c.descricao)}</p>` +
    `<a class="btn outline" href="${campaignUrl(c)}` +
    `">Conhecer campanha ${icon('arrow')}</a></div></article>`
  );
}
function campaignDetail() {
  const c = one('campanhas', institutionRouteId()),
    u = me();
  if (!canSeeCampaign(c))
    return (
      title('Campanha indisponível', 'Esta campanha não está disponível.') +
      link('campanhas', 'Voltar às campanhas')
    );
  const h = one('hospitais', c.hospital_id),
    published = active().some((x) => x.id === c.id),
    mine = db.interessados.some((x) => x.campanha_id === c.id && x.usuario_id === u?.id);
  return (
    '<a class="text-link" href="campanhas.html">← Todas as campanhas</a>' +
    title(c.titulo, campaignType(c) + ' · ' + (h?.nome || 'Instituição indisponível')) +
    (`<div class="campaign-detail-layout">${panel(
      `<div class="campaign-detail-art ${validCampaignImage(c.imagem) ? 'has-photo' : ''}` +
        `">${campaignImage(c)}</div>` +
        `<div class="campaign-detail-content"><span class="tag">${esc(campaignBlood(c))}` +
        `</span> <span class="tag">${esc(requestStatus(c))}` +
        `</span>${
          c.tipo === 'paciente'
            ? `<h2>Conheça ${esc(c.paciente)}</h2><p>${esc(ageGroups[c.faixa_etaria] || '')}</p><h3>Situação atual</h3><p class="story">${esc(c.situacao)}</p>`
            : ''
        }` +
        `<h2>${c.tipo === 'paciente' ? 'A história da campanha' : 'Sobre a campanha'}</h2>` +
        `<p class="story">${esc(c.descricao)}</p></div>`,
      'campaign-detail-main',
    )}` +
      `${panel(
        `<h2>Como ajudar</h2>${item('Instituição responsável', h?.nome || 'Indisponível')}` +
          `${item('Tipo sanguíneo solicitado', campaignBlood(c))}` +
          `${item('Prazo', datebr(c.prazo))}` +
          `${h ? institutionLink(h, 'Consultar instituição') : ''}` +
          `${
            published
              ? u
                ? (canDonate(u)
                    ? form(
                        'interest',
                        '',
                        mine ? 'Retirar interesse' : 'Quero ajudar',
                        c.id,
                        mine ? 'btn outline' : 'btn',
                      )
                    : '') +
                  `<details><summary>Denunciar campanha</summary>${form(
                    'report',
                    input('motivo', 'Motivo'),
                    'Enviar denúncia',
                    c.id,
                    'btn outline small',
                  )}</details>`
                : link('login', 'Quero ajudar', 'heart')
              : '<p class="muted">A campanha não está disponível para participação.</p>'
          }` +
          `${
            published
              ? `<p class="muted">${db.doacoes.filter((d) => d.campanha_id === c.id && d.status === 'confirmada').length}` +
                ` doação(ões) confirmada(s) associadas à campanha.</p>${canDonate(u) ? link('historico', 'Registrar doação', 'arrow', 'btn outline') : ''}`
              : ''
          }<p class="muted">Confirme a necessidade e as orientações com o serviço de hemoterapia. O interesse não garante a ` +
          `destinação da bolsa ao paciente.</p>`,
      )}</div>`)
  );
}
const item = (t, d, a = '') =>
  `<div class="item"><div><strong>${esc(t)}</strong><p>${esc(d)}</p></div>${a}</div>`;
const list = (a, fn, empty = 'Nenhum registro.') =>
  a.length ? a.map(fn).join('') : `<p>${empty}</p>`;
const requestStatus = (c) =>
  c.status === 'aprovado' && c.prazo < today()
    ? 'Prazo encerrado'
    : {
        pendente: 'Aguardando instituição',
        validada: 'Aguardando publicação pela instituição',
        aprovado: 'Publicada',
        rejeitado: 'Não aprovada',
        moderado: 'Retirada por moderação',
        suspenso: 'Suspensa — nova análise necessária',
        encerrado: 'Encerrada',
      }[c.status] || status(c.status);

// Formulários de campanha.
function campaignForm(u, c = null) {
  const h = c && one('hospitais', c.hospital_id);
  const institutional = u.papel === 'instituicao',
    patient = !institutional || c?.tipo === 'paciente';
  return (
    `<div data-campaign-form>${
      institutional
        ? select('tipo', 'Finalidade da campanha', campaignTypes, c?.tipo || 'institucional')
        : '<input type="hidden" name="tipo" value="paciente"><p><strong>Finalidade da campanha:</strong> Para uma pessoa</p>'
    }` +
    `${input('titulo', 'Título da campanha', c?.titulo || '')}` +
    `${
      c?.publicado
        ? `<p><strong>Instituição responsável:</strong> ${esc(h?.nome || 'Indisponível')} (não pode ser alterada após publicação)</p>`
        : hospitals(u.papel === 'instituicao', h?.id || '')
    }` +
    `${select(
      'sangue',
      'Tipo sanguíneo solicitado',
      { todos: 'Todos os tipos sanguíneos', ...Object.fromEntries(TYPES.map((t) => [t, t])) },
      c?.sangue || 'todos',
    )}` +
    `${input('prazo', 'Prazo da campanha', c?.prazo || '', 'date')}` +
    `<fieldset data-patient-fields ${patient ? '' : 'hidden disabled'}>` +
    `<legend>Sobre a pessoa beneficiada</legend>${input('paciente', 'Nome ou identificação autorizada', c?.paciente || '')}` +
    `${select('faixa_etaria', 'Faixa etária', ageGroups, c?.faixa_etaria || 'reservado')}` +
    `<label>Situação atual<textarea name="situacao" maxlength="600" required placeholder="Explique brevemente a ` +
    `situação, sem prontuários ou documentos.">${esc(c?.situacao || '')}</textarea>` +
    `</label>${check(
      'autorizacao_paciente',
      'Tenho autorização do paciente ou responsável legal para divulgar as informações e a imagem, inclusive quando se tratar de menor de idade.',
      !!c?.autorizacao_paciente,
      true,
    )}</fieldset>` +
    `<label>História da campanha<textarea name="descricao" required maxlength="4000" placeholder="Conte a ` +
    `história e explique como as pessoas podem ajudar.">${esc(c?.descricao || '')}</textarea>` +
    `</label><label class="campaign-upload">Imagem da campanha (opcional)<input type="file" name="foto" ` +
    `accept="image/jpeg,image/png,image/webp">` +
    `<small>JPG, PNG ou WebP, até 10 MB. A imagem será redimensionada automaticamente.</small></label>` +
    `<div class="image-preview" ${validCampaignImage(c?.imagem) ? '' : 'hidden'}>` +
    `<img data-image-preview ${validCampaignImage(c?.imagem) ? `src="${esc(c.imagem)}"` : ''} alt="Prévia da imagem da campanha">` +
    `</div><p class="muted" data-image-message></p>${validCampaignImage(c?.imagem) ? check('remover_imagem', 'Remover imagem atual') : ''}` +
    `${check(
      'consent',
      'Confirmo que tenho autorização para publicar o texto e a imagem e que as informações são verdadeiras.',
      false,
      true,
    )}</div>`
  );
}
const requestForm = (u) =>
  panel(
    '<h2>Nova solicitação de doação</h2><p>' +
      (u.papel === 'instituicao'
        ? 'Crie campanhas para suas próprias instituições ou para pacientes.'
        : 'Crie uma campanha para uma pessoa e selecione a instituição responsável.') +
      ' A instituição analisa a solicitação e pode publicá-la diretamente.</p>' +
      form('campaign', campaignForm(u), 'Enviar à instituição'),
    'form-panel',
  );

// Análise e acompanhamento dos pedidos.
function requestCard(c, u) {
  const h = one('hospitais', c.hospital_id),
    author = one('usuarios', c.autor_id),
    review = canReviewCampaign(c),
    canEnd = canCancelCampaign(c, u),
    canApprove = canPublishCampaign(c) && pendingCampaign(c) && c.prazo >= today(),
    canReject = review && pendingCampaign(c),
    canEdit =
      canCreateCampaign(u) &&
      c.autor_id === u.id &&
      ['pendente', 'validada', 'rejeitado', 'suspenso'].includes(c.status);
  const stages = ['pendente', 'validada', 'aprovado'].includes(c.status)
    ? `<div class="request-progress"><span class="done">1. Enviada</span><span class="${c.status === 'aprovado' ? 'done' : ''}">2. Aprovação institucional</span>` +
      `<span class="${c.status === 'aprovado' ? 'done' : ''}">3. Publicação</span></div>`
    : '';
  return (
    `<article class="panel request-card"><div class="panel-head"><span class="tag request-${esc(c.status)}` +
    `">${esc(requestStatus(c))}</span>` +
    `<small>Enviada em ${datebr(c.criado)}</small>` +
    `</div>${
      validCampaignImage(c.imagem) ? `<div class="request-cover">${campaignImage(c)}</div>` : ''
    }` +
    `<h3>${esc(c.titulo)}</h3>` +
    `<div class="request-meta"><strong>${esc(campaignBlood(c))}</strong>` +
    `<span>${esc(campaignType(c))}</span>` +
    `<span>${esc(h?.nome || 'Instituição indisponível')}</span>` +
    `<span>Até ${datebr(c.prazo)}</span>` +
    `</div>${
      c.tipo === 'paciente'
        ? `<p><strong>${esc(c.paciente)}</strong> · ${esc(ageGroups[c.faixa_etaria] || '')}</p><p class="story">${esc(c.situacao)}</p>`
        : ''
    }` +
    `<p class="story">${esc(c.descricao)}` +
    `</p>${
      review
        ? `<p class="muted">Solicitante: ${esc(author?.nome || 'Solicitante cadastrado')}</p>`
        : ''
    }` +
    `${
      pendingCampaign(c) && !one('usuarios', h?.responsavel)
        ? '<p class="info">Esta instituição ainda não possui uma conta responsável vinculada. A administração foi informada ' +
          'para regularizar o vínculo.</p>'
        : ''
    }` +
    `${stages}` +
    `<a class="text-link" href="${campaignUrl(c)}` +
    `">Ver detalhes da campanha →</a>${
      (c.revisoes || []).length
        ? `<details><summary>Histórico de análise</summary>${c.revisoes
            .map(
              (r) =>
                `<div class="request-history"><strong>${esc(r.decisao)}` +
                `</strong> · ${datebr(r.data)}` +
                `<p>${esc(roleNames[r.papel] || 'Equipe HEMORA')}` +
                `${r.motivo ? ' — ' + esc(r.motivo) : ''}</p></div>`,
            )
            .join('')}</details>`
        : ''
    }` +
    `${
      pendingCampaign(c) &&
      c.tipo === 'institucional' &&
      one('usuarios', c.autor_id)?.papel !== 'instituicao'
        ? '<p class="info">Esta solicitação antiga precisa ser corrigida pelo autor para uma campanha de paciente, ou ' +
          'encerrada. Somente instituições podem criar campanhas institucionais.</p>'
        : ''
    }` +
    `${
      canApprove
        ? `<div class="request-actions">${form(
            'campaign_status',
            '<input type="hidden" name="status" value="aprovado">' +
              check(
                'verificado',
                'Confirmei a legitimidade da solicitação e as autorizações de publicação.',
                false,
                true,
              ),
            'Aprovar e publicar',
            c.id,
          )}</div>`
        : ''
    }` +
    `${
      canReject
        ? `<details><summary>Recusar solicitação</summary>${form(
            'campaign_status',
            '<input type="hidden" name="status" value="rejeitado">' +
              '<label>Motivo da recusa<textarea name="motivo" maxlength="500" required></textarea></label>',
            'Confirmar recusa',
            c.id,
            'btn danger',
          )}</details>`
        : ''
    }` +
    `${
      canEdit
        ? `<details><summary>Editar e reenviar</summary>${form('campaign_edit', campaignForm(u, c), 'Salvar e reenviar', c.id)}</details>`
        : ''
    }` +
    `${
      review && c.status === 'aprovado'
        ? `<details><summary>Retirar campanha por moderação</summary>${form(
            'campaign_status',
            '<input type="hidden" name="status" value="moderado">' +
              '<label>Motivo da retirada<textarea name="motivo" required maxlength="500"></textarea></label>',
            'Retirar campanha',
            c.id,
            'btn danger',
          )}</details>`
        : ''
    }` +
    `${
      canEnd
        ? `<div class="request-actions">${action(
            'campaign_status',
            c.id,
            'encerrado',
            pendingCampaign(c) || c.status === 'rejeitado'
              ? 'Cancelar solicitação'
              : 'Encerrar campanha',
          )}</div>`
        : ''
    }</article>`
  );
}
function requestPage(u) {
  const manager = ['admin', 'instituicao'].includes(u.papel),
    records = db.campanhas
      .filter((c) => c.autor_id === u.id || canReviewCampaign(c))
      .sort((a, b) => b.criado.localeCompare(a.criado)),
    waiting = records.filter((c) => pendingCampaign(c)),
    others = records.filter((c) => !pendingCampaign(c));
  return (
    title(
      manager ? 'Solicitações de doação' : 'Minhas solicitações',
      u.papel === 'admin'
        ? 'Acompanhe solicitações e modere campanhas. A publicação é responsabilidade da instituição.'
        : manager
          ? 'Confira a legitimidade dos pedidos e publique as campanhas aprovadas.'
          : 'Crie e acompanhe suas solicitações em um só lugar.',
    ) +
    (u.papel === 'admin'
      ? ''
      : u.papel === 'solicitante'
        ? eligibleHospitals().length
          ? requestForm(u)
          : panel(
              '<h2>Nenhuma instituição disponível</h2>' +
                '<p>Assim que uma instituição aprovada possuir responsável ativo, você poderá vinculá-la à sua campanha.</p>' +
                link('estoques', 'Consultar instituições'),
            )
        : eligibleHospitals().some((h) => ownsHospital(h, u))
          ? requestForm(u)
          : panel(
              '<h2>Cadastro institucional em análise</h2>' +
                '<p>Você já pode consultar e atualizar seus dados e estoques em Gestão. Após a aprovação do cadastro pelo ' +
                'administrador, poderá criar e publicar campanhas e analisar solicitações.</p>' +
                link('gestao', 'Minhas instituições', 'gear'),
            )) +
    (`<section class="request-section"><h2>${manager ? 'Fila de análise' : 'Em andamento'}</h2>` +
      `<div class="cards">${list(waiting, (c) => requestCard(c, u), 'Nenhuma solicitação aguardando análise.')}</div>` +
      `</section><section class="request-section"><h2>Histórico de solicitações</h2><div class="cards">${list(others, (c) => requestCard(c, u), 'Nenhum registro anterior.')}</div></section>`)
  );
}
let flash = '';
try {
  flash = sessionStorage.getItem('hemora-flash') || '';
  sessionStorage.removeItem('hemora-flash');
} catch {}

// Conteúdo de cada página.
function content() {
  const u = me(),
    hs = approved(),
    cs = active(),
    ds = db.doacoes.filter((d) => d.usuario_id === u?.id),
    confirmed = ds
      .filter((d) => d.status === 'confirmada')
      .sort((a, b) => b.data.localeCompare(a.data)),
    notes = userNotes(u);
  switch (page) {
    case 'home':
      return (
        `<section class="landing-hero"><div><span class="eyebrow">SOLIDARIEDADE QUE TRANSFORMA</span><h1>Doe sangue.<br>` +
        `<em>Compartilhe vida.</em></h1><p>Um pequeno gesto pode fazer uma grande diferença. Conectamos pessoas, ` +
        `hemocentros e campanhas em uma rede de cuidado.</p><div class="actions">${link('mapa', 'Encontre onde doar', 'map')}` +
        `${link(
          u ? 'inicio' : 'cadastro',
          u ? 'Acessar painel' : 'Faça parte',
          'heart',
          'btn outline',
        )}</div>` +
        `</div><div class="hero-illustration">` +
        `<img src="assets/bag.svg" alt="Ilustração de uma bolsa de doação de sangue"><span>♥ Cada gesto importa.</span>` +
        `</div></section><div class="benefits">${[
          ['drop', 'Doe com segurança', 'Procure um serviço autorizado.'],
          ['heart', 'Ajude quem precisa', 'Apoie campanhas de doação.'],
          ['map', 'Encontre instituições', 'Consulte locais e informações.'],
          ['star', 'Faça a diferença', 'Acompanhe sua jornada.'],
        ]
          .map(([i, t, d]) => `<div>${icon(i)}<strong>${t}</strong><p>${d}</p></div>`)
          .join('')}</div>` +
        `<section class="landing-how"><div class="why"><h2>Por que doar?</h2>` +
        `<p>O sangue é essencial para muitos tratamentos e procedimentos de saúde. A doação voluntária ajuda os serviços de ` +
        `hemoterapia a atender quem precisa.</p>${link('educacao', 'Saiba mais', 'arrow', 'btn white')}</div>` +
        `<div><h2>Como ajudar?</h2><div class="steps">${[
          ['map', 'Encontre um local'],
          ['card', 'Confira as orientações'],
          ['heart', 'Passe pela triagem'],
          ['check', 'Acompanhe sua jornada'],
        ]
          .map(([i, t], j) => `<div><b>${j + 1}</b>${icon(i)}<strong>${t}</strong></div>`)
          .join('')}</div>` +
        `</div></section><section class="panel"><div class="panel-head"><h2>Campanhas em andamento</h2>${link('campanhas', 'Ver todas', 'arrow', 'text-link')}</div>` +
        `<div class="cards">${list(cs.slice(0, 3), campaign, 'Nenhuma campanha em andamento.')}</div>` +
        `</section><section class="soft callout"><h2>Toda vida merece um amanhã.</h2>` +
        `<p>Junte-se à comunidade HEMORA e descubra como contribuir.</p>${link(u ? 'inicio' : 'cadastro', u ? 'Meu painel' : 'Criar conta', 'heart')}</section>`
      );
    case 'login':
    case 'cadastro': {
      const reg = page === 'cadastro';
      return (
        `<div class="auth-wrap ${reg ? 'register-wrap' : 'login-wrap'}"><div class="auth-art"><img src="assets/logo.svg" alt=""><h2>HEMORA</h2>` +
        `<p>Toda vida merece um amanhã.</p><img src="assets/bag.svg" alt="" class="auth-bag"></div>` +
        `<section class="panel auth-form">${title(
          reg ? 'Faça parte dessa corrente' : 'Que bom ter você aqui!',
          reg ? 'Crie sua conta para participar.' : 'Entre para continuar.',
        )}` +
        `${form(
          reg ? 'register' : 'login',
          (reg
            ? select('papel', 'Tipo de conta', {
                doador: 'Doador',
                solicitante: 'Solicitante de campanha',
                instituicao: 'Instituição',
              }) + input('nome', 'Nome completo do responsável')
            : '') +
            input('email', 'E-mail', '', 'email') +
            input('senha', 'Senha', '', 'password') +
            (reg
              ? '<div data-person-fields>' +
                blood('', true) +
                input('cidade', 'Cidade', '', 'text', false) +
                '</div><fieldset data-institution-fields hidden disabled><legend>Cadastro institucional</legend>' +
                institutionForm() +
                '</fieldset>' +
                check(
                  'consent',
                  'Li as informações de privacidade e concordo com o uso dos dados da conta.',
                  false,
                  true,
                ) +
                '<p class="muted"><a href="sobre.html#privacidade">Consulte a política de privacidade.</a></p>'
              : ''),
          reg ? 'Criar minha conta' : 'Entrar',
        )}` +
        `<p class="auth-switch">${reg ? 'Já possui conta?' : 'Ainda não tem conta?'}` +
        ` <a href="${url(reg ? 'login' : 'cadastro')}` +
        `">${reg ? 'Entrar' : 'Cadastre-se'}</a></p></section></div>`
      );
    }
    case 'inicio':
      return (
        (['solicitante', 'instituicao', 'admin'].includes(u.papel)
          ? panel(
              `<div class="panel-head"><div><h2>${u.papel === 'solicitante' ? 'Minha mobilização' : 'Central de solicitações'}</h2>` +
                `<p>${
                  db.campanhas.filter(
                    (c) => pendingCampaign(c) && (c.autor_id === u.id || canReviewCampaign(c)),
                  ).length
                } solicitações em análise</p>` +
                `</div>${link(
                  'solicitacoes',
                  u.papel === 'solicitante' ? 'Minhas solicitações' : 'Analisar solicitações',
                  'heart',
                )}</div>`,
            )
          : '') +
        title('Olá, ' + u.nome.split(' ')[0] + '! ♡', 'Juntos, podemos fazer a diferença.') +
        (`<div class="dash-top"><section class="urgent"><img src="assets/drop.svg" alt=""><div>` +
          `<span class="eyebrow">CADA GESTO CONTA</span><h2>Precisamos da sua solidariedade!</h2>` +
          `<p>Confira as necessidades informadas pelas instituições e encontre uma forma de ajudar.</p>${link('estoques', 'Ver estoques', 'arrow', 'btn white')}</div>` +
          `</section>${panel(
            `<div class="panel-head"><h2>${icon('chart')}` +
              ` Estoques registrados</h2>${link('estoques', 'Ver todos', 'arrow', 'text-link')}` +
              `</div>${
                hs.length
                  ? `<p class="muted">${esc(hs[0].nome)}</p>${alertTags(hs[0])}${institutionLink(hs[0], 'Ver instituição', 'text-link')}`
                  : '<p>Nenhuma instituição disponível.</p>'
              }`,
          )}</div>` +
          `<div class="dash-middle">${panel(
            `<h2>${icon('map')} Mapa de necessidade</h2><p class="muted">Encontre instituições e veja as necessidades da sua região.</p>${mapbox()}`,
          )}` +
          `${panel(
            `<div class="panel-head"><h2>${icon('heart')}` +
              ` Campanhas em destaque</h2>${link('campanhas', 'Ver todas', 'arrow', 'text-link')}` +
              `</div>${cs.length ? campaign(cs[0]) : '<p>Sem campanhas publicadas.</p>'}`,
          )}</div>` +
          `<div class="dash-bottom">${panel(
            `<h2>${icon('star')} Como ajudar?</h2>` +
              `<div class="quick">${[
                ['mapa', 'Doar sangue', 'Encontre um hemocentro', 'drop'],
                ['campanhas', 'Conectar', 'Ajude quem precisa', 'heart'],
                ['educacao', 'Aprender', 'Descubra como doar', 'book'],
                ...(canDonate(u) ? [['historico', 'Acompanhar', 'Veja sua jornada', 'chart']] : []),
              ]
                .map(
                  ([p, t, d, i]) =>
                    `<a href="${url(p)}">${icon(i)}<strong>${t}</strong><span>${d}</span></a>`,
                )
                .join('')}</div>`,
          )}` +
          `${
            canDonate(u)
              ? `<section class="soft donor-box"><div><h2>${icon('heart')} Sua jornada</h2>` +
                `<p>Tipo sanguíneo: <strong>${esc(u.sangue || 'Não informado')}</strong>` +
                `<br>Doações confirmadas: ${confirmed.length}` +
                `</p>${link('historico', 'Ver meu histórico', 'arrow', 'btn outline')}</div><img src="assets/mascot.svg" alt=""></section>`
              : ''
          }</div>`)
      );
    case 'estoques':
      return (
        title(
          'Estoques por instituição',
          'Escolha uma instituição para consultar seus estoques sanguíneos.',
        ) +
        (`<div class="institution-filters"><label>Buscar instituição<input data-filter placeholder="Nome, cidade ou ` +
          `endereço"></label><label>Situação<select data-stock-level><option value="">Todas</option>` +
          `<option value="critico">Com estoque crítico</option><option value="baixo">Com estoque baixo</option>` +
          `<option value="desconhecido">Com dados incompletos</option></select></label>` +
          `<label>Tipo sanguíneo<select data-stock-blood><option value="">Todos</option>${TYPES.map((t) => `<option>${t}</option>`).join('')}</select>` +
          `</label></div><div class="institution-catalog" data-filter-list>${list(hs, institutionCard, 'Nenhuma instituição aprovada.')}</div><p class="panel" data-no-results hidden>Nenhuma instituição corresponde aos filtros.</p>`)
      );
    case 'instituicao':
      return institutionDetail();
    case 'mapa':
      return (
        title('Onde doar', 'Localize instituições e consulte os dados de atendimento.') +
        panel(mapbox()) +
        ('<div class="filters"><input data-filter placeholder="Pesquisar por nome, cidade ou região" aria-label="Pesquisar ' +
          'instituições"></div><div class="institution-catalog" data-filter-list>') +
        list(hs, (h) => `<div id="h-${esc(h.id)}">${institutionCard(h)}</div>`) +
        '</div>'
      );
    case 'campanhas':
      return (
        title('Campanhas', 'A solidariedade começa com um gesto.') +
        (u && ['solicitante', 'instituicao', 'admin'].includes(u.papel)
          ? panel(
              '<div class="panel-head"><div><h2>Solicitações de doação</h2><p>Cadastre e acompanhe pedidos de mobilização.</p></div>' +
                link('solicitacoes', 'Acessar solicitações', 'arrow') +
                '</div>',
            )
          : '') +
        ('<div class="info">Confirme a necessidade com o serviço responsável antes de comparecer. Demonstrar interesse não ' +
          'garante destinação direta de uma bolsa a um paciente. A doação ocorre em serviço de hemoterapia autorizado.</div>' +
          '<div class="cards">') +
        list(cs, campaign, 'Nenhuma campanha em andamento.') +
        '</div>'
      );
    case 'campanha':
      return campaignDetail();
    case 'solicitacoes':
      return requestPage(u);
    case 'perfil':
      return (
        title('Meu perfil', 'Personalize sua experiência.') +
        panel(
          `<div class="profile-top"><span class="avatar large">${esc(u.nome[0].toUpperCase())}</span>` +
            `<div><h2>${esc(u.nome)}</h2>` +
            `<p>${esc(u.email)}` +
            ` · ${roleNames[u.papel]}</p></div></div>` +
            form(
              'profile',
              input('nome', 'Nome', u.nome) +
                blood(u.sangue, true) +
                input('cidade', 'Cidade', u.cidade, 'text', false) +
                input('telefone', 'Telefone', u.telefone, 'tel', false) +
                input('nascimento', 'Data de nascimento', u.nascimento, 'date', false) +
                check(
                  'avisos',
                  'Receber alertas opcionais de estoques e campanhas (decisões e avisos operacionais permanecem ativos)',
                  u.avisos,
                ),
              'Salvar alterações',
            ),
          'form-panel',
        )
      );
    case 'historico':
      return (
        title('Minha jornada', 'Cada gesto merece ser lembrado.') +
        (`<div class="cards">${panel(
          `<h2>${confirmed.length} doações confirmadas</h2><p>Último registro: ${datebr(confirmed[0]?.data)}</p>` +
            list(ds, (d) =>
              item(
                datebr(d.data),
                (one('hospitais', d.hospital_id)?.nome || 'Instituição indisponível') +
                  (d.campanha_id
                    ? ' · ' + (one('campanhas', d.campanha_id)?.titulo || 'Campanha encerrada')
                    : ''),
                `<span class="tag">${status(d.status)}</span>`,
              ),
            ),
        )}` +
          `${
            canDonate(u)
              ? panel(
                  '<h2>Registrar uma doação</h2><p class="muted">A instituição deverá confirmar seu registro. A campanha opcional ' +
                    'indica a motivação, não a destinação clínica do sangue.</p>' +
                    form(
                      'donation',
                      hospitals() +
                        select('campanha', 'Campanha apoiada (opcional)', {
                          '': 'Sem campanha',
                          ...Object.fromEntries(active().map((c) => [c.id, c.titulo])),
                        }).replace(' required', '') +
                        input('data', 'Data da doação', today(), 'date'),
                      'Enviar registro',
                    ),
                )
              : ''
          }</div>`) +
        panel(
          `<h2>Minhas conquistas</h2><div class="quick">${[1, 5, 10, 15]
            .map(
              (n) =>
                `<div class="achievement ${confirmed.length >= n ? 'unlocked' : ''}` +
                `">${icon('star')}` +
                `<strong>${n}` +
                ` ${n === 1 ? 'doação' : 'doações'}</strong>` +
                `<span>${confirmed.length >= n ? 'Conquistada' : 'Bloqueada'}</span></div>`,
            )
            .join('')}` +
            `</div>${
              confirmed.length
                ? `<button class="btn outline" data-print>Imprimir certificado simbólico</button>` +
                  `<div id="certificate" class="print-only"><h1>HEMORA</h1><h2>Certificado simbólico de participação</h2>` +
                  `<p>Reconhecemos ${esc(u.nome)}` +
                  ` pela participação na comunidade HEMORA, com ${confirmed.length} registro(s) de doação confirmado(s) na plataforma.</p>` +
                  `<p>Reconhecimento da plataforma. Não substitui comprovantes oficiais.</p></div>`
                : ''
            }`,
        )
      );
    case 'carteira':
      return (
        title('Minha carteirinha', 'Identificação simbólica da comunidade HEMORA.') +
        (`<div class="donor-card"><div class="brand"><img src="assets/logo.svg" alt=""> HEMORA</div>` +
          `<p>CARTEIRINHA DIGITAL</p><h2>${esc(u.nome)}</h2>` +
          `<p>Identificador: ${esc(u.id.slice(0, 12))}</p>` +
          `<strong>${confirmed.length} doações confirmadas</strong><p>Documento simbólico • Não substitui documento oficial.</p></div>`)
      );
    case 'notificacoes': {
      const unreadCount = notes.filter((n) => !n.lida).length;
      return (
        title('Notificações', 'Acompanhe as novidades da sua comunidade.') +
        panel(
          `<div class="notification-head"><div><h2 tabindex="-1">Seus avisos</h2><p class="muted">${notes.length} no total · ${unreadCount} não lidas</p></div>` +
            `<form data-action="read_notifications"><button class="btn outline" type="submit" ${unreadCount ? '' : 'disabled'}>Marcar todas como lidas</button></form></div>` +
            (notes.length
              ? `<ul class="notification-list" aria-label="Lista de notificações">${notes.map(
                  (n) => `<li class="notification-row ${n.lida ? 'is-read' : 'is-unread'}">
                    <span class="round-icon">${icon('bell')}</span>
                    <div class="notification-copy"><h3>${esc(n.titulo)}</h3><p>${esc(n.mensagem)}</p><small>${datebr(n.criado)}</small></div>
                    <span class="notification-state">${n.lida ? 'Lida' : 'Não lida'}</span></li>`,
                ).join('')}</ul>`
              : '<div class="notification-empty"><p>Nenhuma notificação por enquanto.</p><p class="muted">As novidades da sua conta aparecerão aqui.</p></div>'),
          'notification-panel',
        )
      );
    }
    case 'config':
      return (
        title('Configurações', 'Controle sua conta e acessibilidade.') +
        (`<div class="cards">${panel(
          '<h2>Acessibilidade</h2><div class="setting"><label class="checkline">' +
            '<input type="checkbox" data-pref="contrast"> Alto contraste</label><label class="checkline">' +
            '<input type="checkbox" data-pref="large"> Aumentar fonte</label><label class="checkline">' +
            '<input type="checkbox" data-pref="motion"> Reduzir animações</label>' +
            '<label class="checkline"><input type="checkbox" data-reading-toggle aria-describedby="reading-description"> Modo de leitura em voz alta</label>' +
            '<p id="reading-description" class="muted">Lê o conteúdo de cada página e anuncia os elementos selecionados por clique ou teclado. Não lê senhas nem o conteúdo digitado em campos de texto.</p>' +
            '<p class="muted" data-reading-status role="status"></p><div class="reading-actions"><button type="button" class="btn outline" data-reading-page>Ler página</button>' +
            '<button type="button" class="btn outline" data-reading-pause>Pausar leitura</button></div></div>' +
            '<p class="muted">Preferências salvas neste navegador.</p>',
        )}` +
          `${panel(
            '<h2>Alterar senha</h2>' +
              form(
                'password',
                input('atual', 'Senha atual', '', 'password') +
                  input('nova', 'Nova senha', '', 'password'),
                'Alterar senha',
              ) +
              '',
          )}` +
          `${panel(
            '<h2>Conta</h2>' +
              form('logout', '', 'Sair da conta', '', 'btn outline') +
              (u.papel !== 'admin'
                ? '<details><summary>Excluir minha conta</summary>' +
                  '<p class="muted">A exclusão retira seus registros pessoais. Encerre suas campanhas e transfira instituições antes ' +
                  'de solicitar a exclusão definitiva.</p>' +
                  form(
                    'delete_account',
                    input('senha', 'Confirme sua senha', '', 'password'),
                    'Excluir conta',
                    '',
                    'btn danger',
                  ) +
                  '</details>'
                : ''),
          )}</div>`)
      );
    case 'educacao':
      return (
        title('Aprenda sobre doação', 'Informação e solidariedade caminham juntas.') +
        '<div class="cards">' +
        [
          [
            'Por que doar?',
            'A doação voluntária contribui para o atendimento de pacientes que necessitam de transfusões.',
          ],
          [
            'Como começar?',
            'Procure um serviço de hemoterapia autorizado, confira os horários e as orientações oficiais.',
          ],
          [
            'Quem pode doar?',
            'A elegibilidade depende da triagem realizada por profissionais. A plataforma não determina aptidão.',
          ],
          [
            'E se eu não puder doar?',
            'Você pode apoiar campanhas, compartilhar orientações verificadas e incentivar outras pessoas.',
          ],
        ]
          .map(([t, d]) => panel(`<h2>${icon('book')} ${t}</h2><p>${d}</p>`))
          .join('') +
        '</div>' +
        panel(
          '<h2>Fontes oficiais</h2><p>Consulte as orientações do Ministério da Saúde e do serviço de hemoterapia antes de ' +
            'doar.</p><a href="https://www.gov.br/saude/pt-br" target="_blank" rel="noopener noreferrer">Ministério da Saúde ' +
            '↗</a><div class="actions">' +
            link('quiz', 'Teste seus conhecimentos', 'star') +
            link('mapa', 'Encontre uma instituição', 'map', 'btn outline') +
            '</div>',
        )
      );
    case 'quiz':
      return (
        title('Quiz educativo', 'Aprenda enquanto participa.') +
        panel(
          form(
            'quiz',
            [
              ['Quem determina se você pode doar?', 'O aplicativo', 'A equipe de saúde na triagem'],
              [
                'Onde deve ser realizada a doação?',
                'Em serviço de hemoterapia autorizado',
                'Em qualquer local',
              ],
              ['Demonstrar interesse garante a bolsa ao paciente anunciado?', 'Sim', 'Não'],
            ]
              .map(
                ([q, a, b], i) =>
                  `<fieldset><legend>${q}` +
                  `</legend>${[a, b]
                    .map(
                      (t, j) =>
                        `<label class="checkline"><input type="radio" name="q${i + 1}" value="${j ? 'b' : 'a'}" required>${t}</label>`,
                    )
                    .join('')}</fieldset>`,
              )
              .join(''),
            'Corrigir respostas',
          ) +
            ('<details><summary>Explicações</summary>' +
              '<p>1. A equipe de saúde realiza a triagem. 2. A doação deve ocorrer em serviço autorizado. 3. A destinação depende ' +
              'do serviço de hemoterapia.</p></details><h3>Resultados anteriores</h3>') +
            list(
              db.respostas_quiz.filter((r) => r.usuario_id === u.id).reverse(),
              (r) => `<p>${datebr(r.criado)} — ${r.pontos}/3</p>`,
            ),
          'form-panel',
        )
      );
    case 'viva':
      return (
        title('VIVA', 'Assistente de navegação do HEMORA.') +
        panel(
          '<p>Olá! Escolha um assunto para encontrar ajuda. Não realizo diagnóstico nem avaliação de aptidão.</p><div class="quick">' +
            link('mapa', 'Onde doar', 'map') +
            link('estoques', 'Estoques', 'chart') +
            link('campanhas', 'Campanhas', 'heart') +
            link('educacao', 'Dúvidas sobre doação', 'book') +
            '</div>',
        )
      );
    case 'gestao': {
      const admin = u.papel === 'admin';
      return (
        title('Painel de gestão', 'Verificação de instituições, estoques e registros.') +
        panel(
          `<div class="panel-head"><div><h2>Solicitações de doação</h2><p>${db.campanhas.filter((c) => pendingCampaign(c) && canReviewCampaign(c)).length} solicitações em análise</p>` +
            `</div>${link('solicitacoes', 'Analisar solicitações', 'arrow')}</div>`,
        ) +
        panel(
          '<h2>' +
            (admin ? 'Instituições cadastradas' : 'Minhas instituições') +
            '</h2>' +
            list(
              db.hospitais.filter((h) => admin || h.responsavel === u.id),
              (h) =>
                `<div class="managed-institution">${item(
                  h.nome,
                  status(h.status) + ' · ' + h.cidade,
                  institutionLink(h, 'Abrir instituição', 'btn outline small'),
                )}` +
                `${alertTags(h)}` +
                `${
                  admin
                    ? `<div class="actions">${
                        ['pendente', 'suspenso'].includes(h.status) && responsible(h)
                          ? action('hospital_status', h.id, 'aprovado', 'Aprovar cadastro')
                          : ''
                      }` +
                      `${
                        h.status !== 'rejeitado'
                          ? decisionForm('hospital_status', h.id, 'rejeitado', 'Rejeitar cadastro')
                          : ''
                      }` +
                      `${
                        h.status === 'aprovado'
                          ? decisionForm(
                              'hospital_status',
                              h.id,
                              'suspenso',
                              'Suspender instituição',
                            )
                          : ''
                      }</div>` +
                      `<details><summary>Vincular responsável institucional</summary>${form(
                        'hospital_owner',
                        select(
                          'responsavel',
                          'Conta institucional',
                          {
                            '': 'Selecione',
                            ...Object.fromEntries(
                              db.usuarios
                                .filter((x) => x.papel === 'instituicao' && !x.suspenso)
                                .map((x) => [x.id, x.nome + ' · ' + x.email]),
                            ),
                          },
                          h.responsavel || '',
                        ),
                        'Salvar vínculo',
                        h.id,
                        'btn outline small',
                      )}</details>`
                    : ''
                }` +
                `${h.motivo ? '<p class="info">' + esc(h.motivo) + '</p>' : ''}` +
                `${
                  !responsible(h)
                    ? '<p class="muted">Sem responsável ativo. Vincule uma conta institucional para habilitar solicitações.</p>'
                    : ''
                }` +
                `${
                  h.status === 'pendente'
                    ? '<p class="muted">Dados e estoques salvos. Aguardando verificação administrativa para aparecer no catálogo público e receber campanhas.</p>'
                    : h.status === 'aprovado'
                      ? '<p class="muted">Disponível no catálogo público. ' +
                        institutionLink(h, 'Consultar página pública', 'text-link') +
                        '</p>'
                      : ''
                }</div>`,
            ) +
            '<details><summary>Cadastrar outra instituição</summary>' +
            form('hospital', institutionForm(), 'Enviar para verificação') +
            '</details>',
        ) +
        panel(
          '<h2>Registros de doação pendentes</h2>' +
            (admin
              ? '<p class="muted">Consulta administrativa. Somente a instituição responsável confirma doações.</p>'
              : '') +
            list(
              db.doacoes.filter((r) =>
                admin ? r.status === 'pendente' : canConfirmDonation(r, u),
              ),
              (r) =>
                item(
                  one('usuarios', r.usuario_id)?.nome || r.nome_doador || 'Doador',
                  datebr(r.data) +
                    ' · ' +
                    (one('hospitais', r.hospital_id)?.nome || '') +
                    (r.campanha_id
                      ? ' · ' + (one('campanhas', r.campanha_id)?.titulo || 'Campanha encerrada')
                      : ''),
                  admin
                    ? ''
                    : `<div class="actions">${action('donation_status', r.id, 'confirmada', 'Confirmar')}` +
                        `${action('donation_status', r.id, 'rejeitada', 'Rejeitar')}</div>`,
                ),
            ),
        ) +
        (admin
          ? panel(
              '<h2>Contas e suspensão</h2>' +
                list(
                  db.usuarios.filter((x) => x.papel !== 'admin'),
                  (x) =>
                    item(
                      x.nome,
                      x.email +
                        ' · ' +
                        roleNames[x.papel] +
                        ' · ' +
                        (x.suspenso ? 'Suspensa' : 'Ativa'),
                      decisionForm(
                        'account_status',
                        x.id,
                        x.suspenso ? 'ativo' : 'suspenso',
                        x.suspenso ? 'Reativar conta' : 'Suspender conta',
                      ),
                    ),
                ),
            ) +
            panel(
              '<h2>Moderação de campanhas</h2>' +
                list(db.campanhas, (c) =>
                  item(
                    c.titulo,
                    c.descricao + ' · ' + requestStatus(c),
                    link('solicitacoes', 'Ver solicitações', 'arrow', 'btn outline small'),
                  ),
                ),
            ) +
            panel(
              '<h2>Denúncias</h2>' +
                list(db.denuncias, (r) =>
                  item(
                    r.motivo,
                    status(r.status),
                    r.status === 'pendente'
                      ? form('resolve', '', 'Resolver', r.id, 'btn outline small')
                      : '',
                  ),
                ),
            ) +
            panel(
              '<h2>Auditoria</h2>' +
                list(
                  db.auditoria.slice().reverse().slice(0, 30),
                  (r) => `<p>${datebr(r.criado)} · ${esc(r.acao)}</p>`,
                ),
            )
          : '')
      );
    }
    case 'sobre':
      return (
        `<div class="about-page">
          <section class="about-hero" aria-labelledby="about-title">
            <div class="about-intro">
              <span class="about-eyebrow">Conheça o HEMORA</span>
              <h1 id="about-title">Toda vida merece<br>um amanhã.</h1>
              <p>Unimos tecnologia e solidariedade para aproximar quem deseja doar sangue de quem precisa de apoio.</p>
              <div class="about-actions">${link('mapa', 'Encontre onde doar', 'map')}${link('campanhas', 'Conheça as campanhas', 'heart', 'btn outline')}</div>
            </div>
            <img src="assets/about-care.svg" alt="Ilustração de uma mão acolhendo uma bolsa de sangue com um coração.">
          </section>
          <section class="about-section panel about-story">
            <div>
              <span class="about-eyebrow">Nossa história</span>
              <h2>Uma ideia que nasceu para cuidar</h2>
              <p>O HEMORA nasceu como um Trabalho de Conclusão de Curso de Desenvolvimento de Sistemas da E.E. Professor Alberto Salotti, em São Paulo. A proposta surgiu da dificuldade de encontrar informações organizadas sobre locais de doação, campanhas e necessidades dos estoques sanguíneos.</p>
              <p>Queremos transformar a vontade de ajudar em ações concretas, reunindo informações em uma plataforma acessível, acolhedora e fácil de utilizar. O lema traduz nosso compromisso: cada gesto de solidariedade pode contribuir para um novo amanhã.</p>
            </div>
            <img src="assets/about-community.svg" alt="Ilustração de duas pessoas conectadas a uma instituição de saúde.">
          </section>
          <section class="about-section">
            <span class="about-eyebrow">O que nos move</span><h2>Nossos objetivos</h2>
            <div class="about-goals">
              ${[
                ['heart', 'Incentivar a doação', 'Apoiar a conscientização e incentivar a participação voluntária e recorrente.'],
                ['chart', 'Facilitar o acesso', 'Reunir estoques informados pelas instituições e facilitar a descoberta de locais de doação.'],
                ['map', 'Conectar pessoas', 'Aproximar doadores, solicitantes e instituições por meio de campanhas verificadas.'],
                ['book', 'Educar e incluir', 'Oferecer conteúdo educativo e uma experiência acessível em diferentes dispositivos.'],
              ].map(([i, t, d]) => `<article class="panel about-goal"><span class="about-symbol">${icon(i)}</span><h3>${t}</h3><p>${d}</p></article>`).join('')}
            </div>
          </section>
          <section class="about-section panel">
            <span class="about-eyebrow">Como fazemos a diferença</span><h2>Uma comunidade, quatro responsabilidades</h2>
            <div class="about-roles">
              ${[
                ['Doador', 'Consulta estoques, apoia campanhas e acompanha suas doações confirmadas.'],
                ['Solicitante', 'Cria pedidos de campanha pessoal vinculados a uma instituição.'],
                ['Instituição', 'Atualiza seus estoques, analisa campanhas e confirma registros de doação.'],
                ['Administração', 'Verifica instituições e modera a plataforma, respeitando os limites de cada perfil.'],
              ].map(([t, d], i) => `<article><span class="about-number">0${i + 1}</span><h3>${t}</h3><p>${d}</p></article>`).join('')}
            </div>
          </section>
          <section class="about-section about-values">
            <div><span class="about-eyebrow">Nosso compromisso</span><h2>Solidariedade com responsabilidade.</h2><p>Priorizamos a informação clara, a privacidade, o respeito às pessoas e a verificação institucional. Nossa visão é contribuir para uma comunicação mais próxima entre a comunidade e os serviços de hemoterapia, sem substituir o atendimento de saúde.</p></div>
            <div class="about-values-list"><span>${icon('heart')} Solidariedade</span><span>${icon('check')} Confiança</span><span>${icon('book')} Informação</span><span>${icon('user')} Inclusão</span></div>
          </section>
          <section class="about-section panel" aria-labelledby="privacidade">
            <h2 id="privacidade">Privacidade e segurança</h2>
            <p>Cuidar das pessoas vai além de incentivar a doação de sangue. No HEMORA, a sua privacidade é uma prioridade. Trabalhamos para proteger suas informações pessoais e proporcionar uma experiência segura, transparente e acolhedora. Acreditamos que a confiança e o respeito são essenciais para construir uma comunidade unida pela solidariedade.</p>
            <p>As campanhas aprovadas podem ser divulgadas publicamente para mobilizar doadores. Por isso, informações e imagens de terceiros devem ser compartilhadas somente com a devida autorização. Nunca publique documentos médicos ou informações pessoais desnecessárias.</p>
            <p>O HEMORA não integra prontuários ou sistemas hospitalares e não substitui a triagem, as orientações ou a confirmação de disponibilidade do serviço de hemoterapia. O interesse em uma campanha não garante a destinação da bolsa a um paciente. Consulte sempre a instituição responsável.</p>
          </section>
          <section class="about-section about-cta"><h2>Faça parte dessa corrente.</h2><p>Descubra as instituições, conheça campanhas e encontre uma maneira de ajudar.</p>${link(u ? 'campanhas' : 'cadastro', u ? 'Explorar campanhas' : 'Criar minha conta', 'heart', 'btn white')}</section>
        </div>`
      );
    default:
      return title('Página não encontrada') + link('home', 'Voltar ao início');
  }
}
const publicPages = [
  'home',
  'login',
  'cadastro',
  'educacao',
  'estoques',
  'instituicao',
  'mapa',
  'campanhas',
  'campanha',
  'sobre',
];
let dirty = false,
  renderedRaw = '',
  renderedUser = null;

// Monta a página e controla a navegação.
function render() {
  dirty = false;
  renderedRaw = cloudRevision();
  const u = me();
  renderedUser = u?.id || null;
  if (!u && !publicPages.includes(page)) {
    sessionStorage.setItem('hemora-flash', 'Entre para acessar esta área.');
    location.replace(url('login'));
    return;
  }
  if (page === 'gestao' && !['admin', 'instituicao'].includes(u?.papel)) {
    sessionStorage.setItem('hemora-flash', 'Área restrita.');
    location.replace(url('inicio'));
    return;
  }
  if (page === 'solicitacoes' && !['solicitante', 'instituicao', 'admin'].includes(u?.papel)) {
    location.replace(url('inicio'));
    return;
  }
  if (u && ['historico', 'carteira'].includes(page) && !canDonate(u)) {
    location.replace(url('inicio'));
    return;
  }
  if (u && !canDonate(u)) {
    delete nav.historico;
    delete nav.carteira;
  } else {
    nav.historico = ['Minha jornada', 'clock'];
    nav.carteira = ['Carteirinha', 'card'];
  }
  const pub = !u || ['home', 'login', 'cadastro'].includes(page),
    unread = userNotes(u).filter((n) => !n.lida).length;
  document.body.className = pub ? 'public' : 'dashboard';
  if (['admin', 'instituicao'].includes(u?.papel)) nav.gestao = ['Gestão', 'gear'];
  else delete nav.gestao;
  if (['solicitante', 'instituicao', 'admin'].includes(u?.papel))
    nav.solicitacoes = [
      u.papel === 'solicitante' ? 'Minhas solicitações' : 'Solicitações',
      'heart',
    ];
  else delete nav.solicitacoes;
  const menuButton = `<button class="mobile-menu iconbtn" data-menu aria-label="Abrir menu" aria-expanded="false">${icon('menu')}</button>`;
  let header = pub
    ? `<header class="public-header">${brand('home')}` +
      `${menuButton}<nav class="public-nav" id="menu">` +
      `<a href="index.html">Início</a><a href="mapa.html">Onde doar</a>` +
      `<a href="estoques.html">Estoques</a><a href="campanhas.html">Campanhas</a><a href="educacao.html">Informações</a>` +
      `<a href="sobre.html">Sobre</a>${link(u ? 'inicio' : 'login', u ? 'Meu painel' : 'Entrar', 'user')}</nav></header>`
    : `<aside class="sidebar" id="menu">${brand('inicio')}` +
      `<nav aria-label="Navegação principal">${Object.entries(nav)
        .map(
          ([k, [n, i]]) =>
            `<a href="${url(k)}` +
            `" class="${
              page === k ||
              (k === 'estoques' && page === 'instituicao') ||
              (k === 'campanhas' && page === 'campanha')
                ? 'active'
                : ''
            }` +
            `" ${
              page === k ||
              (k === 'estoques' && page === 'instituicao') ||
              (k === 'campanhas' && page === 'campanha')
                ? 'aria-current="page"'
                : ''
            }` +
            `>${icon(i)}` +
            `<span>${n}` +
            `</span>${k === 'notificacoes' && unread ? `<b class="count">${unread}</b>` : ''}</a>`,
        )
        .join('')}</nav>` +
      `<div class="sidebar-love"><img src="assets/mascot.svg" alt="">` +
      `<strong>Um gesto de amor.<br>Um amanhã de esperança.</strong></div></aside><header class="topbar">${menuButton}<a class="mobile-brand" href="inicio.html">` +
      `<img src="assets/logo.svg" alt=""> HEMORA</a><div class="top-spacer">` +
      `</div><a href="notificacoes.html" class="iconbtn" aria-label="Notificações: ${unread}` +
      ` não lidas">${icon('bell')}` +
      `${unread ? '<i class="dot"></i>' : ''}</a>` +
      `<a href="perfil.html" class="avatar" aria-label="Meu perfil">${esc(u.nome[0].toUpperCase())}</a></header>`;
  root.innerHTML =
    `<a class="skip" href="#conteudo">Pular para conteúdo</a>${header}` +
    `<main id="conteudo" tabindex="-1" class="main">${Reading.controls()}${flash ? `<div role="status" class="flash">${esc(flash)}</div>` : ''}` +
    `${content()}<footer class="footer">HEMORA • Toda vida merece um amanhã. <a href="sobre.html">Sobre e privacidade</a>` +
    `</footer>` +
    `</main>${
      !pub
        ? `<nav class="bottom-nav" aria-label="Navegação móvel">${[
            ['inicio', 'Início'],
            ['mapa', 'Mapa'],
            ['campanhas', 'Campanhas'],
            ['perfil', 'Perfil'],
          ]
            .map(
              ([k, t]) =>
                `<a href="${url(k)}` +
                `" class="${
                  page === k ||
                  (k === 'estoques' && page === 'instituicao') ||
                  (k === 'campanhas' && page === 'campanha')
                    ? 'active'
                    : ''
                }` +
                `">${icon(nav[k][1])}` +
                `<span>${t}</span></a>`,
            )
            .join('')}` +
          `<button data-menu aria-label="Mais opções" aria-expanded="false">${icon('menu')}<span>Mais</span></button></nav><a href="viva.html" class="viva-float" aria-label="Assistente VIVA">♡ ` +
          `<span>VIVA</span></a>`
        : ''
    }<div class="scrim" data-close-menu></div>`;
  bind();
  Reading.afterRender(page + location.hash);
  if (page === 'sobre' && location.hash === '#privacidade' && !window.hemoraPrivacyAnchor) {
    window.hemoraPrivacyAnchor = true;
    requestAnimationFrame(() => document.getElementById('privacidade')?.scrollIntoView({ block: 'start' }));
  }
}

// Redimensiona a imagem antes de salvar.
async function prepareCampaignImage(file) {
  if (!file || !file.size) return '';
  if (
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw Error('Selecione uma imagem JPG, PNG ou WebP de até 10 MB.');
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 40000000)
      throw Error('Imagem muito grande ou inválida.');
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d');
    let scale = Math.min(1, 760 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.8, 0.65, 0.5, 0.35]) {
      const result = canvas.toDataURL('image/jpeg', q);
      if (validCampaignImage(result)) return result;
    }
    throw Error('Não foi possível reduzir a imagem. Escolha uma foto menor.');
  } finally {
    URL.revokeObjectURL(src);
  }
}
function bindCampaignForms() {
  document.querySelectorAll('[data-campaign-form]').forEach((box) => {
    const tipo = box.querySelector('[name="tipo"]'),
      fields = box.querySelector('[data-patient-fields]'),
      file = box.querySelector('[name="foto"]'),
      preview = box.querySelector('[data-image-preview]'),
      message = box.querySelector('[data-image-message]'),
      remove = box.querySelector('[name="remover_imagem"]');
    const original = preview.getAttribute('src') || '';
    let generation = 0;
    const toggle = () => {
      fields.hidden = tipo.value !== 'paciente';
      fields.disabled = fields.hidden;
    };
    tipo.addEventListener('change', toggle);
    toggle();
    file.addEventListener('change', async () => {
      const g = ++generation;
      delete file.dataset.prepared;
      file.setCustomValidity('');
      if (remove) remove.checked = false;
      message.textContent = '';
      if (!file.files.length) {
        preview.src = original;
        preview.parentElement.hidden = !original;
        return;
      }
      try {
        const data = await prepareCampaignImage(file.files[0]);
        if (g !== generation) return;
        file.dataset.prepared = data;
        preview.src = data;
        preview.parentElement.hidden = false;
        message.textContent = 'Imagem pronta para salvar.';
      } catch (e) {
        if (g !== generation) return;
        file.setCustomValidity(e.message);
        message.textContent = e.message;
        preview.parentElement.hidden = !original;
        preview.src = original;
      }
    });
    remove?.addEventListener('change', () => {
      if (remove.checked) {
        generation++;
        file.value = '';
        file.setCustomValidity('');
        delete file.dataset.prepared;
        preview.parentElement.hidden = true;
        message.textContent = 'A imagem será removida ao salvar.';
      } else {
        preview.src = original;
        preview.parentElement.hidden = !original;
        message.textContent = '';
      }
    });
  });
}

// Eventos dos formulários e botões.
function bind() {
  bindCampaignForms();
  const donation = document.querySelector('form[data-action="donation"]');
  if (donation) {
    const inst = donation.querySelector('[name="hospital"]'),
      camp = donation.querySelector('[name="campanha"]');
    const sync = () => {
      const prior = camp.value;
      camp.innerHTML =
        '<option value="">Sem campanha</option>' +
        active()
          .filter((c) => c.hospital_id === inst.value)
          .map((c) => `<option value="${esc(c.id)}">${esc(c.titulo)}</option>`)
          .join('');
      camp.value = [...camp.options].some((o) => o.value === prior) ? prior : '';
    };
    inst.addEventListener('change', sync);
    sync();
  }
  document.querySelectorAll('form[data-action]').forEach((f) => {
    f.addEventListener('input', () => (dirty = true));
    f.addEventListener('change', () => (dirty = true));
  });
  const menu = document.querySelector('#menu');
  function setMenu(open) {
    menu?.classList.toggle('open', open);
    document
      .querySelector('.scrim')
      ?.classList.toggle('show', open && document.body.classList.contains('dashboard'));
    document
      .querySelectorAll('[data-menu]')
      .forEach((b) => b.setAttribute('aria-expanded', String(open)));
  }
  document
    .querySelectorAll('[data-menu]')
    .forEach((b) => (b.onclick = () => setMenu(!menu?.classList.contains('open'))));
  document.querySelector('[data-close-menu]').onclick = () => setMenu(false);
  document.onkeydown = (e) => {
    if (e.key === 'Escape') setMenu(false);
  };
  const norm = (s) =>
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  const search = document.querySelector('[data-filter]'),
    level = document.querySelector('[data-stock-level]'),
    bloodFilter = document.querySelector('[data-stock-blood]');
  function filterCards() {
    let count = 0;
    document.querySelectorAll('[data-search]').forEach((x) => {
      const match =
        norm(x.dataset.search).includes(norm(search?.value || '')) &&
        (!level?.value || (x.dataset.levels || '').split(' ').includes(level.value)) &&
        (!bloodFilter?.value ||
          (level?.value
            ? (x.dataset.stockPairs || '')
                .split(' ')
                .includes(bloodFilter.value + ':' + level.value)
            : (x.dataset.blood || '').split(' ').includes(bloodFilter.value)));
      x.hidden = !match;
      if (match) count++;
    });
    const empty = document.querySelector('[data-no-results]');
    if (empty) empty.hidden = count !== 0;
  }
  search?.addEventListener('input', filterCards);
  level?.addEventListener('change', filterCards);
  bloodFilter?.addEventListener('change', filterCards);
  const regRole = document.querySelector('form[data-action="register"] select[name="papel"]'),
    instFields = document.querySelector('[data-institution-fields]'),
    personFields = document.querySelector('[data-person-fields]');
  function toggleRegistration() {
    if (!regRole || !instFields) return;
    const isInstitution = regRole.value === 'instituicao';
    instFields.hidden = !isInstitution;
    instFields.disabled = !isInstitution;
    if (personFields) {
      personFields.hidden = isInstitution;
      personFields.querySelectorAll('input,select').forEach((el) => (el.disabled = isInstitution));
    }
  }
  regRole?.addEventListener('change', toggleRegistration);
  toggleRegistration();
  for (const key of ['contrast', 'large', 'motion']) {
    let enabled = localStorage.getItem('hemora-' + key) === '1';
    document.documentElement.classList.toggle(key, enabled);
    const el = document.querySelector(`[data-pref="${key}"]`);
    if (el) {
      el.checked = enabled;
      el.onchange = () => {
        localStorage.setItem('hemora-' + key, el.checked ? '1' : '0');
        document.documentElement.classList.toggle(key, el.checked);
      };
    }
  }
  document.querySelector('[data-print]')?.addEventListener('click', () => {
    document.body.classList.add('printing');
    window.print();
  });
  window.onafterprint = () => document.body.classList.remove('printing');
  document.querySelectorAll('form[data-action]').forEach(
    (f) =>
      (f.onsubmit = async (e) => {
        e.preventDefault();
        if (f.dataset.busy) return;
        f.dataset.busy = '1';
        try {
          const values = Object.fromEntries(
            [...new FormData(f)]
              .filter(([k, v]) => typeof v === 'string')
              .map(([k, v]) => [k, ['senha', 'atual', 'nova'].includes(k) ? v : v.trim()]),
          );
          const file = f.querySelector('[name="foto"]');
          if (file?.files?.length && !values.remover_imagem)
            values.imagem = file.dataset.prepared || (await prepareCampaignImage(file.files[0]));
          if (
            f.dataset.action === 'campaign_status' &&
            values.status === 'encerrado' &&
            !confirm('Cancelar ou encerrar esta campanha?')
          )
            return;
          const result = await cloudAction(f.dataset.action, values, renderedRaw);
          if (!result) return;
          if (result.page) {
            sessionStorage.setItem('hemora-flash', result.msg);
            location.href = url(result.page);
          } else {
            flash = result.msg;
            const markingNotes = f.dataset.action === 'read_notifications';
            const previousScroll = window.scrollY;
            render();
            if (markingNotes) {
              window.scrollTo(0, previousScroll);
              document.querySelector('.notification-head h2')?.focus({ preventScroll: true });
            } else document.querySelector('.flash')?.scrollIntoView({ block: 'nearest' });
            Reading.announce(result.msg);
          }
        } catch (err) {
          let el = document.querySelector('.flash');
          if (!el) {
            el = document.createElement('div');
            el.className = 'flash error';
            el.setAttribute('role', 'alert');
            document.querySelector('main').prepend(el);
          }
          el.className = 'flash error';
          el.textContent = cloudError(err);
          Reading.announce(el.textContent);
          el.scrollIntoView({ block: 'nearest' });
        } finally {
          delete f.dataset.busy;
        }
      }),
  );
}
window.hemoraRender = render;
if (['instituicao', 'campanha'].includes(page))
  window.addEventListener('hashchange', () => {
    flash = '';
    render();
    document.getElementById?.('conteudo')?.focus();
    window.scrollTo?.(0, 0);
  });

// Atualiza a tela sem apagar uma edição em andamento.
window.hemoraRefresh = () => {
  if (dirty || document.querySelector('form[data-action][data-busy]')) {
    if (!document.querySelector('[data-sync-warning]')) {
      const el = document.createElement('div');
      el.dataset.syncWarning = '1';
      el.className = 'info';
      el.textContent =
        'Registros atualizados. Seu formulário foi preservado; recarregue a página antes de enviar.';
      document.querySelector('main')?.prepend(el);
    }
    return;
  }
  render();
};
