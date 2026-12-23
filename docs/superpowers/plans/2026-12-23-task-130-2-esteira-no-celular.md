# Task 130.2 · Esteira no celular: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** até 900 px, a gerente vê uma etapa da esteira por vez e envia o lead da Triagem a um corretor sem sair dela.

**Architecture:** a mesma tela `Esteira`, adaptada por CSS, com a etapa na URL. A leitura `GET /hub/gerente/esteira` ganha
`podeEnviar`, `paraEnviar` e `voce`. A lógica de enviar um lead sai de `LeadsConectada` para o hook `useEnvioDoLead`,
usado pela Lista e pela esteira.

**Tech Stack:** Bun, Drizzle, Zod, tsyringe-neo (packages/api); Next 16, React 19, Storybook, Playwright (packages/site).

**Spec:** `docs/superpowers/specs/2026-12-23-task-130-2-esteira-no-celular-design.md`

## Global Constraints

- Trabalhe só em `/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova-esteira-celular`, com caminhos absolutos e `git -C`.
- Testes da API: `bun test <arquivo>` de dentro de `packages/api`. **Nunca** `bun run test` da raiz nem
  `bun x nx run api:migrate:dev`: o `.env` da raiz é o banco remoto. Postgres local na 5437.
- Testes do site: `bun test ./app ./lib ./components ./next.config.test.ts` de dentro de `packages/site`.
- `bun x biome check --write` só nos arquivos mexidos. Import de token de DI leva
  `// biome-ignore lint/style/useImportType` com o motivo.
- Commits em inglês, no formato `feat(hub): …`, sem linha de coautoria e sem rodapé de ferramenta. Regra em `CLAUDE.md`,
  lida com a ferramenta Read: um hook barra o comando Bash que cita a linha proibida.
- Teste antes do código. Para provar um teste, desfaça a mudança por cópia de backup, nunca com `git checkout`.
- Domínio em português no código; texto de tela em português; a palavra "Caixa" não aparece em tela.
- Corte do celular: `@media (max-width: 900px)`. Medida por token de `tokens.css`, nunca valor arbitrário do Tailwind.
- Alvo de toque: 44 px de altura no mínimo. Nada passa da largura em 390 px.
- Sem migration e sem rota nova. Sem botão "Ver" e sem link no cartão. Acima de 900 px só muda o texto da visita.
- Nenhum arquivo vem do repositório `Medscall/monorepo`.

## Review Focus

1. Filtro na URL com a leitura falhada, em 390 px: a gerente precisa conseguir limpar. (Task 5)
2. Lead aberto no diálogo que sai dos três primeiros cartões na releitura: o diálogo continua aberto. (Task 4)
3. Outra gerente envia o mesmo lead com o diálogo aberto: a recusa explica, a tela relê e não envia duas vezes. (Task 4)
4. API de antes, sem os campos novos: a esteira abre, sem botão e sem erro. (Task 4)
5. `etapa` desconhecida na URL: abre a Triagem, em vez de uma tela sem coluna. (Task 3)

---

### Task 0: A tela no pen (quem conduz, antes do código)

- [ ] Desenhar em `design/dw-hub.pen` a esteira em 390 px: título, barra de etapas, linha "Filtro ativo", cartão da
  Triagem com o botão, cartão vencido e cartão da Visita. Salvar e anotar o id do nó para a Task 3.
- [ ] Se o pen continuar bloqueado, parar e perguntar ao Gabriel. A dispensa da 130.1 não vale aqui.

### Task 1: A leitura diz quem pode ser enviado e a quem

**Files:**
- Modify: `packages/api/src/hub/objects/montarEsteira.ts`, `packages/api/src/hub/repositories/envioDoLead.ts`,
  `DrizzleLeiturasDoGerente.ts`, `DrizzleLeituraDaEsteira.ts`, `DrizzleLeiturasDoHub.ts`, `LeiturasDoHub.ts` (mesma pasta),
  `packages/api/src/hub/usecases/EsteiraDoGerente.ts`
- Test: `montarEsteira.test.ts`, `LeituraDaEsteira.test.ts`, `EsteiraDoGerente.test.ts`, ao lado de cada um

**Interfaces:**
- Produces: `CartaoDaEsteira.podeEnviar: boolean`; `quemRecebeOLead(gerenteId: string): Promise<{ paraEnviar: { id: string; nome: string; email: string }[]; voce: { id: string; nome: string; email: string } | null }>` em
  `repositories/envioDoLead.ts`; `LeiturasDoHub.esteira(agora, mes, filtro, gerenteId)`; a saída da rota com
  `paraEnviar` e `voce` na raiz e `podeEnviar` em cada cartão.

