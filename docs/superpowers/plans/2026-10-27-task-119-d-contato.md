# Plano · task 119 · entrega D (119.5 nome e WhatsApp no começo do cadastro)

Spec: `docs/superpowers/specs/2026-10-27-task-119-ajustes-do-gabriel-design.md` (C-D1 a C-D5, D-2, D-3, D-13).
Frente `dw-aprova-119-d`, branch `feat/task-119-d-contato`, de `docs/task-119-spec`. Schema `dw_aprova_119_d`; executores
em paralelo com `_1`, `_2`; app e2e `APP_E2E_PORTA_BASE=3340`. Cinco tasks.

Portões por arquivo: o executor lista os testes que importam o que ele muda (`grep -l <símbolo> src` ou o grafo), até
~10 arquivos, direto com `bun --env-file=<seu env> test <arquivos>`; nunca a pasta de uma área inteira.

## D1 · A regra do contato em toda `telaAtual`

- **Agente:** ts-implementador + overlay api. **Modelo:** opus (a regra decide a tela de todo cliente, em cinco respostas).
- **Depende de:** nada.
- **Files:** `packages/api/src/jornada/enums/TelaId.ts` (`DADOS_DE_CONTATO = '05K-dados-de-contato'`);
  `jornada/objects/telaNoApp.ts` e `telaNoApp.test.ts` (existe, 30 linhas: estender); `jornada/usecases/ObterJornada.ts`,
  `AvaliarCreditoDaJornada.ts`, `CriarConta.ts` (só a saída), `EnviarParaAnalise.ts` (carrega o cliente nos dois
  caminhos), `InformarRenda.ts` e os testes deles que fixam a `telaAtual`; `packages/app/src/lib/telas.ts`
  (`[DADOS_DE_CONTATO]: '/contato'`, para o `Record<TelaId, string>` compilar) e `telas.test.ts`.
- **Interfaces:** produz `telaNoApp(jornada, identidadeLigada, contato: { nome: string | null; telefone: string | null })`
  e a rota `/contato` no mapa do app (a tela da rota é da D3).
- **Critérios:** C-D1 `[lógica]` (tabela estado × contato no teste: os 15 estados × {os dois, sem nome, sem telefone,
  nenhum, vazio, só espaços} × identidade ligada/desligada).
- **Portão:** `cd packages/api && bun --env-file=.env.test.119-1.local test src/jornada/objects/telaNoApp.test.ts` + os
  testes dos cinco usecases; `cd packages/app && bun test src/lib/telas.test.ts && bun x tsc --noEmit`.

## D2 · `POST /jornada/contato` e a conta sem corpo

- **Agente:** ts-implementador + overlay api. **Modelo:** sonnet.
- **Depende de:** D1 (`telaNoApp`; `CriarConta.ts`).
- **Files:** `jornada/usecases/InformarContatoDaJornada.ts` (novo, `name = 'contato_informado'`) e `.test.ts`;
  `jornada/handlers/external.ts`; `jornada/usecases/CriarConta.ts` (corpo tudo-ou-nada, `CONTATO_NAO_INFORMADO`);
  `jornada/errors` (o código novo); `shared/auditoria/acoes.ts` (`contato_informado`, `dados: {}`);
  `packages/site/lib/hub/leituraDaAuditoria.ts` (título "Nome e WhatsApp informados no app") e o teste dele; os testes
  de `CriarConta`; o teste HTTP da jornada.
- **Critérios:** C-D2, C-D3.
- **Portão:** `cd packages/api && bun --env-file=.env.test.119-1.local test src/jornada/usecases/InformarContatoDaJornada.test.ts`
  + os testes de `CriarConta` e o HTTP da jornada + `src/shared/auditoria/acoes.test.ts` (se existir);
  `bun test ./packages/site/lib/hub/leituraDaAuditoria.test.ts` da raiz (sem banco).
- **Passos:** vermelho: contato em `EM_ANALISE` grava e a próxima `telaAtual` sai da regra; telefone de um lead de
  captura sem cliente → grava no cliente, sem cópia no lead, sem 409 (D-13); travas cliente → lead `FOR UPDATE`;
  auditoria `contato_informado` sem nome nem telefone; conta sem corpo com e sem contato; `{ nome }` sozinho → 400; conta
  com corpo igual a hoje.

