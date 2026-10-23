# Task 104 · Falhas da main que atrapalham toda PR

Tarefa: [104 · Testes · Falhas da main que atrapalham toda PR](https://app.clickup.com/t/86e3t07uz). Plano:
`docs/superpowers/plans/2026-10-23-task-104-falhas-da-main.md`. Base: `origin/main` em `2f3d44b8` (#346), 23/10/2026.

- **Papéis:** nenhum. Só quem roda os testes e a régua (as frentes do método e o CI).
- **Telas:** nenhuma tela muda. A régua mede `RbIGx` (G05, grupo `admin`) e `qzOpN` (navbar no celular, gaveta aberta,
  grupo `corretor`), e só o **pen** e os alvos delas mudam.
- **Módulos:** os testes do site (`packages/site/{app,lib,components}`), o alvo `test` do nx do site, o apoio de teste da
  API (`packages/api/tests/support/`) e uns vinte arquivos de teste da API (os da tabela da task e os sete que a #343
  deixou contra a regra nova). Nenhum código de produção muda.
- **Fora do lugar óbvio:** o CI (`.github/workflows/ci.yml:105` roda `bun x nx run-many -t test`, que chama o comando do
  `packages/site/project.json:26`). Fora do repo: `falhas-conhecidas.md` e `projeto.md` do método e a
  `bateria.ts` das ferramentas.
- **Repos:** um só (`GabrielFpaiva/dw-aprova`), nenhum contrato entre repos.

## A linha de base de hoje (não a tabela de 18/10)

A tabela da task foi medida em 18/10, no Railway e com outro bun. Medido em 23/10 na `main` `2f3d44b8`, bun 1.4.3, com
a API no Postgres local da máquina (5440, schema `dw_aprova_104_a`; L-111):

| Item da task | Hoje | Destino |
|---|---|---|
| `lib/captura.test.ts` trava | **Não trava**: 29 testes em 0,4 s; `bun test lib` em 20 s. Também não trava na árvore de 18/10 (`a5fb6586`, 24 testes em 0,2 s; `bun test lib` em 7 s) nem na de 22/10 (`de66a7bc`). A trava era do ambiente de 18/10 (outro bun), não do arquivo | sai de `falhas-conhecidas.md`; nenhuma mudança de código |
| `mock.module('next/navigation')` vaza | **Vaza, mas só fora da ordem padrão.** `bun test --randomize --seed=2156484903 ./components ./lib`: 5 arquivos caem (`useSearchParams` em 4 `*Conectada.test.ts`, `notFound` em `lib/capas.test.ts`). `bun test ./app ./lib ./components`: 53 falhas (`usePathname` ausente: o mock de `app/dwhub/convite/[token]/page.test.tsx` não o exporta) | C-1 a C-3 |
| *(novo, #345)* `bun test app lib components` | o alvo do nx carrega `e2e/acesso-ao-app-na-campanha.spec.ts` (o filtro `app` casa por substring com "acesso-ao-**app**-na-campanha"): `Playwright Test did not expect test.describe()`, exit 1. Quebra o `site:test` do CI quando o Actions voltar | C-4 |
| API `migracaoDono` (3), `migracaoGerente` (2), `papelNoAuth` (1) | as mesmas 6. Duas causas: 3 leem `auth.users` do banco da bateria (não há schema `auth`); 3 (os dois "sem o schema auth" e o "no Auth" da 0048) criam um banco descartável copiando a `DATABASE_URL`, que leva junto o `?options=-c search_path=dw_aprova_104_a` — esse schema não existe no banco novo, e o `create table` cai em `nenhum esquema foi selecionado para criá-lo` | 3 pulam (C-7), 3 passam (C-8) |
| API `ConviteFimAFim` (4) | os mesmos 4: `ECONNREFUSED 127.0.0.1:54321` (sem Supabase Auth) | pulam (C-7) |
| API `DesativarUsuario.corrida` (2) | os mesmos 2, mas a causa é `relation "auth.users" does not exist` (o teste insere em `auth.users` à mão, `:115` e `:445`), não latência | passam (C-9) |
| API `Paginacao` A07 | **passa** no local | sai de `falhas-conhecidas.md` |
| API `SupabaseContasDeAcesso` (4), `DocumentoStorage` (15) | os mesmos: `ConnectionRefused` | pulam (C-7) |
| API `rotinas.constraints` (1) | o mesmo: `cron.job` não existe | pula (C-7) |
| *(da `falhas-conhecidas`)* `ConfirmarAnexo.corrida` (1) | falha sempre (3 de 3), mas por `FALHA_NO_ARMAZENAMENTO`: o 1º `describe` usa o storage real do `SHARED_REGISTRY`; não é corrida | passa (C-10) |
| *(da `falhas-conhecidas`)* `AbrirProcessoCaixa.corrida`, `NegociacaoDoCorretor` | **passam** no local | saem de `falhas-conhecidas.md` |
| régua `admin` · `RbIGx` | 1 tile, (1260,480), ΔE 12,16: a legenda "· fixo por enquanto" num 3º item (o pen não a desenha; os outros dois tiles dela já estão na allowlist) | C-12 |
| régua `corretor` · `ANxCt` | o `ANxCt` (G04) é do grupo **`perfil`**, não do `corretor` (`fidelity.config.json`). Medido no `perfil` (23/10): 0,9758, **40 tiles** — o pen ficou atrás das tasks que mudaram a tela (descrições de "Solicitação ao Gerente" 106.5, "Conformidade" task 69, "Consulta de crédito" task 65; o aviso do WhatsApp, task 92; o subtítulo; as linhas "Lead enviado" 63, "Follow-up mensal" 71, "Formulário para assinar" 03 e "Carteira recebida" 98). Achado na execução | C-17 |
| *(novo)* régua `corretor` · `qzOpN` | 5 tiles na linha y=420: o "Sair" direto na gaveta (106-A, C-A7, #322, `bb5bea31`) não está no pen | C-11 |

**Bateria da API inteira no local** (`dw_aprova_104_a`, 23/10 18:15): 4346 pass, 43 fail, 19 arquivos. São os 10
acima e **mais 9 novos, da #343** ("permitir gerente operar como corretor", Gabriel, mesclada em 23/10 19:28 UTC sem
rodar a suíte — o corpo da PR diz isso): os testes "o Gerente não…" ficaram contra a regra nova.

| Arquivo | Teste que falha | Hoje |
|---|---|---|
| `src/hub/usecases/NovaNegociacao.test.ts` | "só o corretor lê" | o Gerente passa (`papeis` ganhou `GERENTE`) |
| `src/hub/usecases/SimulacaoDoCorretor.test.ts` | "só o corretor lê: o correspondente tem a C02, e o Gerente não simula" | idem |
| `src/interesse/usecases/InteresseUsecases.test.ts` | "só o corretor registra: o Gerente não opera o funil" | idem |
| `src/negociacao/usecases/AbrirNegociacaoDireta.test.ts` | "só o corretor abre" | idem |
| `src/negociacao/usecases/IniciarNegociacao.test.ts` | "o Gerente não inicia negociação" | idem |
| `src/negociacao/usecases/NegociacaoUsecases.test.ts` | "o Gerente não avança etapa" | recebe `FINANCIAMENTO_SO_PELA_SINALIZACAO` em vez de `NAO_AUTORIZADO` |
| `src/visita/usecases/VisitaUsecases.test.ts` | "o Gerente não agenda visita" | idem |
| `src/cliente/usecases/DeclararEstadoCivil.test.ts` | "o Gerente lê, não escreve" | o Gerente escreve (`papeis` com `GERENTE`). Estava na linha de base e ficou fora desta tabela até os portões finais (a lista foi lida cortada) |
| `src/cliente/usecases/DeclararRenda.test.ts` | "o Gerente lê, não escreve" | idem |
| `src/negociacao/usecases/IniciarNegociacao.corrida.test.ts` | "duas requisições simultâneas na mesma unidade…" | o perdedor recebe `INTERESSE_NAO_ESTA_PRONTO`, fora da lista `UNIDADE_JA_EM_NEGOCIACAO`, `UNIDADE_INDISPONIVEL`. **Causa medida (T8b):** a 2ª chamada espera ~80 ms pela 2ª conexão do pool frio e chega depois de o vencedor encerrar o interesse dela; falha igual em todos os commits desde 29/09 (bisect sem culpado). Correção: aquecer o pool dentro do teste, logo antes da corrida (o pool fecha conexão ociosa em 10 s) |

Os outros usecases da #343 (`CancelarVisita`, `ReagendarVisita`,
`RegistrarDesfecho`, `DrizzleLeiturasDoCorretor`, `DrizzleLeiturasDoHub`) não têm teste falhando. → C-15, C-16.

Fora desta task (não estão na tabela nem nos grupos `admin`/`corretor`, e cada um pede investigação própria): e2e
`landing.spec.ts:400`, `storybook/celular.spec.ts` B16, réguas `landing` e `acesso`. Continuam em
`falhas-conhecidas.md`. Também fora, por não falharem (achado da pré-revisão): testes que passam calados sem o recurso,
em forma de `if (existe) return` (`LimiteDoBucket.test.ts:19,82,141`, `RegrasOperacionais.test.ts:244`) ou de
`describe.skipIf` sem o nome do recurso (`SerasaConsultaCreditoProvider.integration.test.ts:9`,
`DiditProvaDeVidaProvider.integration.test.ts:11`). São a mesma classe do D-3 e podem migrar para o `soCom` numa task
de manutenção.

## Decisões

| # | Decisão | Decidido por |
|---|---|---|
| D-1 | Teste que falha por **defeito do próprio teste** (URL herdada, insert cru em `auth.users`, storage real onde a pergunta é a trava) é corrigido para **passar** sem o recurso. Pular fica só para quem precisa do recurso de verdade. | advisor |
| D-2 | O pulo é **só fora do CI**. Com `CI` definido (o GitHub Actions define `CI=true`), recurso faltando **falha** o arquivo com a mensagem do recurso: o único ambiente que tem `auth`, Supabase e `pg_cron` nunca pula calado. O Actions está parado (cobrança, desde 09/10), então ninguém veria um detector errado pulando no CI. | advisor |
| D-3 | O pulo **diz o recurso**: o arquivo avisa uma vez no stderr (`PULADO (falta <recurso>): <caminho>`), o resumo do bun conta `N skip`, e o título do teste pulado ganha ` · pulado (falta <recurso>)` (o bun 1.4.3 não imprime o título do pulado com a saída num pipe; ele aparece no `--reporter=junit`). Nada passa calado. | advisor (texto da task); prova corrigida na pré-revisão |
| D-4 | O mock de `next/navigation` passa por **um helper único**, que exporta a superfície inteira do módulo (a real, sobrescrita pelo que o teste pede). Um teste estático recusa `mock.module('next/navigation'` fora do helper. | advisor (opção da task) |
| D-5 | O alvo do nx vira `bun test ./app ./lib ./components ./next.config.test.ts` (caminho, não filtro de substring; o `./` é o que o bun trata como caminho em qualquer SO). O `next.config.test.ts` (5 testes, passam) não rodava em alvo nenhum (achado da pré-revisão). Entra **depois** de C-1: com `./app` primeiro, a ordem expõe o vazamento. | orquestradora |
| D-6 | `qzOpN`: a correção é no **pen** (o "Sair" da gaveta é produto decidido na 106, C-A7). | advisor · **CONTESTÁVEL PELO P.O.** |
| D-7 | `RbIGx`: a correção é no **pen** (a legenda "· fixo por enquanto" nos itens que a tela marca, como a spec `2026-09-23-regras-operacionais-design.md` declarou), e as duas entradas da allowlist do `RbIGx` **saem** (`scripts/fidelity/allowlists.ts:16-26`, cujo comentário diz "sai quando o pen ganhar o estado fixo"). Se o reexport derivar o antialias fora da caixa mudada (lista §8, `qBToN`), o fallback é manter a allowlist e acrescentar (1260,480) com o mesmo `why`, dizendo a deriva. **Ajuste na execução (revisão, 23/10):** a deriva veio (abaixo, C-13), mas a allowlist do `RbIGx` não cobre mais nada — com os alvos derivados, a régua dá 0 tiles aceitos por ela e 0 reprovando —, então ela sai mesmo assim; o fallback vale só se a deriva fizer um tile reprovar ou ser aceito pela allowlist. | advisor · **CONTESTÁVEL PELO P.O.**; ajuste: orquestradora |
| D-8 | Uma PR só: não há PR aberta que toque `design/dw-hub.pen` (conferido em 23/10: nenhuma PR aberta; a frente 103-a não commita o pen). | orquestradora |
| D-9 | Os testes da #343 entram nesta task (falha nova da `main` que atrapalha toda PR). O teste "o Gerente não X" passa a provar a regra da #343 (o Gerente faz X) e mantém a recusa de quem continua de fora (correspondente, financeiro), com um comentário citando a #343. Nenhum código de produção muda: se a investigação achar defeito de código (o `IniciarNegociacao.corrida`, por exemplo), ele não se corrige aqui; vai à PR como observação e o teste fica marcado na `falhas-conhecidas.md` com a causa. A regra da #343 contradiz a fonte da verdade nº 1 (`2026-09-23-hub-sem-admin-design.md`: o Gerente vê todos os clientes, só leitura); como a PR é do próprio P.O., os testes seguem a #343, e a pergunta vai à seção "Para o P.O." do painel. | orquestradora · **CONTESTÁVEL PELO P.O.** |
| D-10 | `Supabase local` só vale junto com o schema `auth` no banco do teste: `SupabaseContasDeAcesso` e `ConviteFimAFim` leem `auth.users` pelo `DATABASE_URL`. Com um Supabase de pé e o banco da frente sem `auth`, eles pulam, em vez de falhar e criar contas no Auth que respondeu. | ts-revisor (pré-revisão) |

## Inventário

### Site

- **Mocks de `next/navigation`** (32 arquivos, padrão `mock.module('next/navigation'`):
  `app/dwhub/convite/[token]/page.test.tsx:5` (exporta `useSearchParams` com a `consulta` mutável e `useRouter` com
  `push`; **sem** `usePathname`); `lib/hub/mensagensDeAcao.test.ts:3`; `components/hub/correspondente/`
  `CadastrarSimulacao.test.tsx:5`, `Documento.test.tsx:5`, `Processo.test.tsx:5`, `RegistrarRetorno.test.tsx:5`,
  `VisaoGeral.test.tsx:5`; `components/hub/corretor/` `Clientes.test.tsx:5`, `conectadas/DocumentosConectada.test.ts:3`,
  `Documentos.test.tsx:5`, `FilaDePreAprovacoes.test.tsx:4`, `Interesses.test.tsx:5`, `Leads.test.tsx:5`,
  `Negociacao.test.tsx:5`, `NovaNegociacao.test.tsx:4`, `PreAprovacao.test.tsx:4`; `components/hub/`
  `DialogoDeManterVenda.test.tsx:4`, `dialogosAMao.test.tsx:7`, `MenuDePerfilNaGaveta.test.tsx:6`,
  `regrasDeAtribuicao.test.tsx:5`, `SinoDeNotificacoes.test.tsx:4`, `notificacoes/Notificacoes.test.tsx:5`,
  `perfil/MeuPerfil.test.tsx:4`; `components/hub/gerente/` `Auditoria.test.tsx:5`, `Cliente.test.tsx:6`,
  `Clientes.test.tsx:5`, `Desempenho.test.tsx:5`, `Equipe.test.tsx:5`, `Financiamentos.test.tsx:5`, `Leads.test.tsx:6`,
  `Negociacao.test.tsx:5`, `NovoCliente.test.tsx:5`. Os do `*.tsx` exportam `usePathname` + `useRouter: () => ({})`.
- **Quem cai sem o símbolo** (seed 2156484903): `components/hub/corretor/conectadas/LeadsConectada.test.ts`,
  `…/corretor/conectadas/VisaoGeralConectada.test.ts`, `…/correspondente/conectadas/VisaoGeralConectada.test.ts`,
  `…/gerente/conectadas/ClientesConectada.test.ts` (`useSearchParams`), `lib/capas.test.ts` (`notFound`). Usam
  `useSearchParams`: `lib/hub/useFiltrosNaUrl.ts`, `components/hub/correspondente/conectadas/{Processo,RegistrarRetorno}Conectada.tsx`,
  `components/hub/gerente/conectadas/LeadsConectada.tsx` e páginas de `app/dwhub/(protegido)/`.
- **Alvo do nx:** `packages/site/project.json:26` (`bun test app lib components`). Texto que descreve o comando:
  `docs/lp-anuncios-dw.md:62` é relato datado de outra task (fica); o `projeto.md` do método, linha "testes do site".

### API

- **Lê `auth.users` no banco da bateria** (pula sem o schema `auth`): `src/equipe/migracaoDono.test.ts:72` ("o papel no
  Auth acompanha, quando existe o schema auth") e `:92` ("no Auth, o claim de admin antigo…"); `src/equipe/papelNoAuth.test.ts:25`
  (o `describe` inteiro, 1 teste).
- **Supabase local** (pula sem ele): `src/equipe/usecases/ConviteFimAFim.test.ts:23` (4), `src/shared/auth/SupabaseContasDeAcesso.test.ts:20`
  (4), `src/shared/storage/DocumentoStorage.test.ts:202` (o `contrato('SupabaseDocumentoStorage', …)`, 11; o do mock, `:201`,
  continua rodando) e `:204` ("bucket privado", 4).
- **`pg_cron`** (pula sem ele): `src/shared/db/drizzle/schema/rotinas.constraints.test.ts:138`.
- **Banco descartável com o `search_path` herdado:** `src/equipe/migracaoDono.test.ts:120-138` (`new URL(DATABASE_URL)`,
  troca só o `pathname`) e `src/equipe/migracaoGerente.test.ts:45-47` (`numBancoDescartavel`, usado em `:127` e `:156`).
- **Insert cru em `auth.users`:** `src/equipe/usecases/DesativarUsuario.corrida.test.ts:115` e `:445`. O apoio já resolve
  isso: `tests/support/semear.ts:234-253` (`semearContaDeAcesso`, que só insere quando `to_regclass('auth.users')` existe).
- **Storage real no teste de trava:** `src/documento/usecases/ConfirmarAnexo.corrida.test.ts:63-69` (o 2º `describe`,
  `:116-120`, já registra `MockDocumentoStorage`).
- **Apoio:** `tests/support/index.ts` (reexporta), `tests/setup.ts` (preload; nada muda), `bunfig.toml`.
- **Sem grafo para os testes:** os arquivos mudados são folhas (testes) e um apoio novo; os consumidores são os próprios
  testes listados. Consumidores conferidos por `grep`, não por grafo.

### Régua e pen

- `RbIGx` no grupo `admin` (`fidelity.config.json`), alvo `design/telas/RbIGx.png`, story
  `hub-admin-g05-regras-operacionais--g-05`; allowlist `scripts/fidelity/allowlists.ts:16-26` ((300,540), (1260,360)).
- `qzOpN` no grupo `corretor` (`fidelity.config.json:198`), alvo `design/telas/qzOpN.png`, story
  `hub-corretor-navbar-no-celular--gaveta-aberta`; no pen, a `nav` `UJx2I` (altura 402) com o bloco `SRPsY` (busca, sino,
  "Novo lead", avatar). O "Sair" da tela: `components/hub/Navbar.tsx` (gaveta, `data-gaveta`).
- Pen pela CLI headless (`metodo-tres-saberes/projetos/dw-aprova/ferramentas/pen/penx.sh`), script guardado em
  `ferramentas/pen/pen-104-*.txt`; nunca `bun fidelity:pen export`.

## Critérios

Lista de revisão aplicada: §8 (régua: alvo reexportado deriva; allowlist com a causa certa), §10 (reintroduza o bug e
veja o teste falhar; título que promete mais do que testa), §11 (spec com config própria que a config padrão pega).

- **C-1** · `packages/site/lib/testes/navegacao.ts`: `mockarNavegacao({ pathname?, router?, searchParams? })` chama
  `mock.module('next/navigation', …)` com **todas** as exportações do `next/navigation` real, sobrescrevendo
  `usePathname`, `useRouter` e `useSearchParams` (`searchParams` aceita função, para a `consulta` mutável do convite).
  Prova: `lib/testes/navegacao.test.ts` confere que toda chave de `Object.keys(await import('next/navigation'))` real
  existe no mock montado. · D-4
- **C-2** · Os 32 arquivos do inventário usam `mockarNavegacao`, com os mesmos valores de hoje. Um teste estático
  (`lib/testes/navegacao.test.ts`) falha se algum `*.test.ts(x)` de `app/`, `lib/` ou `components/` casar a regex
  ``mock\.module\(\s*['"`]next/navigation`` fora de `lib/testes/navegacao.ts` e `lib/testes/navegacao.test.ts`, e diz o
  arquivo. Vermelho: devolver um arquivo ao mock direto. · lista §10 (reintroduza o bug)
- **C-3** · `bun test --randomize --seed=2156484903 ./components ./lib` e `bun test ./app ./lib ./components` saem com 0
  falhas (hoje 5 e 53), e mais três seeds aleatórios, com o seed escrito no relato. · task, item 2
- **C-4** · `packages/site/project.json:26` roda `bun test ./app ./lib ./components ./next.config.test.ts`; `bun x nx run site:test` não carrega
  nenhum arquivo de `e2e/` (zero linhas "e2e" na saída) e sai 0. Vermelho: o comando de hoje sai 1 com o erro do
  Playwright. · lista §11 (spec que a config padrão pega)
- **C-5** `[lógica]` · `packages/api/tests/support/recursos.ts`, `soCom(recursos, caminho)` (e a sonda
  `temRecurso(recurso)`), para `'schema auth'` (`to_regclass('auth.users')`), `'pg_cron'` (`to_regclass('cron.job')`) e
  `'Supabase local'` (qualquer resposta HTTP de `SUPABASE_URL` em até 2 s; recusa de conexão ou prazo = falta).
  `recursos` é um recurso ou uma lista; falta = o primeiro da lista que falta. A sonda é memoizada por recurso. A
  tabela: todos presentes → `describe`/`it` normais, em qualquer ambiente; algum ausente e **sem** `CI` →
  `describe.skip`/`it.skip` com o título `<título> · pulado (falta <recurso>)` (os argumentos seguintes repassados, o
  prazo do `it` inclusive) e **um** aviso por arquivo (`PULADO (falta <recurso>): <caminho>`, chave = `import.meta.path`);
  algum ausente **com** `CI` (qualquer valor não vazio) → lança `Error('O CI precisa de <recurso> (<caminho>): o teste
  não pode ser pulado aqui.')` ao carregar o arquivo. Prova: `tests/support/recursos.test.ts` pela função pura
  `escolher(...)` com `describe`/`it`/aviso falsos injetados (o bun 1.4.3 não espia `describe.skip`): os três ramos, o
  título, o repasse do prazo e o aviso único. · D-2, D-3, D-10
- **C-6** · Os sítios "pula" do inventário usam `soCom`, e só eles: migracaoDono `:72` e `:92` (`it`, `'schema auth'`),
  papelNoAuth `:25` (`'schema auth'`), ConviteFimAFim `:23` e SupabaseContasDeAcesso `:20` (`['Supabase local',
  'schema auth']`, D-10), rotinas `:138` (`it`, `'pg_cron'`), e no DocumentoStorage só os testes que usam a rede: os 11 do
  `contrato('SupabaseDocumentoStorage')` que não são de `CHAVE_INVALIDA` (os 3 de chave inválida — "recusa baixar chave
  inválida", "recusa caminho com acento", "recusa caminho vazio" — rodam, porque a validação é local,
  `DocumentoStorage.ts:21`) e os 4 do "bucket privado" que chamam o Storage ("exige a configuração em vez de assinar
  contra um destino vazio", teste do construtor, roda). O `contrato('MockDocumentoStorage')` e os outros testes desses
  arquivos rodam como hoje. · task, item 3; D-1
- **C-7** · Nenhum teste do inventário passa calado: no local o resumo dos 6 arquivos dá exatamente 27 `skip` (schema auth
  3: migracaoDono 2, papelNoAuth 1; Supabase local 23: ConviteFimAFim 4, SupabaseContasDeAcesso 4, DocumentoStorage 15;
  pg_cron 1) e 0 fail, com uma linha `PULADO (falta …): <caminho>` no stderr por arquivo; com `CI=true` e sem os recursos,
  cada um dos 6 falha com a mensagem do C-5. · D-2, D-3
- **C-8** · O banco descartável de `migracaoDono.test.ts` e de `migracaoGerente.test.ts` (`numBancoDescartavel`) tira o
  parâmetro `options` da URL copiada (`url.searchParams.delete('options')`), com uma linha de comentário dizendo por quê.
  No local passam os três ("sem o schema auth" ×2 e "no Auth, o claim DONO vira GERENTE"). Vermelho: sem o `delete`,
  `nenhum esquema foi selecionado`. · D-1
- **C-9** · `DesativarUsuario.corrida.test.ts:115` e `:445` semeiam a conta com `semearContaDeAcesso` (sem o insert cru);
  os dois testes passam no local e continuam criando a conta onde `auth.users` existe. · D-1
- **C-10** · O 1º `describe` de `ConfirmarAnexo.corrida.test.ts` registra `MockDocumentoStorage` como o 2º já faz; "dois
  anexos simultâneos…" passa no local 3 de 3. O comentário do `describe` (`:52-56`, hoje velho) passa a dizer o que
  acontece: quem serializa as duas chamadas é a trava da negociação (`IniciarAnexo.ts:72`, `findByIdTravada`), antes do
  `findVivoDoTipo` (`:138`); o índice `documento_tipo_vivo_unico` é a última defesa; o storage só entra depois da
  transação (`:226`), e o mock tira o Supabase da pergunta. O critério promete só "passa sem o Supabase". · D-1
- **C-11** · Pen `qzOpN`: a gaveta desenha o "Sair" como a tela (ícone, texto e cor do `Navbar.tsx` na gaveta, a posição
  medida na story), com tokens do pen. Alvo reexportado; `bun fidelity --group corretor` sai 0. · D-6
- **C-12** · Pen `RbIGx`: a legenda "· fixo por enquanto" nos itens que a tela marca; alvo reexportado; as entradas do
  `RbIGx` saem de `allowlists.ts`; `bun fidelity --group admin` sai 0. · D-7
- **C-13** · Os alvos reexportados (`RbIGx.png`, `qzOpN.png`) só mudam dentro da caixa do que o pen mudou: diff com o PNG
  da `main` fora dessa caixa = 0 pixels, ou a deriva dita no relato (e, no `RbIGx`, o fallback do D-7). · lista §8
  **Medido (23/10):** os três alvos (`qzOpN`, `RbIGx`, `ANxCt`) saíram pela CLI headless do Pen (`penx.sh`) e os da
  `main` por outro caminho; fora da caixa mudada, o antialias de todo o texto deriva: `qzOpN` y<420 Δ médio 5,1 (527 px
  com Δ>32), `RbIGx` y<180 Δ médio 3,5 (920 px), `ANxCt` y<100 Δ médio 2,5 (349 px); a revisão mediu 44 833 px na navbar
  do `RbIGx` e 32 408 na do `ANxCt`, Δ máximo 91. Nenhum tile reprova por isso: `admin` 10 itens, `corretor` 33 e
  `perfil` 4, todos com 0 tiles reprovando. Quem reexportar um destes alvos pelo outro caminho vê a deriva de volta.
- **C-14** (fora do repo, depois da PR) · `falhas-conhecidas.md` sem as linhas que saíram, com as que ficam reconferidas
  em 23/10 no local; `projeto.md` com o comando dos testes do site (`./app ./lib ./components ./next.config.test.ts`); os
  overlays `implementador-tela.md` e `verificador.md` sem "`lib/captura.test.ts` trava" e "`components` junto com `lib`
  vaza"; a `bateria.ts` soma os `skip` e lista as linhas `PULADO (falta …)` no resumo.
- **C-17** · Pen `ANxCt`: os textos e as 4 linhas novas da G04 como a tela os mostra (`lib/hub/alertas.ts`,
  `components/hub/perfil/Alertas.tsx`); alvo reexportado; `bun fidelity --group perfil` sai 0. A navbar (logo da #310)
  fica como está. · D-6 (mesma regra: a tela é o produto decidido; o pen acompanha)
- **C-15** · Os 7 testes "o Gerente não…/só o corretor…" da tabela da #343 provam a regra nova: o Gerente faz a ação, e
  quem continua de fora (o correspondente; o financeiro, onde o teste já o cobre) continua recusado com `NAO_AUTORIZADO`.
  Título e corpo dizem a mesma coisa (lista §10, "título promete mais"), com um comentário citando a #343. Os 7 arquivos
  saem 0 no local. · D-9
- **C-16** · `IniciarNegociacao.corrida`: causa medida (3 rodadas no local e 1 na `dw-aprova-base-main` atualizada para
  `2f3d44b8~` antes da #343, ou o commit que a introduziu por `git bisect`). Se o teste estava velho por uma decisão
  registrada (spec, PR), o teste se alinha a ela e passa; se é defeito de código, o teste não muda, a causa vai à
  `falhas-conhecidas.md` e à PR como observação. · D-9

Não há ação nova de tela, então não há matriz de estados. Não há migration, flag nem variável nova.