- [ ] **Step 1: testes que falham em `montarEsteira.test.ts`**, com os helpers `novo`, `pessoa`, `contrato` e `montar`:

```ts
it('só a Triagem com lead na fila pode ser enviada', () => {
	const pode = (p: PessoaLida) => {
		const { colunas } = montar({ pessoas: [p] })
		return Object.values(colunas).flatMap(c => c.cartoes)[0]?.podeEnviar
	}
	expect(pode(novo('novo'))).toBe(true)
	expect(pode(pessoa('sem-lead'))).toBe(false)
	expect(pode(novo('com-dono', horas(1), { fatos: fatos({ lead: lead(horas(1)), responsavel: A }) }))).toBe(false)
})
it('o envio recusado ou expirado pode ser enviado de novo; o que espera o aceite, não', …)
it('o contrato não pode ser enviado', …)
```
  O segundo monta `envio` com `situacao` `RECUSADO`, `EXPIRADO` (→ `true`) e `AGUARDANDO` (→ `false`). O terceiro usa
  `contrato('k')` e espera `false`.
- [ ] **Step 2:** `bun test src/hub/objects/montarEsteira.test.ts` → FAIL (`podeEnviar` é `undefined`).
- [ ] **Step 3:** calcular em `montarEsteira`: coluna `TRIAGEM`, `fatos.lead` não nulo com `estado` em
  `ESTADOS_NA_FILA_DO_GERENTE` (`@lead/enums`) e `!fatos.negociacao?.viva`. Contrato: `false`.
- [ ] **Step 4:** o mesmo comando → PASS.
- [ ] **Step 5: testes que falham da leitura e da rota.** Em `LeituraDaEsteira.test.ts`: com um corretor ativo, um
  inativo, um correspondente e outra gerente ativa, `paraEnviar` traz só o corretor ativo e a outra gerente, e `voce` é
  quem pede; `paraEnviar` e `voce` são iguais (`toEqual`) aos de `leadsDoGerente` para a mesma gerente. Em
  `EsteiraDoGerente.test.ts`: a saída traz os três campos, e corretor continua recebendo a recusa de papel.
- [ ] **Step 6:** mover para `quemRecebeOLead` as consultas `voce` e `paraEnviar` de `DrizzleLeiturasDoGerente.ts`, sem mudar o
  SQL, e chamá-la nas duas leituras. Na esteira ela entra no `Promise.all`. O usecase passa `ctx.usuario!.id`.
- [ ] **Step 7:** `bun test src/hub` e `bun x tsc --noEmit` em `packages/api` → PASS, sem mudar testes da Lista.
- [ ] **Step 8: Commit** `feat(hub): the leads board says which leads can be sent and to whom`

### Task 2: O envio de um lead sai da Lista para um hook

**Files:**
- Create: `packages/site/components/hub/gerente/conectadas/useEnvioDoLead.ts`
- Modify: `packages/site/components/hub/gerente/conectadas/LeadsConectada.tsx`
- Test: os que já existem (`LeadsConectada.test.ts`, `Leads.test.tsx`, `e2e/leads-do-gerente.spec.ts`), sem mudança

**Interfaces:**
- Produces:

```ts
export interface LinhaDoEnvio {
	id: string
	cliente: string
	corretor: string | null
	corretorId?: string | null
	podeEnviar?: boolean
	envio?: EnvioNaLinha | null
}
export function useEnvioDoLead<L extends LinhaDoEnvio>(opcoes: {
	/** `undefined` enquanto não há leitura pronta. */
	lida: { linhas: readonly L[]; inteira: boolean; paraEnviar: CorretorParaEnviar[]; voce: VoceNoEnvio | null } | undefined
	agora: Date
	recarregar: () => Promise<unknown>
	avisar: (texto: string) => void
	falhar: (texto: string) => void
}): {
	abrir: (linha: L) => void
	/** As props do diálogo, ou `undefined` com ele fechado. */
	dialogo: DialogoDeEnvioProps | undefined
	/** O id do lead sendo enviado. */
	enviando: string | null
}
```
  `inteira` é o `aListaEAFila` de hoje. `falhar` recebe também o "Este lead mudou: saiu da fila ou já foi enviado a um
  corretor." do fechamento sozinho.

- [ ] **Step 1:** rodar `LeadsConectada.test.ts`, `Leads.test.tsx` e `e2e/leads-do-gerente.spec.ts` antes de mexer e anotar
  a contagem no relatório.
