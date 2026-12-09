# HEMORA 0.6.4 — Firebase / Live Server

Projeto: hemora-d8495. Interface HTML/CSS/JS da versão 0.5.5, com Firebase Authentication e Cloud Firestore. Não há servidor PHP, XAMPP, instalação npm ou cartão de crédito necessário para executar o site. A internet é necessária. Não existe fallback para contas locais: falhas de acesso são exibidas.

## Atualização 0.6.4

- Redação de privacidade aprovada, com linguagem acolhedora e institucional.

## Atualização 0.6.3

- Texto de privacidade da página Sobre Nós em linguagem institucional, sem detalhes sobre a infraestrutura tecnológica.

## Atualização 0.6.2

- Remoção da seção de identificação dos integrantes e do professor orientador da página Sobre Nós.

## Atualização 0.6.1

- Página Sobre Nós ampliada, com ilustrações locais, história, objetivos, perfis e privacidade.
- Leitura em voz alta opcional, persistente no navegador. Em Configurações > Acessibilidade, ative **Modo de leitura em voz alta**. A página inicia a leitura do conteúdo principal; cliques e foco por teclado anunciam controles e textos. É possível reler, pausar, retomar e desativar pelo painel em qualquer página. A leitura não vocaliza senhas nem valores digitados. O recurso complementa, mas não substitui leitores de tela. Dependendo do navegador, será necessário tocar em Retomar leitura após navegar para autorizar o áudio.
- Notificações com lista completa, estado escrito, layout consistente e marcação em lote através do marcador de leitura já existente no perfil, sem alterar todos os documentos. Avisos operacionais derivados refletem o estado atual dos registros; não são um arquivo histórico permanente.
- Botão Entrar posicionado mais abaixo no painel e com largura completa no formulário de login.

Para quem já utiliza a versão 0.6.0: substitua os arquivos pelo novo pacote e abra o Live Server usando o mesmo endereço e porta. O projeto Firebase e as regras permanecem iguais; não apague dados nem recrie contas. Não é necessário publicar regras novamente se as da 0.6.0 já estiverem instaladas.

## 1. Configurar o Firebase Console

1. Acesse https://console.firebase.google.com/ e escolha **hemora-d8495**.
2. Em Authentication > Sign-in method, habilite E-mail/senha (não o link sem senha).
3. Em Authentication > Settings > Authorized domains, inclua `localhost` e `127.0.0.1` separadamente, sem porta ou protocolo.
4. Em Firestore Database, confirme que o banco é `(default)` (Standard).
5. Abra a aba **Rules / Regras** do Firestore. Substitua o conteúdo pelo arquivo `firestore.rules` desta pasta. Clique em **Publicar**.
   - Não use regras que permitam ler e escrever tudo. Não publique dados reais durante os testes.
   - Para publicar também as isenções de indexação opcionais em `firestore.indexes.json`, use Firebase CLI: `firebase login` e `firebase deploy --only firestore --project hemora-d8495`. O deploy não é obrigatório para o protótipo; as consultas usam filtros de igualdade.
6. Extraia o ZIP, abra a pasta HEMORA_v0.6.4 no VS Code, clique com botão direito em index.html > Open with Live Server. Não abra via file://.
7. Antes de uma implantação pública, valide as regras no Emulator Suite e execute todos os testes abaixo.

## 2. Criar o primeiro administrador (uma única vez)

Por segurança, o cadastro público não permite criar administradores. Não é possível importar a antiga conta administrativa nem o seu hash de senha. Faça bootstrap via o console, que exige sua própria autorização de proprietário do Firebase.

1. No HEMORA, cadastre uma conta nova como **Doador**, usando e-mail e senha exclusivos de teste. Saia da conta.
2. Em Authentication > Users, copie o UID da conta criada (não copie o e-mail).
3. Em Firestore Database > Data, abra a coleção `usuarios` e o documento cujo ID é o UID copiado.
4. Edite somente o campo **papel** (string), trocando de `doador` para `admin`. Salve.
5. Abra a coleção `vinculos` e o documento com o MESMO UID. Troque o campo **papel** (string) de `doador` para `admin`. Salve.
6. Confirme que os dois documentos têm os mesmos campos id, papel, rev e suspenso (false); o valor rev não precisa ser alterado. Volte ao HEMORA e entre.
7. Deve aparecer o painel Gestão. Nunca compartilhe a senha administrativa.

Faça essa mudança apenas pelo console autorizado. Nunca adicione funções de promoção ou senha de administrador ao front-end.

