# Validação da versão 0.6.2

A revisão 0.6.2 retira a seção da equipe da página Sobre Nós. O teste de regressão verifica a ausência dessa seção e a preservação da privacidade e das ilustrações.

## Histórico da versão 0.6.1

## Testes desta atualização

- Verificação sintática de JavaScript e teste de lógica original (node tests/teste-logica.cjs).
- Testes isolados em Node (node tests/regressao-v061.cjs): 425 notificações, todas renderizadas no modelo HTML; marcação de todas sem alteração dos documentos individuais; isolamento entre contas, aviso novo não lido; existência das ilustrações locais, privacidade e separação entre login e cadastro.
- Controlador de voz com DOM e síntese simulados: leitura longa sem corte de 3.500 caracteres, troca de página, clique, pausa/retomada, proteção de senha, não reinício em atualização da mesma página, tratamento de bloqueio de áudio e preferência persistida.
- O teste de navegador tests/interface-v061.cjs foi preparado, mas o executável Chromium não estava disponível neste ambiente. A validação visual, a reprodução de áudio real e o Firebase em produção seguem pendentes.

Para repetir o teste de interface opcional, instale Playwright e Chromium em um ambiente local: npm install --no-save playwright; npx playwright install chromium; node tests/interface-v061.cjs. O script usa dados de teste e substitui o adaptador Firebase apenas durante o teste; não acessa o banco real. A síntese de voz é simulada no teste.

As regras Firestore e a configuração Firebase da versão anterior não foram modificadas.

---

# Validação da versão 0.6.0

Realizada em ambiente isolado, sem gravar nenhum dado no projeto hemora-d8495.

## Resultados observados

- Node.js: verificação sintática de data.js, app.js e firebase.js — passou.
- Teste de lógica (node tests/teste-logica.cjs) — passou.
- Todas as páginas HTML fazem referência ao adaptador Firebase — passou.
- Firebase Emulator Suite (Firestore 1.22.0 / SDK Web 12.0.0): suíte tests/regras-emulador.mjs — 4 grupos passaram, incluindo registro institucional em lote, bloqueio de autopromoção, privacidade de perfis, proibição de alteração de estoque por outra instituição, autoria de campanhas, aprovação apenas institucional, consultas públicas restritas, revisões, doação e suspensão.
- Navegador Chromium headless, Authentication e Firestore emuladores, SDK 12.0.0 empacotado localmente no ambiente de teste: cadastro doador e promoção pela área administrativa do emulador; cadastro de instituição e aprovação; estoque visível a visitante; novo solicitante e pedido privado; aprovação institucional e visualização pública em quatro sessões de navegador — passou.

A suíte de regras contém gravações intencionalmente negadas; mensagens PERMISSION_DENIED durante esses casos são esperadas.

## Repetir no emulador local (opcional)
Instale Node.js e Java 21. Na pasta do projeto:
```sh
npm install --no-save firebase@12.0.0 @firebase/rules-unit-testing@5 firebase-tools
npx firebase emulators:exec --only firestore --project demo-hemora "node tests/regras-emulador.mjs"
node tests/teste-logica.cjs
```
O prefixo demo-hemora evita apontar testes para o banco real. Não execute testes destrutivos no seu projeto Firebase.

## Ainda pendente
- Publicação das regras pelo proprietário do projeto e validação no projeto real.
- Teste da conexão pelo Live Server com o CDN e o domínio autorizado do usuário.
- Testes de carga, auditoria de segurança independente e implantação institucional. Use dados fictícios no TCC.
- O protótipo utiliza leitura periódica dos dados autorizados e não possui serviço de notificações push, backend de auditoria inviolável, verificação documental ou integração hospitalar. A cota gratuita depende do volume de consultas e documentos, e o limite de lotes restringe operações grandes; produção exige paginação/limites adicionais e backend para processos críticos.

## Revisão de formatação

As funcionalidades e a configuração Firebase permanecem iguais à versão 0.6.0. Foram reorganizados HTML, CSS, JavaScript, JSON e as regras do Firestore, com comentários curtos em português. As regras mantêm os mesmos tokens (exceto espaços e comentários). Os testes de lógica, regras e navegação foram executados novamente com sucesso.