- [ ] **Step 2:** mover para o hook, com os comentários, `EnvioAberto`, `doEnvio`, o efeito de `envioComLinhaAtual`, o
  `fechaSozinho`, `confirmarEnvio` e a montagem das props do diálogo de um lead. O lote fica em `LeadsConectada`, com a
  trava e o `enviando` dele. Limpar os erros de triagem e de "Retomar" ao abrir continua em `LeadsConectada`.
- [ ] **Step 3:** os mesmos testes, mais `bun x tsc --noEmit` em `packages/site` → a mesma contagem, 0 falha.
- [ ] **Step 4: Commit** `refactor(hub): sending one lead lives in its own hook`

### Task 3: Uma etapa por vez, até 900 px

**Files:**
- Modify: `packages/site/lib/hub/esteira.ts`, `packages/site/components/hub/gerente/Esteira.tsx`,
  `conectadas/EsteiraConectada.tsx`, `Esteira.stories.tsx`, `packages/site/components/hub/catalogo.css`,
  `fidelity.config.json` (com o nó da Task 0)
- Test: `lib/hub/esteira.test.ts`, `Esteira.test.tsx`, `conectadas/EsteiraConectada.test.ts`

**Interfaces:**
- Produces: `lerEtapa(consulta: { get(chave: string): string | null }): ColunaDaEsteira`;
  `mudancaDaEtapa(coluna: ColunaDaEsteira): MudancaDeFiltros`; em `MolduraDaEsteira`, `etapa: ColunaDaEsteira`,
  `filtroAtivo: boolean`, `aoTrocarEtapa?: (c: ColunaDaEsteira) => void` e `aoLimparTudo?: () => void`.

- [ ] **Step 1: testes que falham em `esteira.test.ts`:**

```ts
it('a etapa mora na URL; sem ela, ou desconhecida, é a Triagem', () => {
	const ler = (url: string) => lerEtapa(new URLSearchParams(url))
	expect(ler('etapa=visita')).toBe('VISITA')
	expect(ler('')).toBe('TRIAGEM')
	expect(ler('etapa=duda')).toBe('TRIAGEM')
	expect(mudancaDaEtapa('CREDITO')).toEqual({ etapa: 'credito' })
	expect(mudancaDaEtapa('TRIAGEM')).toEqual({ etapa: null })
})
```
  E os textos da visita, com `quando` em 18/12/2026, 10h de Fortaleza (sexta):
  `VISITA_SEM_RESULTADO` → `Sexta, 18/12, às 10h. Falta o resultado`; parado há 3 dias →
  `Sexta, 18/12, às 10h. Sem retorno há 3 dias`; `VISITOU` → `Visitou sexta, 18/12. Falta negociar`; parado há 8 dias →
  `Visitou sexta, 18/12. Sem novidade há 8 dias`. Sem `quando`, os textos de hoje.
- [ ] **Step 2:** rodar o arquivo → FAIL. Implementar. Rodar → PASS. `etapa` não entra em `caminhoDaEsteira`: trocar de
  etapa não lê a API de novo.
- [ ] **Step 3: testes que falham do componente e da moldura.** `Esteira.test.tsx`: a barra tem as cinco etapas com o
  número; a escolhida tem `aria-current="true"`; só a coluna dela tem `data-escolhida`; "Filtro ativo" e "Limpar"
  aparecem com `filtroAtivo`, também com `erro`, e não aparecem sem ele. `EsteiraConectada.test.ts`: `filtroAtivo` é
  `true` com corretor, com canal e com mês passado, e `false` com a URL vazia, com `mes` inválido e só com `etapa`.
- [ ] **Step 4: implementar.** `<nav aria-label="Etapa à vista">` com um botão por etapa, entre o cabeçalho e o quadro,
  só com a leitura pronta. Trocar: `trocar(mudancaDaEtapa(c))`. Limpar: corretor, canal e mês nulos, com
  `COLUNAS_FECHADAS`. Ao montar e ao trocar, a barra traz a escolhida à vista com `trazerAAbaAVista` (`Abas.tsx`).
- [ ] **Step 5: CSS.** Fora da media query, a barra e a linha do filtro têm `display: none`. Dentro dela: somem abas,
  filtros e mês do cabeçalho **da esteira** (o da Lista não muda), o resumo, o trilho, o `h2` e as colunas sem
  `data-escolhida`; `.dwhub-esteira` vira uma coluna sem rolagem de lado; "mais N" passa a 44 px. O esqueleto da
  esteira mostra uma coluna.
- [ ] **Step 6: stories** `Celular`, `CelularVisita` e `CelularComFiltro`, em 390 px, com `parameters.fidelity` do nó da
  Task 0. Rodar `bun fidelity --pen <id>` → código 0.