## 3. Teste integrado recomendado

A base começa vazia; os exemplos e contas locais da 0.5.5 não são enviados à nuvem.
Cadastre uma instituição com dados de teste (não dados de pacientes reais). Em outra aba/instância, entre como administrador, aprove a instituição em Gestão. Depois:
- Cadastre um solicitante; selecione a instituição aprovada e envie campanha de pessoa com dados fictícios e prazo futuro.
- Confirme que a campanha não aparece no catálogo público antes da aprovação.
- Entre como instituição responsável, aprove a solicitação e confira a campanha em outro dispositivo.
- Cadastre segunda instituição, aprove-a; tente abrir e moderar campanha de terceiros e confirme a ausência dos controles.
- Como solicitante, tente editar e cancelar campanha própria e verifique que não pode operar campanhas alheias nem criar campanha institucional.
- Como instituição, crie campanha institucional e publique pelo painel de solicitações.
- Atualize todos os tipos sanguíneos; verifique em Estoques em outra janela.
- Cadastre doador, registre doação, confirme como responsável institucional e consulte histórico/carteirinha.
- Teste a suspensão de usuário/instituição pelo administrador, a reativação e necessidade de nova análise.
- Verifique a alteração de senha, os avisos, o quiz e o fechamento de sessão.
- Teste tentativa de gravação direta não autorizada com SDK ou Emulator Suite, não apenas a visibilidade dos botões.
- O sistema atualiza registros ao abrir/recarregar a página, ao retornar o foco e periodicamente (30 s). Alterações concorrentes podem exigir recarregar antes de enviar.
- Para testar duas contas simultaneamente, use perfis separados ou janelas anônimas. O Firebase mantém a sessão por aba (uma aba duplicada pode herdar a sessão inicial).
- Exclusão: transfira os vínculos institucionais antes de excluir a conta; os documentos pessoais e campanhas próprias são retirados. Uma referência opaca suspensa permanece para evitar recriação indevida. A eliminação de credenciais e de quaisquer dados residuais precisa ser conferida pelo responsável no console.
- Não existe botão de reset global: apagar dados da nuvem é uma operação administrativa deliberada. Não apague registros reais para testar.

## 4. Arquitetura

| Coleção | Uso |
|---|---|
| usuarios | Perfis privados (cada titular e administrador), identificador UID do Authentication |
| vinculos | Identificador opaco, papel, estado e revisão; leitura por ID para validar titularidade |
| hospitais | Instituições, responsáveis e situação da aprovação |
| estoques | Um documento por instituição e tipo sanguíneo |
| campanhas | Pedidos e campanhas; visibilidade do autor, responsável, moderador ou público após aprovação |
| doacoes | Registros do usuário e da instituição responsável |
| interessados | Interesse do próprio usuário por campanha |
| respostas_quiz | Respostas individuais |
| notificacoes | Avisos privados persistidos; avisos operacionais também derivados de registros autorizados |
| denuncias | Denúncias privadas, moderação administrativa |
| auditoria | Registro auxiliar de ações; não é trilha inviolável de segurança |
 
O Firebase Authentication mantém as senhas fora do Firestore. As regras protegem as funções por papel e vínculo; o navegador não possui credencial administrativa. A API key Web é parte da configuração pública, não uma chave de serviço. Os documentos são separados, evitando um banco inteiro acessível ao cliente. Atualizações usam lotes atômicos e revisão por documento; alterações concorrentes são recusadas. Preferências locais de acessibilidade permanecem no navegador. Não há sincronização de dados locais antigos.

Imagens de campanhas são JPEG reduzidas a até 240.000 caracteres e gravadas no próprio documento de campanha; não utilizamos Cloud Storage (exige plano Blaze). Não use fotos ou informações clínicas reais no ambiente de apresentação. Para uso institucional real, separar metadados públicos de dados sensíveis, usar armazenamento próprio com autorização, verificação de identidade, consentimento comprovado, política de retenção, limitação de abuso, recuperação de senha, processos de auditoria backend e testes independentes são requisitos adicionais. Este pacote não substitui sistema de hemoterapia, validação LGPD ou auditoria de segurança.

## 5. Testes e escopo

`tests/teste-logica.cjs` verifica regras de negócio no JavaScript com dados isolados; `tests/regras-emulador.mjs` é uma suíte de integração com as regras Firestore. Não é necessária conta de serviço para o uso normal. Não inclua credenciais privadas na pasta do projeto. Consulte o arquivo TESTES.md para o estado de validação.
