# Esteira de leads no computador · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a gerente vê em `/dwhub/leads` em que etapa cada pessoa está, de Triagem a Contrato, e quem passou do prazo.

**Architecture:** uma leitura SQL traz os fatos de cada pessoa; `classificar` (pura) devolve coluna, motivo e atraso; `montarEsteira` (pura) filtra, conta, ordena e corta. O site escreve as frases a partir do motivo.

**Tech Stack:** Bun, Drizzle, Zod, tsyringe-neo (API); Next, React, Storybook, componentes do Hub (site); pen e `bun fidelity`.

**Spec:** `docs/superpowers/specs/2026-12-22-task-130-1-esteira-no-computador-design.md`

## Global Constraints

- Trabalhar só em `/Users/g7/Desktop/job/psb/01 - Projects/dw-aprova-esteira`, com caminhos absolutos e `git -C`.
- Testes da API de dentro de `packages/api` (`bun test <caminho>`), nunca `bun run test` da raiz: o `.env` da raiz é o banco remoto. Sem migration.
- Domínio em português, infraestrutura em inglês, texto de tela em português.
- Import de token de DI leva `// biome-ignore lint/style/useImportType`. `biome check --write` só nos arquivos mexidos.
- Commits em inglês, sem `Co-Authored-By` e sem rodapé do Claude, no commit e na PR.
- Prazos: Triagem 1 dia e Visita sem resultado 2 dias, fixos; os outros vêm de `prazosVigentes()`. Vermelho é **mais** que o prazo.
- A saída não leva CPF, telefone nem renda. O cartão não tem link.
- Tela: só componentes do Hub e tokens da escala, nunca valor arbitrário do Tailwind.

## Review Focus

- Pessoa sem nome gravado: aparece como "Cliente sem nome", sem quebrar as iniciais (Task 2 e Task 5).
- `?triagem=abc` ou `?triagem=999999` na URL: a tela abre com 3 cartões ou no teto, sem erro (Task 5).
- O aceite vence entre duas releituras: o cartão não mostra "-1 min"; mostra "Espera o aceite" (Task 5).
- Pessoa com vários envios, visitas e negociações: um cartão só, sem linha duplicada pelo join (Task 3).
- A API ainda sem a rota (o site sobe antes): erro com "Tentar de novo", e a aba Lista continua acessível (Task 6).

## Arquivos

| Arquivo | Papel |
|---|---|
| `packages/api/src/hub/objects/etapaDaEsteira.ts` | tipos dos fatos e `classificar` |
| `packages/api/src/hub/objects/montarEsteira.ts` | filtro, contagem, ordem e corte |
| `packages/api/src/hub/repositories/DrizzleLeituraDaEsteira.ts` | os fatos, os contratos e os totais do mês |
| `packages/api/src/hub/usecases/EsteiraDoGerente.ts` | a rota |
| `packages/site/lib/hub/esteira.ts` | URL, caminho da API, frases, origem |
| `packages/site/components/hub/gerente/Esteira.tsx` | a tela, por props |
| `packages/site/components/hub/gerente/conectadas/EsteiraConectada.tsx` | a tela ligada à API |
| `packages/site/components/hub/gerente/AbasDeLeads.tsx` | Esteira e Lista |
| `packages/site/app/dwhub/(protegido)/leads/lista/page.tsx` | a A02 na rota nova |

---

### Task 1: a regra da etapa

**Files:** Create `hub/objects/etapaDaEsteira.ts` e `etapaDaEsteira.test.ts`; Modify `hub/objects/index.ts` (em `packages/api/src`).

**Interfaces, Produces:**