- [ ] **Step 7:** testes do site, `bun x tsc --noEmit` e biome → PASS.
- [ ] **Step 8: Commit** `feat(hub): one stage at a time on the phone, and every visit card shows its date`

### Task 4: Enviar ao corretor pela esteira

**Files:**
- Modify: `packages/site/lib/hub/esteira.ts`, `Esteira.tsx`, `conectadas/EsteiraConectada.tsx`, `Esteira.stories.tsx`,
  `catalogo.css`
- Test: `Esteira.test.tsx`, `conectadas/EsteiraConectada.test.ts`, `e2e/esteira-do-gerente.spec.ts`

**Interfaces:**
- Consumes: `useEnvioDoLead` (Task 2); `podeEnviar`, `paraEnviar`, `voce` (Task 1).
- Produces: `EsteiraLida` com `paraEnviar?`, `voce?` e, no cartão, `podeEnviar?`; `CartaoNaTela.podeEnviar: boolean`;
  `EsteiraProps.aoEnviar?: (id: string) => void`; `leadsParaEnviar(lida: EsteiraLida, filtros: FiltrosDaEsteira)`, que
  devolve o `lida` do hook.

- [ ] **Step 1: testes que falham de `leadsParaEnviar`:** só os cartões da Triagem com `podeEnviar`, cada um com
  `corretor: null` e `corretorId: null`; `inteira` é `true` com 3 de 3 e sem filtro, e `false` com 3 de 7, com corretor
  ou com canal; sem os campos novos, nenhuma linha, `paraEnviar: []` e `voce: null`.
- [ ] **Step 2: testes que falham do cartão:** com `podeEnviar` e `aoEnviar`, tem o botão "Enviar ao corretor" com o nome
  da pessoa no nome acessível; sem um dos dois, não tem.
- [ ] **Step 3: implementar.** O botão some acima de 900 px. O diálogo é o `DialogoDeEnvio`, com `focoDeRetorno` na
  `section` da Triagem; `AvisoFlutuante` e `ErroFlutuante` como na Lista. Sem ninguém a quem enviar
  (`temParaQuemEnviar`), o botão não aparece.
- [ ] **Step 4: e2e em 390 px**, com a API falsa: enviar mostra "Lead enviado a Marcos Andrade. Ele tem 5 minutos para
  aceitar.", manda `{ corretorId, responsavelEsperadoId: null }`, continua em `/dwhub/leads` e deixa o foco na coluna;
  o lead que sai dos três primeiros na releitura mantém o diálogo; o 409 `ENVIO_EM_ANDAMENTO` fecha com "Este lead já
  foi enviado a um corretor, que ainda tem tempo para aceitar." e um só POST; a API sem os campos novos abre a esteira
  sem botão.
- [ ] **Step 5:** testes do site, o e2e do arquivo, `tsc` e biome → PASS.
- [ ] **Step 6: Commit** `feat(hub): send a lead to a broker from the board on the phone`

### Task 5: A tela inteira em 390 px e contra a API de verdade

**Files:**
- Modify: `packages/site/e2e/esteira-do-gerente.spec.ts`, `packages/site/e2e/api-real/esteira.spec.ts`

- [ ] **Step 1: e2e em 390 px**, no lugar do teste "a 390 px, as colunas rolam de lado…":
  - só a coluna escolhida é visível, e `document.documentElement.scrollWidth` é igual a `clientWidth` em cada etapa;
  - escolher Visita, abrir Clientes pelo menu e voltar: a Visita continua escolhida e à vista na barra;
  - etapas, "Enviar ao corretor", "mais N" e "Limpar" com `boundingBox().height >= 44`;
  - com `?canal=SITE` e a leitura em 500, "Limpar" aparece e a leitura seguinte vai sem `canal`;
  - no fim da rolagem, o "+" não cobre o último cartão nem o "mais N";
  - a 900 px vale o celular; a 901 px, o computador, sem barra de etapas e sem "Enviar ao corretor".
- [ ] **Step 2: api-real:** a gerente, em 390 px, envia um lead novo a um corretor; o cartão sai da Triagem e aparece em
  Corretor com "Espera o aceite". Rodar com `TESTES=esteira bun run test:api-real`.
- [ ] **Step 3:** provar os testes de foco, do filtro e da coluna cortada desfazendo cada comportamento por cópia de backup.
- [ ] **Step 4:** `bunx playwright test`, `bun run test:e2e:celular`, testes do site e da API, `tsc` dos dois → PASS.
- [ ] **Step 5: Commit** `test(hub): the leads board on the phone, end to end`

## Depois das tasks (quem conduz)

Revisão da branch inteira, `/revisar-pr`, capturas em 390 px e 1440 px para o Gabriel, e só então a PR. O merge é dele.
