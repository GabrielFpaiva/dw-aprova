# 53 · Hub · Leads do Dono — design

> Pedido do Gabriel (30/09): "a conta de dono também ter a aba de ver os leads de prioridade".
> A A02 · Leads para recuperar era do admin e saiu na fase 2E (`plans/2026-09-25-hub-sem-admin-fase-2e.md`,
> "O que sai"), porque o Dono não a herdou. Esta task a traz de volta para o Dono, só leitura.
> Referências de linha da `origin/main` em `9a97a085`.

## Como é hoje

- **A fila de leads só existe para o corretor.** `/dwhub/leads` é a B02 (Meus leads), com
  `ExigePapel papeis={['CORRETOR']}` (`site/app/dwhub/(protegido)/leads/page.tsx`), lendo
  `GET /hub/corretor/leads` (`LeadsDoCorretor`, recortada em `cliente.corretor_id`).
- **O menu do Dono não tem Leads:** `AREAS_DO_DONO = ['visao-geral', 'clientes', 'equipe', 'imoveis']`
  (`site/components/hub/Navbar.tsx:33`), que o `ExigePapel` põe em `AreasDoPapel` e o `NAVBAR_DO_DONO`
  (`site/components/hub/dono/navbar.ts`) repassa às telas dele.
- **O que saiu na 2E** (`f01e76f7` na API, `b1c2f253` no site): `FilaDeLeads` e `GET /hub/admin/leads`;
  `admin/LeadsParaRecuperar`, `LeadsConectada` e a story com `pen: 'lQNyh'`. O teste
  `hub/handlers/rotas.test.ts` prova que `/hub/admin/leads` responde 404 desde então.
- **O prazo** "lead sem contato" é a regra `lead_sem_contato_dias` (G05, editável, default 2;
  `regras-operacionais-design.md:76`), lida por `prazosVigentes()`. Hoje só a B01 a usa.
- **Pen:** o nó `lQNyh` (A02 · Admin — leads para recuperar) saiu do `design/dw-hub.pen`; a última
  versão que o tem é `5727a11d`. Esta task segue esse nó, lido de lá, sem régua (o app Pen não existe
  no ambiente dos agentes).

## Decisões

1. **A rota é `/dwhub/leads`, respondendo por papel.** O Dono vê a fila da imobiliária; o corretor
   continua vendo a B02. É o padrão das telas que dois papéis abrem com conteúdo diferente:
   `/dwhub/clientes` (A03 do Dono e do correspondente, B04 do corretor), `/dwhub/clientes/[id]` (A04 e
   B16) e `/dwhub/imoveis` (A09 e B10). Uma rota nova (`/dwhub/leads-da-imobiliaria`) deixaria a
   área "Leads" do menu com dois destinos. Correspondente continua fora (vai para "sem permissão").
2. **A leitura é nova e do Dono: `GET /hub/dono/leads`** (`LeadsDoDono`, `papeis = [DONO]`), no prefixo
   da visão geral do Dono (`/hub/dono/visao-geral`). `/hub/admin/leads` continua 404: o que volta não é
   a leitura do admin, e o teste da 2E segue valendo.