```ts
export const DIA_MS = 86_400_000
export const PRAZO_DA_TRIAGEM_DIAS = 1
export const PRAZO_DA_VISITA_DIAS = 2
export type ColunaDaPessoa = 'TRIAGEM' | 'CORRETOR' | 'VISITA' | 'CREDITO'
export interface PessoaDaEquipe { id: string; nome: string }
export interface FatosDaPessoa {
	/** `voltouEm`: a volta à fila pela Duda. */
	lead: { estado: `${EstadoLead}`; criadoEm: Date; atualizadoEm: Date; voltouEm: Date | null } | null
	responsavel: PessoaDaEquipe | null
	/** O de maior `ordem`. `fim`: a resposta, ou o prazo de quem não respondeu. */
	envio: { situacao: 'AGUARDANDO' | 'ACEITO' | 'RECUSADO' | 'EXPIRADO'; corretor: PessoaDaEquipe; enviadoEm: Date; expiraEm: Date; fim: Date } | null
	/** A agendada; sem ela, a de `criadaEm` mais recente. */
	visita: { estado: 'AGENDADA' | 'REALIZADA' | 'NAO_COMPARECEU' | 'CANCELADA'; criadaEm: Date; inicioEm: Date; fimEm: Date } | null
	/** A viva antes do contrato; sem ela, a última cancelada sem contrato. */
	negociacao: { viva: boolean; criadaEm: Date; movimentoEm: Date } | null
	/** O último processo da negociação acima. */
	processo: { etapa: `${EtapaProcesso}`; movimentoEm: Date } | null
	documentosFaltando: number
	followUp: { ativo: boolean; encerramento: 'SEM_INTERESSE' | 'RETOMOU' | null; criadoEm: Date; encerradoEm: Date | null; retomado: boolean } | null
	contratoEm: Date | null
	/** O vínculo do lead da captura ao cliente. */
	vinculadoEm: Date | null
	/** O último registro da equipe, sem as leituras. */
	registroEm: Date
}
export interface PrazosDaEsteira { leadSemContatoDias: number; clienteSemContatoDias: number; processoParadoDias: number }
export type MotivoDoCartao =
	| 'CHEGOU' | 'ENVIO_RECUSADO' | 'ENVIO_EXPIRADO' | 'ESPERA_ACEITE' | 'FALAR' | 'COMBINAR_VISITA'
	| 'REMARCAR_VISITA' | 'NEGOCIACAO_CANCELADA' | 'VISITA_MARCADA' | 'VISITA_SEM_RESULTADO'
	| 'VISITOU' | 'FALTAM_DOCUMENTOS' | 'PROCESSO' | 'RETOMOU'
export interface Posicao {
	coluna: ColunaDaPessoa
	motivo: MotivoDoCartao
	/** O início da espera, para o texto "há N dias" e para a ordem. */
	desde: Date
	/** Passou do prazo. */
	parado: boolean
	/** Visita: o início. Espera do aceite: quando expira. Senão, nulo. */
	quando: Date | null
	/** `documentosFaltando` em FALTAM_DOCUMENTOS; senão nulo. */
	quantidade: number | null
	/** A etapa do processo em PROCESSO; nula sem processo. */
	etapa: `${EtapaProcesso}` | null
	/** Quem recebeu o envio (espera, recusa, expiração); senão o responsável. */
	corretor: PessoaDaEquipe | null
}
export function classificar(fatos: FatosDaPessoa, prazos: PrazosDaEsteira, agora: Date): Posicao | null
```

- [ ] **Step 1: testes da etapa.** No arquivo de teste, `const fatos = (mudancas: Partial<FatosDaPessoa>): FatosDaPessoa` parte de um lead `NOVO` chegado há 1 h, sem mais nada, e `AGORA = new Date('2026-12-22T15:00:00-03:00')`. Uma tabela `it.each` com o nome do caso, os fatos e `{ coluna, motivo }` ou `null`:

