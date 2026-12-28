# Aba Tráfego (130.6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a gerente vê, por campanha, o gasto e o que voltou em contatos, leads, visitas e contratos, na aba e na esteira.

**Architecture:** agregado novo `trafego` na API. O banco guarda o que a Meta informa; uma função pura liga o lead à campanha e faz as contas a cada leitura. A leitura da Meta fica atrás de `LeitorDeAnuncios`, só com mock nesta PR.

**Tech Stack:** Bun, Hono, Drizzle, tsyringe-neo, Zod; Next, Storybook, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-28-task-130-6-aba-trafego-design.md`

## Global Constraints

- Testes da API só de `packages/api`, com `DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres?options=-c%20search_path%3Daba_trafego'`. Nunca o `.env` da raiz.
- `biome check --write` só nos arquivos mexidos; import de token de DI leva o `biome-ignore` de `useImportType`.
- Commits em inglês, sem trailer. Domínio em português. Playwright com `PLAYWRIGHT_PORT=3172`.
- Dinheiro em centavos inteiros. Mês civil de Fortaleza (`Mes`). Só `GERENTE` vê gasto e custo.
- Nada em produção chama a Meta nesta PR: o `LeitorDeAnuncios` não entra no registro `real`.

## Review Focus

1. Título de anúncio cortado em 120 caracteres ou ausente: o id ainda liga (Task 1).
2. Meta já lida, mês sem gasto nenhum: "R$ 0" e "sem lead", sem divisão por zero (Task 1).
3. Miniatura da Meta vencida: entra o ícone, sem imagem quebrada (Task 5).
4. API antiga sem `trafego` na esteira: a tela abre sem a coluna (Task 6).
5. Campanha da URL que não existe mais: a tela abre zerada e deixa limpar o filtro (Task 5).

---

### Task 1: Ligação e contas (funções puras)

**Files:** Create `packages/api/src/trafego/objects/{sinalDeAnuncio,montarTrafego,index}.ts` e os `.test.ts`.

**Interfaces (produz):**
- `sinalDeAnuncio(o: { anuncio: string | null; campanha: string | null; link: string | null }): SinalDeAnuncio | null`, com `SinalDeAnuncio = { porta: 'DUDA' | 'PAGINA'; anuncioId: string | null; campanhaId: string | null }`
- `ligar(sinal: SinalDeAnuncio, catalogo: CatalogoDaMeta): string | null`, com `CatalogoDaMeta = { campanhas: { id; nome; noAr: boolean; imagem: string | null }[]; anuncios: { id; campanhaId }[] }`. Recebe o índice pronto de `indexar(catalogo)` para não varrer por lead.
- `FatosDoTrafego = { catalogo; lidaEm: Date | null; gastos: { campanhaId; centavos }[]; contatosDaDuda: { anuncioId: string }[]; leads: { id; chegouEm: Date; anuncio; campanha; link; visitou: boolean; assinou: boolean }[] }`
- `montarTrafego(fatos, dias: string[], campanha?: string): TrafegoMontado`, com `Numeros = { investido: number | null; contatos; leads; visitas; contratos: number; custoPorLead; custoPorVisita; custoPorContrato: number | null }` e `TrafegoMontado = { lidaEm; noAr: number; total: Numeros; campanhas: (Numeros & { id; nome; noAr; imagem })[]; porDia: { dia: string; duda: number; pagina: number }[]; opcoes: { id; nome }[] }`
- `NAO_IDENTIFICADA = 'NAO_IDENTIFICADA'` é o id da linha sem ligação (nome vazio; quem escreve é o site).

- [ ] Testes de `sinalDeAnuncio`: `'120212 · Título'` sem link é DUDA; `'120212'` sozinho também; texto sem id é nulo; página com `campanha: '120212'`, com `anuncio: '120212'` e com `utm_medium=paid_social` em palavras são PAGINA; bio (`utm_campaign=bio`), link de corretor, link malformado e `'12345'` (5 dígitos) são nulos.
- [ ] Testes de `montarTrafego`: anúncio vence campanha; anúncio desconhecido cai na campanha; sem ligação cai em `NAO_IDENTIFICADA`, por último, com gasto e custos nulos; soma das linhas igual ao total; custo arredondado ao centavo; zero leads dá custo nulo; `lidaEm` nulo dá investido nulo; mês sem gasto dá 0; campanha fora do ar sem número não aparece; filtro recorta total, linhas e dias, e `opcoes` fica inteira; dia de Fortaleza às 23h.
- [ ] Ver falhar, implementar, ver passar: `bun test src/trafego/objects`.
- [ ] Commit `feat(trafego): link leads to campaigns and add up the numbers`.

### Task 2: Tabelas e gravação da leitura

**Files:** Create `packages/api/src/shared/db/drizzle/schema/trafego.ts`, a migration `0088_*`, `packages/api/src/trafego/repositories/{LeitorDeAnuncios,MockLeitorDeAnuncios,TrafegoRepository,DrizzleTrafegoRepository,index}.ts`, `usecases/GuardarLeituraDaMeta.ts`, `registry.ts`. Modify `schema/index.ts` e `TABELAS` em `tests/support`.

**Interfaces (produz):**
- `LeitorDeAnuncios.ler(desde: string): Promise<LeituraDaMeta>`, com `LeituraDaMeta = CatalogoDaMeta & { gastos: { campanhaId; dia: string; centavos: number }[] }`
- `TrafegoRepository.ultimaLeitura(): Promise<Date | null>`, `.guardar(leitura, desde: string, em: Date, tx): Promise<void>`, `.fatos(mes: Mes): Promise<FatosDoTrafego>`
- `GuardarLeituraDaMeta`: handler `sistema`, `somente-leitura`; saída `{ campanhas: number; dias: number }`.