## D3 · App: a tela do contato e a 05H

- **Agente:** ts-implementador + overlay tela. **Modelo:** sonnet.
- **Depende de:** D1 (o `TelaId.DADOS_DE_CONTATO` e o mapa `/contato` no `telas.ts`).
- **Files:** `src/api/rotasDaApi.ts` (`informarContato`, `criarConta` sem corpo), `src/api/tipos.ts`, `src/api/erros.ts`
  (`CONTATO_NAO_INFORMADO`); `src/rotas/arvore.tsx` (rota `/contato`); `src/rotas/preaprovacao.tsx` (`RotaDaConta` sem o
  passo 'conta'; a rota do contato, com "Sair" pelo encerramento de sessão de hoje); `src/lib/faixa.ts` e o teste
  (`DADOS_DE_CONTATO` → "Complete seus dados", leva a `/contato`); `src/telas/CriarConta.tsx` → `DadosDeContato.tsx` e a
  story; `src/telas/PreAprovacaoAprovada.tsx` e a story; `src/rotas/montadas.test.tsx` (`:2887-2894` e casos novos);
  `src/lib/whatsapp.test.ts:16` (comentário "o WhatsApp da 05K"); o texto do botão que vai a `/` depois do código (a 06
  e o que mais o executor achar por `navegar('/'` / `navegar({ to: '/'`); `packages/app/fidelity.config.json`;
  `design/dw-aprova-e-hub.pen`, `design/telas-app/aQA7X.png`, `Wq5C9.png` e o script
  `<pasta do método>/projetos/dw-aprova/ferramentas/pen/pen-119-d-contato.txt`.
- **Critérios:** C-D4.
- **Portão:** `cd packages/app && bun test src/rotas/montadas.test.tsx src/lib/telas.test.ts src/lib/faixa.test.ts
  src/telas/DadosDeContato.test.tsx src/telas/PreAprovacaoAprovada.test.tsx` (os que existirem) e `bun fidelity --group
  app-preaprovacao` (código 0).

## D4 · B16: o WhatsApp do cliente em análise

- **Agente:** ts-implementador + overlay tela (API e site). **Modelo:** sonnet.
- **Depende de:** nada.
- **Files:** `packages/api/src/jornada/usecases/ObterPreAprovacao.ts`, `jornada/repositories/LeiturasDaPreAprovacao.ts`,
  `DrizzleLeiturasDaPreAprovacao.ts` (e o `Mock*`, se houver) e `PreAprovacao.test.ts`; no site, o componente da B16 e o
  conectado dele (o executor acha pela rota `pre-aprovacoes/[clienteId]` e cola os caminhos no relatório), o tipo da
  resposta, o teste e a story; `design/dw-hub.pen`, `design/telas/y2F4k.png`, `RhGrt.png` e o script
  `<pasta do método>/projetos/dw-aprova/ferramentas/pen/pen-119-d-b16.txt`.
- **Critérios:** C-D5 (com `'telefone' in resposta`; deriva medida fora da caixa no export).
- **Portão:** `cd packages/api && bun --env-file=.env.test.119-2.local test src/jornada/usecases/PreAprovacao.test.ts`;
  os testes do componente da B16 da raiz (sem banco, caminho com `./`); `bun fidelity --group hub-preaprovacao` (código 0).

## D5 · e2e do cadastro

- **Agente:** ts-testador-e2e + overlay. **Modelo:** sonnet.
- **Depende de:** D2 e D3.
- **Files:** `packages/app/e2e/contato.spec.ts` (novo); `e2e/apoio.ts:66-80` (`entrarComClienteNovoPeloLink` preenche o
  contato); `e2e/preaprovacao.spec.ts` (`:69-73`, a 05H sem "Criar meu acesso") e `e2e/identidade.spec.ts` (os usos do
  apoio).
- **Critérios:** C-D4 (cliente novo: código → tela do contato → segue; cliente em análise sem nome abre o app e cai no
  contato; 05H → "Ver apartamentos" → Explorar; telefone de um lead de captura não recusa; "Sair" sai).
- **Portão:** `cd packages/app && APP_E2E_PORTA_BASE=3340 PLAYWRIGHT_CHANNEL=chrome bun e2e/rodar.ts e2e/contato.spec.ts
  e2e/preaprovacao.spec.ts e2e/identidade.spec.ts`.