| Caso | Esperado |
|---|---|
| lead novo sem responsável | TRIAGEM, CHEGOU |
| envio recusado, sem responsável | TRIAGEM, ENVIO_RECUSADO |
| envio expirado, sem responsável | TRIAGEM, ENVIO_EXPIRADO |
| envio aguardando | CORRETOR, ESPERA_ACEITE (corretor é o do envio) |
| envio a B aguardando, com responsável A | CORRETOR, ESPERA_ACEITE, corretor B |
| envio a B recusado, com responsável A | CORRETOR, FALAR, corretor A |
| responsável e lead `CONTATO_PENDENTE` | CORRETOR, FALAR |
| responsável e lead `CONTATO_REALIZADO` | CORRETOR, COMBINAR_VISITA |
| visita `AGENDADA` futura | VISITA, VISITA_MARCADA |
| visita `AGENDADA` cujo fim passou | VISITA, VISITA_SEM_RESULTADO |
| visita `REALIZADA`, sem negociação | VISITA, VISITOU |
| visita `CANCELADA` ou `NAO_COMPARECEU`, lead ainda `NOVO` | CORRETOR, REMARCAR_VISITA |
| visita realizada e depois negociação cancelada | CORRETOR, NEGOCIACAO_CANCELADA |
| negociação cancelada e depois visita desmarcada | CORRETOR, REMARCAR_VISITA |
| negociação viva, faltam 2 documentos | CREDITO, FALTAM_DOCUMENTOS, quantidade 2 |
| negociação viva, processo `EM_ANALISE` | CREDITO, PROCESSO, etapa `EM_ANALISE` |
| negociação viva e visita agendada | CREDITO |
| follow-up ativo | null |
| follow-up ativo e `retomado` | CREDITO, com a negociação viva |
| follow-up ativo e visita criada depois dele | VISITA |
| follow-up encerrado `SEM_INTERESSE` | null |
| o mesmo, com envio ou vínculo depois do encerramento | não null |
| follow-up `RETOMOU`, processo `CREDITO_NAO_APROVADO` | CREDITO, RETOMOU |
| lead `SEM_POSSIBILIDADE` sem negociação viva | null |
| contrato assinado, nada depois | null |
| contrato assinado e visita agendada criada antes dele | null |
| contrato assinado e visita agendada criada depois dele | VISITA |

- [ ] **Step 2: testes do prazo.** Para cada linha, `parado` é `false` com a espera igual ao prazo e `true` com 1 ms a mais: Triagem desde `criadoEm` (1 dia), desde `envio.fim` e desde `voltouEm`; FALAR desde `atualizadoEm` e desde o aceite (2); COMBINAR_VISITA, REMARCAR_VISITA, NEGOCIACAO_CANCELADA e VISITOU desde `registroEm` (7); VISITA_SEM_RESULTADO desde `fimEm` (2); PROCESSO desde `processo.movimentoEm`, sem processo desde `negociacao.movimentoEm`, `CONFORME` inclusive, RETOMOU desde `encerradoEm` (10). E `parado` é `false` em ESPERA_ACEITE e VISITA_MARCADA com qualquer espera.

  Mais um teste com o nome `o lead que esperou 3 dias na Triagem não chega vermelho ao corretor`: `atualizadoEm` há 3 dias, envio aceito há 5 min, espera `{ motivo: 'FALAR', parado: false }`.

- [ ] **Step 3:** `cd packages/api && bun test src/hub/objects/etapaDaEsteira.test.ts`. Esperado: FAIL, `classificar` não existe.
- [ ] **Step 4: implementar `classificar`** na ordem da tabela "A regra da etapa" da spec. Entre visita e negociação cancelada, vale a mais recente (`criadaEm` da visita contra `movimentoEm` da cancelada). Fatos anteriores a `contratoEm` são descartados antes das outras regras.
- [ ] **Step 5:** rodar de novo. Esperado: PASS.
- [ ] **Step 6:** `git commit -m "feat(hub): the stage rule of the leads board"`

### Task 2: contagem, ordem e corte

**Files:** Create `hub/objects/montarEsteira.ts` e `montarEsteira.test.ts`; Modify `hub/objects/index.ts`.

**Interfaces**, Consumes `classificar`, `Posicao`, `FatosDaPessoa`. Produces:

```ts
export const COLUNAS_DA_ESTEIRA = ['TRIAGEM', 'CORRETOR', 'VISITA', 'CREDITO', 'CONTRATO'] as const
export type ColunaDaEsteira = (typeof COLUNAS_DA_ESTEIRA)[number]
export const CARTOES_DE_INICIO = 3
export const TETO_DE_CARTOES = 1000
export interface OrigemDoCartao { canal: string | null; campanha: string | null; anuncio: string | null }
export interface PessoaLida { id: string; nome: string | null; origem: OrigemDoCartao; fatos: FatosDaPessoa }
export interface ContratoLido { id: string; nome: string | null; origem: OrigemDoCartao; vendedor: PessoaDaEquipe; assinadoEm: Date }
export interface CartaoDaEsteira {
	id: string; nome: string; motivo: MotivoDoCartao | 'ASSINOU'; desde: Date; parado: boolean
	quando: Date | null; quantidade: number | null; etapa: string | null
	corretor: PessoaDaEquipe | null; origem: OrigemDoCartao
}
export interface ColunaMontada { agora: number; parados: number; cartoes: CartaoDaEsteira[] }
export interface FiltroDaEsteira { corretor?: string; canal?: string }
export function montarEsteira(dados: {
	pessoas: PessoaLida[]; contratos: ContratoLido[]; filtro: FiltroDaEsteira
	quantos: Record<ColunaDaEsteira, number>; prazos: PrazosDaEsteira; agora: Date
}): { colunas: Record<ColunaDaEsteira, ColunaMontada>; parados: number }
```