- [ ] Schema conforme a spec; `gasto_diario` com chave `(campanha_id, dia)` e `centavos >= 0`; `leitura_da_meta` com `id = 1`. Gerar com `bun run migrate:create` e conferir que o SQL só tem `CREATE TABLE`, FK entre elas e RLS.
- [ ] Testes com banco: a primeira leitura pede 13 meses e a segunda 35 dias; reler troca o gasto do dia e apaga o que a Meta não traz mais na janela, sem tocar fora dela; campanha que sumiu da Meta fica guardada fora do ar; erro do leitor e erro no meio da gravação deixam tudo como estava.
- [ ] Testes de `fatos`: contato de anúncio só do Instagram e do mês; visita realizada depois da chegada conta, agendada e anterior não; contrato do mês seguinte conta, cancelado e anterior não; várias visitas dão uma pessoa.
- [ ] Ver falhar, implementar, ver passar. Commit `feat(trafego): store what Meta reports and read the month's facts`.

### Task 3: Rota da aba

**Files:** Create `packages/api/src/trafego/usecases/TrafegoDoGerente.ts`, `handlers/{internal,index}.ts`. Modify `packages/api/src/index.ts`.

**Interfaces:** `GET /hub/gerente/trafego?mes=AAAA-MM&campanha=<id>` devolve `{ agora: Date; mes: string } & TrafegoMontado`. Os dias vão do 1º até hoje, ou até o fim do mês passado.

- [ ] Testes: gerente lê; corretor e correspondente recebem recusa; mês futuro e malformado dão `ZodError`; lead do FGTS na linha da campanha; dias do mês corrente param em hoje; a rota responde 200 e 403.
- [ ] Ver falhar, implementar, ver passar. Commit `feat(trafego): manager endpoint for the traffic tab`.

### Task 4: Esteira e lead aberto na API

**Files:** Modify `hub/usecases/EsteiraDoGerente.ts`, `hub/registry.ts`, `lead/usecases/LerLeadAberto.ts`, `lead/registry.ts` e os testes deles.

**Interfaces:** a esteira ganha `trafego: { investido; custoPorLead: number | null; leads: number; campanhas: { id; nome; imagem; investido; leads; custoPorLead }[] } | null` e `origem.nomeDaCampanha: string | null` em cada cartão. O lead aberto ganha `origem.nomeDaCampanha` e `origem.custoPorLeadCentavos: number | null`.

- [ ] Testes: `trafego` nulo sem leitura e com filtro de corretor ou canal; só campanhas no ar; o cartão traz o nome quando liga, com e sem filtro; a gerente vê o custo do mês da chegada; o corretor recebe o nome e custo nulo.
- [ ] Ver falhar, implementar, ver passar. Rodar `src/hub`, `src/lead` e `src/trafego`. Commit `feat(hub): campaigns on the board and on the open lead`.

### Task 5: A aba no site

**Files:** Create `packages/site/lib/hub/trafego.ts` e teste, `components/hub/gerente/{Trafego.tsx,Trafego.stories.tsx,Trafego.test.tsx,ImagemDaCampanha.tsx}`, `components/hub/gerente/conectadas/TrafegoConectada.tsx`, `app/dwhub/(protegido)/leads/trafego/page.tsx`. Modify `AbasDeLeads.tsx`, `catalogo.css`, `lib/hub/esqueleto.ts`.

**Interfaces:** `nomeDaCampanha(nome: string): string`; `caminhoDoTrafego({ mes, campanha }): string`; `trafegoNaTela(lido: TrafegoLido, agora: Date)`.

- [ ] Testes: `'[IA] [DW] [DIRECT] Porto Resort - video - 16/12/2026'` vira `'Porto Resort - video'`; nome só de colchetes fica inteiro; "sem lead", "sem visita", "sem contrato"; traço sem leitura; aviso com mais de 3 h e não com 3 h exatas; "1 a 28 de dezembro"; campanha desconhecida na URL; imagem que falha vira ícone.
- [ ] Ver falhar, implementar com `Tabela`, `Seletor`, `BarraDeFiltros` e `Cabecalho`; ler a skill `dataviz` antes dos gráficos.
- [ ] Stories: cheia, sem dados da Meta, dado velho, mês vazio. Commit `feat(hub): traffic tab`.

### Task 6: A coluna na esteira do site

**Files:** Modify `lib/hub/esteira.ts`, `components/hub/gerente/Esteira.tsx`, `conectadas/EsteiraConectada.tsx`, `catalogo.css`, stories e testes.

- [ ] Testes: sem `trafego` (API antiga, nulo ou filtro) a tela é a de hoje; com ele, a coluna vem primeiro e o resumo ganha dois números; `etapa=trafego` funciona e, sem a coluna, cai na Triagem; o padrão continua Triagem; o cartão mostra o nome da campanha.
- [ ] Ver falhar, implementar, ver passar. Commit `feat(hub): traffic column on the board`.

### Task 7: E2e, revisão e PR

- [ ] `packages/site/e2e/trafego.spec.ts` em 1440 e 390 px: a aba, o filtro na URL, nada passa da largura, o corretor não entra, a coluna na esteira. Rodar com os e2e da esteira.
- [ ] Bateria inteira de `packages/api` e do site, tsc e lint. Imagens do Storybook nas duas larguras para o Gabriel aprovar.
- [ ] `/revisar-pr`, correções, PR com o aviso da migration, e avisar o DW Aprova.