3. **O Dono vê e não opera (decisão 11).** Nada de "Registrar contato" nem "Liberar"; a navbar desta
   tela sai sem o botão verde. O "Novo lead" do Dono (task 18, #151) fica na visão geral, onde nasceu
   (pergunta 3). A linha leva à A04 do cliente
   (`/dwhub/clientes/:id`), que o Dono já abre (`ExigePapel papeis={['DONO', 'CORRETOR']}`).
4. **O menu ganha "Leads" numa lista só.** `AREAS_DO_DONO` (`Navbar.tsx`) passa a
   `visao-geral · leads · clientes · equipe · imoveis`, e é ela que o `NAVBAR_DO_DONO`, o `ExigePapel` e
   a B14 do Dono (`dono/NovoCliente.tsx`, `/dwhub/clientes/novo`, que o Dono abre) usam. A primeira
   versão pôs a lista nova só em `dono/navbar.ts`, e a B14 do Dono ficou sem Leads (review da #157).
5. **Os estados da fila são os da A02:** `NOVO`, `CONTATO_PENDENTE`, `CONTATO_REALIZADO`,
   `EM_AVALIACAO`, `RECUPERADO` (`ESTADOS_DA_FILA`). `SEM_POSSIBILIDADE` fica de fora: é o encerrado,
   e quem o reabre é o corretor, na B02. Quem já tem negociação viva sai da fila (a régua da A02 e da B02).

## A leitura (`GET /hub/dono/leads?estado=&corretor=&busca=`)

- **Recorte:** todos os corretores. `corretor=<uuid>` recorta **tudo** (lista, contagem e
  indicadores); `estado` filtra só a lista; `busca` (trecho do nome ou dígitos do CPF, até 100) filtra só
  a lista. A contagem das abas é sempre do recorte inteiro, como na B02.
- **Espera** = desde a última mudança de estado (`lead.updated_at`), como na B02.
- **Vencendo o prazo** = `CONTATO_PENDENTE` com `updated_at` antes de `agora − lead_sem_contato_dias`.
  O prazo é lido a cada leitura (`prazosVigentes`), então a mudança na G05 vale na hora.
- **Ordem:** primeiro os vencendo o prazo, do mais parado ao menos parado; depois os outros, o mais
  antigo primeiro; desempate pelo id (lição da task 42: ordem sem desempate troca linhas entre
  leituras). Corte em 50, como as outras listas do Hub (a paginação é a task 42); a prioridade fica
  sempre dentro do corte.
- **Linha:** `id`, `clienteId`, `cliente`, `cpf` mascarado (`mascararCpf`), `corretor` (nome do dono da
  carteira, `cliente.corretor_id`; null se o cliente não tem), `esperandoDesdeEm`, `estado`,
  `vencendoOPrazo`, `motivoDoBloqueio: null` (sem fonte no domínio, a mesma lacuna da A02).
- **Indicadores:** `naFila` (+ `novosNaSemana`, pela criação), `contatoPendente` (+ `vencendoOPrazo`),
  `recuperadosNoMes` (`RECUPERADO` com `liberado_em` no mês civil; + `recuperadosSobreContatados`, o %
  de recuperados entre os que já passaram do contato). E `prazoDeContatoDias`, para a tela dizer o prazo.
- **`corretores`:** as opções do filtro — os corretores ativos e os inativos que ainda têm lead na fila.

## A tela (A02 do Dono, nó `lQNyh`)

- Cabeçalho "Leads para recuperar", subtítulo do pen, e o `Seletor` "Todos os corretores" com as opções
  (o `Seletor` da main, sem mudança). Corretor na URL (`?corretor=<uuid>`), como a task 20 (PR #153)
  faz na A03; a aba e a busca também (`?estado=`, `?busca=`).
- Três indicadores: **LEADS NA FILA** ("N novos esta semana"), **CONTATO PENDENTE** ("N vencendo o
  prazo"), **RECUPERADOS NO MÊS** ("N% dos contatados"). O pen dizia "LEADS BLOQUEADOS" no primeiro;
  a fila tem também o recuperado, que não está bloqueado (pergunta 1).
- Abas: Todos, Novo, Contato pendente, Contato realizado, Em avaliação, Recuperado, com contagem.
- Painel "Fila de leads", subtítulo "Vencendo o prazo de N dias primeiro, depois o mais antigo".
  Colunas do pen: LEAD, CPF, MOTIVO DO BLOQUEIO, CORRETOR, ESPERA, STATUS. O "Exportar" do pen não
  entra (não há exportação; pendência de produto).
- **Destaque da prioridade:** na linha vencendo o prazo, o status é o selo "Vencendo o prazo" (tom
  `danger`) e a espera sai em `$danger`. O "Contato pendente" dentro do prazo fica no tom `warn`.
- Vazio: "Nenhum lead na fila.", "Nenhum lead nesta situação.", "Nenhum lead deste corretor.",
  "Nenhum lead com esse nome ou CPF.". Erro e carregamento pelo `EstadoDaTela`, com o esqueleto
  `A02` (lista com 3 indicadores).

## Divergência com o pen

O pen desenha o item Leads da navbar `b001Qn` (`VbuHa`) com `enabled: false` nas telas do Dono e na
G06, que usam `AREAS_DO_DONO`. Com Leads no menu, Clientes, Equipe e Imóveis andam uma casa, e a régua
reprovava os tiles do menu em 14 nós: `GdHgq`, `zJlsH`, `Vnnm7`, `Hznv4`, `xjBPH`, `MPaej`, `yr68K`,
`m4HQL`, `FZBr5`, `xU4S6`, `R3Y4K` (grupo `dono`) e `DzIRS`, `E5xGb`, `wJTBY` (G06, grupo `perfil`).

Até o pen ligar o item, os tiles que a aba mudou estão declarados no `ITEM_TILE_ALLOWLIST`
(`scripts/fidelity/allowlists.ts`), nó a nó. Foram medidos contra a mesma tela sem Leads, e com a
entrada cada nó volta exatamente aos tiles que já reprovava antes. A entrada sai quando o `VbuHa` for
ligado nesses nós no `dw-hub.pen`, com os alvos reexportados (task 36, item 11).

## Fora do escopo

- Qualquer ação sobre o lead pelo Dono (decisão 11).
- "Exportar", o motivo do bloqueio (sem fonte) e a paginação (task 42).
- O nó `lQNyh` voltar ao pen como "Dono" (é da fase de limpeza do pen).

## Perguntas para o Gabriel

1. O primeiro indicador: "LEADS NA FILA" (o que ele conta) ou "LEADS BLOQUEADOS" (o pen antigo)?
2. O Dono deveria ver também o `SEM_POSSIBILIDADE` (numa aba "Encerrados"), para saber o que o corretor
   desistiu? Hoje fica de fora, como na A02.
3. O "Novo lead" do Dono (#151) mora na visão geral. Ele deveria aparecer também na navbar desta
   fila, que é onde o lead recém-cadastrado vai estar?

## Pronto quando

- **API (Postgres, teste antes):** recorte de todos os corretores com o nome do corretor; filtro por
  corretor recorta lista, contagem e indicadores; ordem da prioridade; prazo editável (5 dias salvos:
  o parado há 4 não vence, o de 6 vence); 403 (`NAO_AUTORIZADO`) para corretor e correspondente; CPF
  mascarado; busca; quem tem negociação viva e o `SEM_POSSIBILIDADE` fora. A rota existe e exige sessão.
- **Site:** componente com stories de dado fixo (padrão, filtrado por corretor, vazio, carregando);
  conectada via `useLeitura`; `/dwhub/leads` por papel; esqueleto `A02`; e2e com `page.route`.
- `tsc`, bateria da API, `bun test app lib components`, e2e novo, celular, percurso da reunião, lint.
