'use strict';

// Leitura opcional: não substitui o leitor de tela do dispositivo.
const Reading = (() => {
  const engine = window.speechSynthesis;
  const supported = !!engine && typeof window.SpeechSynthesisUtterance === 'function';
  const key = 'hemora-reading';
  const pauseKey = 'hemora-reading-paused';
  const get = (storage, k) => {
    try { return storage === 'local' ? localStorage.getItem(k) : sessionStorage.getItem(k); }
    catch { return null; }
  };
  const set = (storage, k, v) => {
    try { (storage === 'local' ? localStorage : sessionStorage).setItem(k, v); }
    catch { /* A preferência continua válida nesta página. */ }
  };
  let enabled = supported && get('local', key) === '1';
  let paused = get('session', pauseKey) === '1';
  let lastPage = null;
  let serial = 0;
  let current = null;
  let startTimer = null;
  let resumeText = [];
  let speaking = false;
  let waiting = false;
  let lastFocus = null;
  let lastFocusTime = 0;
  const controlSelector = 'a,button,input,textarea,select,summary,[role="button"],[role="link"]';
  const textSelector = 'h1,h2,h3,h4,h5,h6,p,li,dd,dt,th,td,figcaption,blockquote,legend,small,strong,span';
  const ignored = '[hidden],[aria-hidden="true"],[data-reading-controls],script,style,noscript,.print-only,footer';
  const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();

  // Ignora conteúdo oculto, menus fechados e campos de senha.
  function visible(el) {
    if (!el || el.closest(ignored)) return false;
    const details = el.closest('details:not([open])');
    if (details && !el.closest('summary')) return false;
    const style = getComputedStyle(el);
    return style.visibility !== 'hidden' && style.display !== 'none' && el.getClientRects().length > 0;
  }
  function name(el) {
    const labelled = el.getAttribute('aria-labelledby');
    if (labelled) {
      const value = clean(labelled.split(/\s+/).map((id) => document.getElementById(id)?.textContent).join(' '));
      if (value) return value;
    }
    const explicit = clean(el.getAttribute('aria-label'));
    if (explicit) return explicit;
    if (el.labels?.length) {
      return clean(Array.from(el.labels).map((label) => {
        const copy = label.cloneNode(true);
        copy.querySelectorAll('input,select,textarea,button,[hidden],[aria-hidden="true"]').forEach((n) => n.remove());
        return copy.textContent;
      }).join(' '));
    }
    return clean(el.innerText || el.getAttribute('alt') || el.getAttribute('title') || el.getAttribute('placeholder'));
  }

  function describe(el) {
    if (!visible(el)) return '';
    const label = name(el);
    const tag = el.tagName;
    if (tag === 'INPUT') {
      const type = el.type;
      if (type === 'hidden') return '';
      if (type === 'password') return (label || 'Senha') + ', campo de senha.';
      if (type === 'checkbox' || type === 'radio')
        return (label || 'Opção') + (el.checked ? ', marcado.' : ', desmarcado.');
      if (['submit', 'button', 'reset'].includes(type)) return (label || 'Botão') + ', botão.';
      return (label || 'Campo de edição') + ', campo de edição.';
    }
    if (tag === 'TEXTAREA') return (label || 'Texto') + ', campo de edição.';
    if (tag === 'SELECT') return (label || 'Seleção') + ', lista de opções.';
    if (tag === 'BUTTON' || el.getAttribute('role') === 'button')
      return (label || 'Botão') + (el.disabled ? ', botão indisponível.' : ', botão.');
    if (tag === 'A') return (label || 'Link') + ', link.';
    if (tag === 'SUMMARY') return label + (el.parentElement.open ? ', expandido.' : ', recolhido.');
    if (tag === 'IMG') return clean(el.alt);
    return clean(el.innerText);
  }

  function pageText() {
    const main = document.querySelector('main');
    if (!main) return [];
    const result = [];
    let buffer = '';
    const flush = () => {
      if (clean(buffer)) result.push(clean(buffer));
      buffer = '';
    };
    function walk(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        if (visible(node.parentElement)) buffer += ' ' + node.textContent;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || !visible(node)) return;
      // O rótulo de formulário é lido junto com o controle, não duas vezes.
      if (node.tagName === 'LABEL' && node.querySelector('input,select,textarea')) {
        flush();
        const value = describe(node.querySelector('input,select,textarea'));
        if (value) result.push(value);
        return;
      }
      if (node.matches(controlSelector + ',img')) {
        flush();
        const value = describe(node);
        if (value) result.push(value);
        return;
      }
      const block = /^(H[1-6]|P|LI|DT|DD|DIV|SECTION|ARTICLE|UL|OL|FIELDSET|LEGEND|TD|TH|FIGCAPTION|BLOCKQUOTE|BR|HR)$/.test(node.tagName);
      if (block) flush();
      node.childNodes.forEach(walk);
      if (block) flush();
    }
    walk(main);
    flush();
    return result;
  }

  // Divide textos longos em partes pequenas, sem cortar o conteúdo.
  function chunks(parts) {
    const result = [];
    for (const part of parts) {
      let rest = clean(part);
      while (rest.length > 210) {
        let end = rest.lastIndexOf(' ', 210);
        if (end < 1) end = 210;
        result.push(rest.slice(0, end));
        rest = rest.slice(end).trim();
      }
      if (rest) result.push(rest);
    }
    return result;
  }

  function updateControls() {
    document.querySelectorAll('[data-reading-controls]').forEach((el) => {
      el.hidden = !enabled;
    });
    const toggle = document.querySelector('[data-reading-toggle]');
    if (toggle) {
      toggle.checked = enabled;
      toggle.disabled = !supported;
    }
    document.querySelectorAll('[data-reading-page]').forEach((el) => {
      el.disabled = !supported;
    });
    document.querySelectorAll('[data-reading-pause]').forEach((el) => {
      el.disabled = !enabled;
      el.textContent = paused || waiting ? 'Retomar leitura' : 'Pausar leitura';
    });
    document.querySelectorAll('[data-reading-status]').forEach((el) => {
      const status = !supported ? 'Leitura em voz alta indisponível neste navegador.'
        : waiting ? 'Toque em Retomar leitura para permitir o áudio neste navegador.'
        : paused ? 'Leitura pausada.' : enabled ? 'Modo de leitura ativo.' : 'Modo de leitura desativado.';
      if (el.textContent !== status) el.textContent = status;
    });
  }

  function stop() {
    serial++;
    clearTimeout(startTimer);
    speaking = false;
    current = null;
    if (supported) engine.cancel();
  }

  function read(parts) {
    if (!enabled || paused || !supported) return;
    stop();
    const queue = chunks(parts);
    if (!queue.length) return;
    resumeText = queue.slice();
    const id = serial;
    const voice = engine.getVoices().find((v) => v.lang.toLowerCase() === 'pt-br')
      || engine.getVoices().find((v) => v.lang.toLowerCase().startsWith('pt'));
    function next() {
      if (id !== serial || paused || !enabled) return;
      const text = queue.shift();
      if (!text) {
        current = null;
        speaking = false;
        resumeText = [];
        return;
      }
      resumeText = [text, ...queue];
      const utterance = new SpeechSynthesisUtterance(text);
      current = utterance;
      utterance.lang = 'pt-BR';
      if (voice) utterance.voice = voice;
      utterance.rate = 1;
      utterance.onstart = () => {
        if (id !== serial) return;
        clearTimeout(startTimer);
        waiting = false;
        speaking = true;
        updateControls();
      };
      utterance.onend = () => { clearTimeout(startTimer); next(); };
      utterance.onerror = (event) => {
        if (id !== serial || ['canceled', 'interrupted'].includes(event.error)) return;
        clearTimeout(startTimer);
        waiting = true;
        speaking = false;
        current = null;
        updateControls();
      };
      startTimer = setTimeout(() => {
        if (id !== serial || current !== utterance) return;
        stop();
        waiting = true;
        updateControls();
      }, 3000);
      try { engine.speak(utterance); }
      catch {
        clearTimeout(startTimer);
        waiting = true;
        updateControls();
      }
    }
    next();
  }
  function readPage() {
    waiting = false;
    const content = pageText();
    read(content);
    updateControls();
  }
  function enable(value, start = true) {
    enabled = supported && value;
    paused = false;
    waiting = false;
    set('local', key, enabled ? '1' : '0');
    set('session', pauseKey, '0');
    if (!enabled) {
      stop();
      resumeText = [];
    }
    updateControls();
    if (enabled && start) readPage();
  }
  function pauseOrResume() {
    if (!enabled) return;
    if (paused || waiting) {
      paused = false;
      waiting = false;
      set('session', pauseKey, '0');
      if (resumeText.length) read(resumeText);
      else readPage();
    } else {
      paused = true;
      stop();
      set('session', pauseKey, '1');
    }
    updateControls();
  }
  function controls() {
    return `<div class="reading-toolbar" role="region" aria-label="Controles de leitura em voz alta" data-reading-controls ${enabled ? '' : 'hidden'}>
      <div><strong>Leitura em voz alta</strong><span data-reading-status role="status"></span></div>
      <div class="reading-toolbar-actions">
        <button type="button" class="btn small outline" data-reading-page>Ler página</button>
        <button type="button" class="btn small outline" data-reading-pause>Pausar leitura</button>
        <button type="button" class="btn small outline" data-reading-off>Desativar</button>
      </div></div>`;
  }
  function announce(value) {
    if (value && enabled && !paused) read([value]);
  }
  function afterRender(id) {
    updateControls();
    if (id !== lastPage) {
      lastPage = id;
      if (enabled && !paused) readPage();
    }
    // Uma atualização de dados não reinicia a leitura da página.
  }

  // Os eventos são registrados uma única vez, inclusive após redesenhar a interface.
  document.addEventListener('change', (event) => {
    const el = event.target;
    if (el.matches('[data-reading-toggle]')) {
      enable(el.checked);
      return;
    }
    if (el.matches('select') && enabled && !paused && visible(el)) {
      const option = el.selectedOptions[0];
      announce(name(el) + ': ' + clean(option?.textContent));
    }
  });
  document.addEventListener('click', (event) => {
    const el = event.target instanceof Element ? event.target : event.target.parentElement;
    if (!el) return;
    if (el.closest('[data-reading-page]')) {
      if (!enabled) enable(true, false);
      paused = false;
      set('session', pauseKey, '0');
      readPage();
      return;
    }
    if (el.closest('[data-reading-pause]')) { pauseOrResume(); return; }
    if (el.closest('[data-reading-off]')) { enable(false); return; }
    if (!enabled || paused || el.closest('[data-reading-toggle],[data-reading-controls]')) return;
    const label = el.closest('label');
    const target = el.closest(controlSelector) || (label?.control) || el.closest('img,' + textSelector);
    if (!target || !visible(target)) return;
    if (target.matches('input[type="checkbox"],input[type="radio"]')) {
      // O clique do rótulo também dispara o clique do controle nativo.
      if (el !== target) return;
    }
    const value = describe(target);
    if (value && (target !== lastFocus || Date.now() - lastFocusTime > 400 || target.matches('input[type="checkbox"],input[type="radio"],summary')))
      announce(value);
  });
  document.addEventListener('focusin', (event) => {
    const el = event.target;
    if (!enabled || paused || !el.matches(controlSelector) || el.closest('[data-reading-controls],[data-reading-toggle]') || !el.matches(':focus-visible')) return;
    lastFocus = el;
    lastFocusTime = Date.now();
    announce(describe(el));
  });
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    enabled = supported && get('local', key) === '1';
    paused = get('session', pauseKey) === '1';
    updateControls();
    if (enabled && !paused) readPage();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && speaking) {
      stop();
      waiting = true;
    }
    updateControls();
  });
  return { controls, afterRender, announce };
})();