- [ ] **Step 1: testes**
  - `o número da coluna conta os que ficaram de fora do corte`: 5 leads novos e `quantos.TRIAGEM = 3` dão `agora: 5` e 3 cartões.
  - `parados soma os vermelhos de todas as colunas, mesmo os cortados`.
  - `os vencidos vêm primeiro, do maior atraso`; depois Triagem, Corretor e Crédito por `desde` crescente, Visita por `quando` crescente, Contrato por `assinadoEm` decrescente. Empate por `id`.
  - `o filtro de corretor usa quem recebeu o envio na espera do aceite, e o vendedor no Contrato`.
  - `o filtro SEM_ORIGEM traz só quem tem canal nulo`, contratos inclusive.
  - `sem nome vira "Cliente sem nome"`.
  - `quem comprou e recomeçou aparece em Contrato e na coluna do atendimento`.
- [ ] **Step 2:** `bun test src/hub/objects/montarEsteira.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** implementar `montarEsteira`.
- [ ] **Step 4:** rodar de novo. Esperado: PASS.
- [ ] **Step 5:** `git commit -m "feat(hub): count, sort and slice the leads board"`

### Task 3: a leitura no banco

**Files:** Create `hub/repositories/DrizzleLeituraDaEsteira.ts` e `LeituraDaEsteira.test.ts`; Modify `documento/objects/Exigencias.ts` e o teste dele, `hub/repositories/DrizzleLeiturasDoCorretor.ts` (`documentacaoQueFalta`), `LeiturasDoHub.ts`, `DrizzleLeiturasDoHub.ts`.

**Interfaces.** Produces:

```ts
// documento/objects/Exigencias.ts: a regra de `documentacaoQueFalta`, sem banco, com RENDA e ESTADO_CIVIL
export function tiposQueFaltam(perfil: PerfilDoCliente, chegados: ReadonlyMap<string, number>, naAssinatura: boolean): string[]
// LeiturasDoHub
abstract esteira(agora: Date, mes: string, filtro: FiltroDaEsteira): Promise<EsteiraLida>
export interface EsteiraLida {
	pessoas: PessoaLida[]
	contratos: ContratoLido[]
	noMes: Record<ColunaDaEsteira, number>
	/** A soma, ou a do corretor filtrado; nula com filtro de canal ou sem meta no mês. */
	meta: number | null
	corretores: PessoaDaEquipe[]
	prazos: PrazosDaEsteira
}
```

- [ ] **Step 1:** extrair `tiposQueFaltam`, com testes de renda nula (`RENDA` primeiro), primeira leva incompleta e segunda leva só na assinatura; `documentacaoQueFalta` passa a chamá-la. `bun test src/documento src/hub/usecases/NegociacaoDoCorretor.test.ts` continua PASS.
- [ ] **Step 2: testes da leitura**, com `TestBed` de integração e as fábricas de `@test/support`, no formato de `DesempenhoDosCorretores.test.ts`:
  - `uma pessoa com 2 envios, 2 visitas e 2 negociações vem uma vez`, com o envio de maior `ordem`, a visita agendada e a negociação viva.
  - `cliente sem lead`: entra com visita agendada, visita realizada há 29 dias, negociação viva; não entra com visita realizada há 31 dias nem só com visita cancelada.
  - `ler_lead_aberto, obter_documento e os baixar_* não mexem em registroEm nem no movimento do processo`; evento de `SISTEMA` também não; `registrar_contato` mexe.
  - `contratos e meta batem com desempenhoDosCorretores` no mesmo mês: cancelada e sem vendedor ficam fora; assinado às 23h do último dia, em Fortaleza, entra.
  - `noMes`: Triagem conta leads criados; Corretor, leads distintos com aceite; Visita, `inicio_em` no mês, fora `CANCELADA`; Crédito, processos criados; Contrato, os contratos. Com filtro de corretor, só os dele.
  - `meta é nula com filtro de canal`.
  - `documentosFaltando` é igual ao tamanho de `documentacaoQueFalta` para a mesma negociação.
- [ ] **Step 3:** `bun test src/hub/repositories/LeituraDaEsteira.test.ts`. Esperado: FAIL.
- [ ] **Step 4: implementar.** `left join lateral ... limit 1` para envio, visita, negociação, processo e follow-up, reusando `ULTIMO_ENVIO_DO_LEAD`, `situacaoDoEnvio`, `RETOMADO` e `prazosVigentes`. Leituras fora do registro: `const ACOES_DE_LEITURA = ['ler_lead_aberto', 'obter_documento', 'baixar_documento', 'baixar_print_da_analise', 'baixar_pdf_da_simulacao', 'baixar_formulario', 'baixar_assinado'] as const`. `registroEm` é o maior entre a criação e o último evento `USUARIO` do cliente ou do lead. `voltouEm` e `vinculadoEm` vêm da auditoria (`vincular_lead`, e `entregar_lead` com `voltouAFila: true` na conversa ligada ao lead, que é quem chama `Lead.voltarPelaDuda`). Documentos: uma consulta para todas as negociações vivas, agrupada em memória. Comentário no método: `shortcut: carrega todos os ativos, rever com alguns milhares`.
- [ ] **Step 5:** rodar de novo. Esperado: PASS.
- [ ] **Step 6:** `git commit -m "feat(hub): read the facts of the leads board"`

### Task 4: a rota

**Files:** Create `hub/usecases/EsteiraDoGerente.ts` e `EsteiraDoGerente.test.ts`; Modify `hub/usecases/index.ts`, `hub/handlers/internal.ts`, `hub/handlers/rotas.test.ts`, `hub/registry.ts` se o padrão pedir.

**Interfaces.** Produces `GET /hub/gerente/esteira`, usecase `EsteiraDoGerente`, `name = 'hub_esteira_do_gerente'`, `auditoria = 'somente-leitura'`, `papeis = [Papel.GERENTE]`.

- Entrada: `mes?` (`Mes.ehValido`, e não posterior ao corrente de Fortaleza), `corretor?` uuid, `canal?` de `FILTROS_DE_ORIGEM`, e `triagem?`, `corretores?`, `visita?`, `credito?`, `contrato?`: inteiros de 3 a 1000, padrão 3 (`corretores` é a quantidade da coluna Corretor; `corretor` é o filtro).
- Saída: `{ mes, contratosNoMes, meta: number | null, parados, corretores: {id, nome}[], colunas: Record<ColunaDaEsteira, { agora, noMes, parados, cartoes }> }`, com `CartaoDaEsteira` em Zod.

- [ ] **Step 1: testes**
  - `agendar uma visita leva o cartão de Corretor a Visita`: lê, executa `AgendarVisita`, lê de novo; `CORRETOR.agora` cai 1 e `VISITA.agora` sobe 1.
  - `agora bate com os cartões quando a coluna vem inteira` e `parados bate com os cartões vermelhos`, com `quantos` 1000.
  - `o lead de anúncio traz campanha e anúncio`.
  - `corretor recebe ACESSO_NEGADO`, no padrão de `DesempenhoDosCorretores.test.ts`.
  - `mês futuro e mês malformado são ZodError`.
  - `a saída não tem cpf, telefone nem renda`: `JSON.stringify(saida)` não contém o CPF nem o telefone semeados.
  - Em `rotas.test.ts`, `'/hub/gerente/esteira'` na lista de 401.
- [ ] **Step 2:** `bun test src/hub/usecases/EsteiraDoGerente.test.ts src/hub/handlers`. Esperado: FAIL.
- [ ] **Step 3:** implementar o usecase e registrar a rota.
- [ ] **Step 4:** `bun test src/hub src/documento` e `bun x tsc --noEmit`. Esperado: PASS e sem erro.
- [ ] **Step 5:** `git commit -m "feat(hub): GET /hub/gerente/esteira"`

### Task 5: frases, URL e origem no site

**Files:** Create `packages/site/lib/hub/esteira.ts` e `esteira.test.ts`; Modify `lib/hub/leadsDoGerente.ts` (`rotaDosLeads`), `lib/hub/notificacoes.ts`, e os testes dos dois.

**Interfaces.** Consumes `iniciais` de `lib/hub/formatar.ts` e `mesDoInstante` de `lib/hub/desempenho.ts`. Produces:

```ts
export interface EsteiraLida { /* a saída da Task 4, com datas em string ISO */ }
export type CartaoLido = EsteiraLida['colunas']['TRIAGEM']['cartoes'][number]
export interface FiltrosDaEsteira { mes: string | null; corretor: string | null; canal: OrigemNaFila | null; quantos: Record<ColunaDaEsteira, number> }
export function lerFiltrosDaEsteira(consulta: { get(chave: string): string | null }, agora: Date): FiltrosDaEsteira
export function caminhoDaEsteira(f: FiltrosDaEsteira): string
export function ehLinkAntigoDaLista(consulta: { get(chave: string): string | null }): boolean
export function textoDoCartao(c: CartaoLido, agora: Date): string
export function origemDoCartao(o: CartaoLido['origem']): string
```

- [ ] **Step 1: testes de `textoDoCartao`**, um por linha, com `AGORA` fixo e o texto exato: "Chegou há 12 min", "Chegou há 3 h", "Espera há 2 dias", "Bruno recusou", "Bruno não respondeu", "Espera o aceite, 3 min", "Espera o aceite" (já expirado), "Falar com a pessoa", "Sem contato há 3 dias", "Combinar a visita", "Remarcar a visita", "Negociação cancelada", "Sem novidade há 8 dias", "Sexta, 18/12, às 10h", "Sábado, 19/12, às 9h30", "Falta o resultado da visita", "Sem retorno há 2 dias", "Visitou, falta negociar", "Falta 1 documento", "Faltam 2 documentos", "Em análise na Caixa", "Conforme, falta assinar", "Em análise na Caixa, parado há 12 dias", "Retomou, falta nova análise", "Assinou em 14/12". Datas em Fortaleza. Motivo desconhecido devolve "Em andamento". No plural, 1 dia é "há 1 dia".

  Etapas do processo: `DOCUMENTOS_RECEBIDOS` "Documentos recebidos", `ANALISE_CREDITO` "Crédito aprovado, falta simular", `SIMULACAO` "Falta o aceite da simulação", `AGUARDANDO_ASSINATURA` "Falta assinar o formulário", `DOCUMENTACAO_ENVIADA` "Enviado ao banco", `EM_ANALISE` "Em análise na Caixa", `INCONFORME` "Não conforme, falta corrigir", `CONFORME` "Conforme, falta assinar", sem processo "Falta abrir o processo".
- [ ] **Step 2: testes de `origemDoCartao`:** `'1203 · FGTS na entrada'` dá "FGTS na entrada"; `'120330001'` com campanha "Saia do aluguel" dá a campanha; só número e sem campanha dá o rótulo do canal; tudo nulo dá "Origem não informada".
- [ ] **Step 3: testes da URL:** `triagem=abc` dá 3; `triagem=999999` dá 1000; mês futuro ou inválido dá `null`; canal desconhecido dá `null`; `ehLinkAntigoDaLista` é `true` para `estado`, `busca`, `atribuicao`, `origem`, `ordem` e `pagina`, e `false` para `mes`, `canal`, `corretor`, `triagem=23` e consulta vazia. `triagem=NAO_TRIADO` é `true` (chave repetida: número é da esteira, palavra é da Lista), e `credito=RECUSADO` também.
- [ ] **Step 4:** `cd packages/site && bun test lib/hub/esteira.test.ts`. Esperado: FAIL. Implementar. Esperado: PASS.
- [ ] **Step 5:** `rotaDosLeads` passa a usar `/dwhub/leads/lista`, e `notificacoes.ts` leva a gerente à Lista e o corretor a `/dwhub/leads`. Ajustar os testes dos dois e procurar outros usos de `'/dwhub/leads'`; o item do menu continua em `/dwhub/leads`.
- [ ] **Step 6:** `git commit -m "feat(site): texts, address and origin of the leads board"`

### Task 6: desenho, tela e régua

**Files:** Modify `design/dw-hub.pen`, `fidelity.config.json`; Create `design/telas/<id>.png`, `Esteira.tsx`, `Esteira.stories.tsx`, `Esteira.test.tsx`, `AbasDeLeads.tsx`, `EsteiraConectada.tsx`, `app/dwhub/(protegido)/leads/lista/page.tsx`; Modify `app/dwhub/(protegido)/leads/page.tsx`, `Leads.tsx` (abas), `catalogo.css`.

**Interfaces.** Consumes tudo da Task 5. Produces `Esteira(props: EsteiraProps)`, só com dados já formatados, e `AbasDeLeads({ ativa: 'esteira' | 'lista' })`.

- [ ] **Step 1: desenho.** Com o skill `fidelity` e a ferramenta do pen, criar "A02.1 · Esteira" e "A02.1 · Esteira vazia" ao lado da A02 (`usvJ9`), com os componentes do Hub: abas, resumo com dois números, cinco colunas, 3 cartões cada, um vermelho em Triagem, Corretor e Visita, "mais N". Os dados do `01-esteira.png`. Salvar no app.
- [ ] **Step 2: o Gabriel aprova o desenho** pelo PNG exportado (`bun fidelity:pen export <id>`). **Parar aqui até o ok.**
- [ ] **Step 3: testes da tela**
  - `mostra as cinco colunas com o número e o total do mês`.
  - `o cartão não é link nem botão`.
  - `o vencido tem o texto do atraso`, e não só a cor.
  - `"mais 4" aparece com 7 pessoas e 3 cartões, e some com a coluna inteira`; clicar chama `aoAbrirMais('TRIAGEM')`.
  - `coluna vazia diz "Ninguém aqui agora"`; `filtro sem ninguém oferece "Limpar filtros"`.
  - `sem meta, o resumo não mostra "meta de"`.
  - `as abas mostram só Esteira e Lista`.
- [ ] **Step 4:** `bun test components/hub/gerente/Esteira.test.tsx`. Esperado: FAIL. Implementar `Esteira` e `AbasDeLeads`. Esperado: PASS. Cada coluna é uma `section` com título; os cartões, uma lista.
- [ ] **Step 5: ligar à API**, no formato de `DesempenhoConectada`: `useLeitura` com `manterAoTrocar`, releitura padrão de 30 s, `EstadoDaTela` no carregamento e no erro, com as abas visíveis nos dois. "mais N" soma 20 à coluna; trocar mês ou filtro volta todas a 3. "Novo lead" usa `acaoNovoLead`. `leads/page.tsx`: gerente com `ehLinkAntigoDaLista` vai para `/dwhub/leads/lista` com a mesma consulta (substituindo o histórico); corretor segue na B02. `leads/lista/page.tsx` monta a A02 e só aceita `GERENTE`.
- [ ] **Step 6: régua.** Stories com dado fixo e `fidelity: { pen: '<id>', kind: 'screens' }`, os dois nós num grupo `esteira` em `fidelity.config.json`. `bun fidelity --group esteira`. Esperado: código 0. Rodar também o grupo `admin`, porque a A02 ganhou as abas; se ela sair do alvo, atualizar o nó `usvJ9` no pen.
- [ ] **Step 7: conferir no navegador** com o banco local: agendar visita muda a coluna, "mais N" sobrevive à releitura, link antigo cai na Lista, e em 390 px as colunas rolam de lado.
- [ ] **Step 8:** `git commit -m "feat(site): the leads board for the manager"`

### Task 7: fechar

- [ ] **Step 1:** em `packages/api`, `bun test src/hub src/documento src/lead`; em `packages/site`, `bun test ./lib ./components ./app`; `tsc` nos dois; `bun run lint` na raiz. Tudo passa.
- [ ] **Step 2:** atualizar com a `origin/main` e repetir o Step 1 se #439 ou #441 tiverem entrado.
- [ ] **Step 3:** `/revisar-pr`; corrigir o que procede, com teste, provando o vermelho por cópia de backup, nunca `git checkout`.
- [ ] **Step 4:** abrir a PR em português, com os "Pronto quando" da task, um a um, e o que fica para a 130.2 e a 130.3. O merge é do Gabriel.
- [ ] **Step 5:** pôr o link da PR na task do ClickUp. O status só muda depois do merge.
