# Hub · "Ainda não implementado" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nenhum controle do Hub continua mudo. Cada um ou faz o que promete, ou leva a uma tela "ainda não implementado" que diz o que falta e a task que resolve, ou aparece desabilitado com dica.

**Architecture:**
- Uma lista única, `lib/hub/pendencias.ts`, com id, título, telas, o que falta e a task. Dela saem a ação de clique (`pendente(id)`) e a rota da tela G06 (`/dwhub/em-construcao/[id]`).
- A G06 e a página da lista, `/dwhub/em-construcao`, mostram o detalhe só fora de produção (`NEXT_PUBLIC_VERCEL_ENV`).
- `Busca`, `Seletor` e o sino levam sozinhos à pendência quando ninguém lhes dá ação.
- O tipo da ação da navbar passa a exigir `aoClicar` ou `desabilitado`.

**Tech Stack:** Next 16 (app router, client components), React, `bun test` (funções puras do site), Playwright (e2e sem sessão), Storybook e `bun fidelity`, pen (`design/dw-hub.pen`, via MCP do pen).

**Spec:** `docs/superpowers/specs/2026-09-25-hub-ainda-nao-implementado-design.md`. Leia a seção "Ponto a ponto" antes de cada task de tela.

## Global Constraints

- Em produção (`NEXT_PUBLIC_VERCEL_ENV === 'production'`), nada de link de task nem de "sem task". Em qualquer outro valor, inclusive vazio, o detalhe aparece.
- Nenhum botão é removido. O que é redundante vira pendente com `talvezRemover: true`.
- Os pontos da seção "Fica com outra task" do spec **não mudam**.
- Os textos só mudam onde o controle muda (a dica de um desabilitado). A troca de nomes é a entrega 2.
- Testes do site: `cd packages/site && bun test <arquivo>`. Nunca `bun run test` da raiz.
- Lint: `bun x biome check --diagnostic-level=error <arquivos tocados>` da raiz. Nunca `biome check --write` fora dos arquivos tocados.
- Pen: só pelo MCP do pen, no `design/dw-hub.pen` **desta worktree**, com o Pen ≥ 1.2.14 aberto nele. Salvar exige o Cmd+S do usuário.
- Depois de exportar um alvo: `bun fidelity:pen export <id>` e `bun fidelity --pen <id>`, um `--pen` por vez.
- Em job de background: `export PATH="$HOME/.bun/bin:$PATH"`, e `/usr/bin/git` em vez de `git`.

## Review Focus

1. **Id de pendência desconhecido na URL** (alguém digita `/dwhub/em-construcao/xyz`): a G06 abre sem quebrar, sem nome, e mostra o id só fora de produção. Teste na Task 1 (`pendenciaPorId('xyz') === null`) e na Task 3 (story `IdDesconhecido`).
2. **"Voltar" sem histórico** (a G06 aberta direto, numa aba nova): leva para `/dwhub`, e não para fora do site. Teste na Task 3 (`destinoDoVoltar(1) === '/dwhub'`).
3. **Busca que já filtra** (B02, B04, B10 passam `aoMudar`): continua filtrando e **não** leva à G06 no foco. Teste na Task 4 (`acaoDaBusca({ aoMudar })` não devolve pendência).
4. **Botão desligado com dica, clicado:** não navega e mostra o `title`. Garantido pelo `Botao` (`disabled`). A Task 4 confere que a navbar repassa `desabilitado` e `dica`.
5. **Item da lista sem uso, ou id usado que não existe:** a página mentiria. Teste na Task 8 (varredura dos fontes).

---

### Task 1: A lista de pendências e o ambiente

**Files:**
- Create: `packages/site/lib/hub/pendencias.ts`
- Create: `packages/site/lib/hub/pendencias.test.ts`
- Create: `packages/site/lib/hub/ambiente.ts`
- Create: `packages/site/lib/hub/ambiente.test.ts`

**Interfaces:**
- Produces:
  - `interface Pendencia { titulo: string; telas: readonly string[]; falta: string; task: string | null; talvezRemover?: true }`
  - `PENDENCIAS`
  - `type IdDaPendencia`
  - `rotaDaPendencia(id): string`
  - `pendente(id): () => void`
  - `pendenciaPorId(id: string): (Pendencia & { id: IdDaPendencia }) | null`
  - `pendenciasEmOrdem(): (Pendencia & { id: IdDaPendencia })[]`
  - `urlDaTask(task: string): string`
  - `ehProducao(ambiente?: string): boolean`

- [ ] **Step 1: Escrever os testes que falham**

`packages/site/lib/hub/ambiente.test.ts`:
```ts
import { describe, expect, it } from 'bun:test'
import { ehProducao } from './ambiente'

describe('hub · ambiente', () => {
	it('só produção é produção', () => {
		expect(ehProducao('production')).toBe(true)
		expect(ehProducao('preview')).toBe(false)
		expect(ehProducao('development')).toBe(false)
	})
	it('sem a variável (o local) não é produção', () => expect(ehProducao(undefined)).toBe(false))
})
```

`packages/site/lib/hub/pendencias.test.ts`:
```ts
import { describe, expect, it } from 'bun:test'
import { PENDENCIAS, pendenciaPorId, pendenciasEmOrdem, rotaDaPendencia, urlDaTask } from './pendencias'

describe('hub · pendências', () => {
	it('a rota da G06 leva o id', () =>
		expect(rotaDaPendencia('convidar-usuario')).toBe('/dwhub/em-construcao/convidar-usuario'))
	it('id desconhecido não quebra: devolve nulo', () => expect(pendenciaPorId('xyz')).toBeNull())
	it('id conhecido devolve o item com o id', () =>
		expect(pendenciaPorId('central-de-notificacoes')).toMatchObject({
			id: 'central-de-notificacoes',
			task: '86e3dbq6d',
		}))
	it('a ordem põe as sem task primeiro, e dentro de cada grupo pelo título', () => {
		const ordem = pendenciasEmOrdem()
		const primeiraComTask = ordem.findIndex(p => p.task !== null)
		expect(ordem.slice(0, primeiraComTask).every(p => p.task === null)).toBe(true)
		expect(ordem.slice(primeiraComTask).every(p => p.task !== null)).toBe(true)
		const semTask = ordem.slice(0, primeiraComTask).map(p => p.titulo)
		expect(semTask).toEqual([...semTask].sort((a, b) => a.localeCompare(b, 'pt-BR')))
	})
	it('a task vira o link do ClickUp', () => expect(urlDaTask('86e3dbq6d')).toBe('https://app.clickup.com/t/86e3dbq6d'))
	it('todo item tem título, pelo menos uma tela e o que falta', () => {
		for (const p of Object.values(PENDENCIAS)) {
			expect(p.titulo.length).toBeGreaterThan(0)
			expect(p.telas.length).toBeGreaterThan(0)
			expect(p.falta.length).toBeGreaterThan(0)
		}
	})
	it('são 27, e 19 sem task (spec, "Fora de escopo")', () => {
		const lista = Object.values(PENDENCIAS)
		expect(lista).toHaveLength(27)
		expect(lista.filter(p => p.task === null)).toHaveLength(19)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/site && bun test lib/hub/ambiente.test.ts lib/hub/pendencias.test.ts`
Expected: FAIL com "Cannot find module './ambiente'" e "'./pendencias'".

- [ ] **Step 3: Implementar**

`packages/site/lib/hub/ambiente.ts`:
```ts
/**
 * Produção é só onde a Vercel diz `production`. A prévia (`preview`), o local (a variável vem
 * vazia) e qualquer outro valor contam como ambiente da equipe: é lá que a G06 mostra a task.
 */
export function ehProducao(ambiente: string | undefined = process.env.NEXT_PUBLIC_VERCEL_ENV): boolean {
	return ambiente === 'production'
}
```

`packages/site/lib/hub/pendencias.ts`, com os 27 itens do spec, na ordem das tabelas:
```ts
/**
 * O que o Hub promete e ainda não faz (spec 2026-09-25-hub-ainda-nao-implementado-design.md).
 * Cada controle sem destino leva à G06 por `pendente(id)`, e a página `/dwhub/em-construcao`
 * lista tudo, as sem task primeiro. Resolveu uma? O botão ganha ação e o item sai daqui (o
 * teste de uso reclama se sobrar).
 */
export interface Pendencia {
	titulo: string
	/** Códigos das telas de onde se chega aqui (pen). */
	telas: readonly string[]
	/** O que falta construir para o controle funcionar. */
	falta: string
	/** Id da task no ClickUp, ou `null` enquanto ninguém criou. */
	task: string | null
	/** Botão redundante: remover é decisão de desenho (Gabriel, no pen). */
	talvezRemover?: true
}

export const PENDENCIAS = {
	'nova-simulacao-pela-lista': {
		titulo: 'Nova simulação a partir da lista',
		telas: ['A03', 'A07', 'C01'],
		falta: 'Escolher o processo antes de abrir a C04: a simulação é sempre de um processo.',
		task: null,
	},
	'detalhe-do-evento-de-auditoria': {
		titulo: 'Detalhe de um evento da auditoria',
		telas: ['A12'],
		falta: 'A tela de detalhe do evento (tela 70 do mapa).',
		task: null,
	},
	'convidar-usuario': {
		titulo: 'Convidar usuário',
		telas: ['D03'],
		falta: 'A tela de convite (62 do mapa) e o reenvio. A API já tem ConvidarUsuario; o front só tem o aceite.',
		task: null,
	},
	'cadastrar-empreendimento': {
		titulo: 'Cadastrar empreendimento',
		telas: ['A09'],
		falta: 'A tela de cadastro de empreendimento (53 do mapa).',
		task: '86e3dbq47',
	},
	'cadastrar-unidade': {
		titulo: 'Cadastrar unidade',
		telas: ['A10'],
		falta: 'A tela de cadastro de unidade (59 do mapa).',
		task: '86e3dbq47',
	},
	'editar-empreendimento': {
		titulo: 'Editar empreendimento',
		telas: ['A10'],
		falta: 'A edição do empreendimento (57 do mapa).',
		task: '86e3dbq47',
	},
	'publicar-empreendimento-no-app': {
		titulo: 'Ocultar ou publicar no app',
		telas: ['A10'],
		falta: 'Ligar a publicação do empreendimento no app do cliente.',
		task: '86e3dbq47',
	},
	'nova-acao-sem-definicao': {
		titulo: 'Nova ação',
		telas: ['G04', 'G05', 'B16'],
		falta: 'O pen desenhou o botão e ninguém definiu o que ele faz.',
		task: null,
		talvezRemover: true,
	},
	'cadastrar-lead': {
		titulo: 'Cadastrar lead',
		telas: ['B01'],
		falta: 'Criar lead pelo Hub; hoje ele só nasce na B14 ("Abrir um lead").',
		task: null,
	},
	'registrar-contato-pela-navbar': {
		titulo: 'Registrar contato pela barra',
		telas: ['B02'],
		falta: 'Escolher o lead antes; a ação já existe na linha de cada lead.',
		task: null,
		talvezRemover: true,
	},
	'agendar-visita-pela-navbar': {
		titulo: 'Agendar visita pela barra',
		telas: ['B05'],
		falta: 'Escolher o interesse antes; o agendamento já existe na linha de cada interesse.',
		task: null,
		talvezRemover: true,
	},
	'iniciar-negociacao-pelo-estoque': {
		titulo: 'Iniciar negociação a partir do estoque',
		telas: ['B10'],
		falta: 'Escolher o cliente antes: a B07 exige ?cliente=.',
		task: null,
	},
	'registrar-entrega-do-imovel': {
		titulo: 'Registrar a entrega do imóvel',
		telas: ['B08'],
		falta: 'A confirmação da entrega (desenho e diálogo). A API está pronta: PATCH /negociacoes/:id/etapa.',
		task: null,
	},
	'historico-de-documentos': {
		titulo: 'Histórico de documentos',
		telas: ['B09'],
		falta: 'O histórico de envios e revisões dos documentos do cliente.',
		task: null,
	},
	'ver-documento-pelo-corretor': {
		titulo: 'Ver documento (corretor)',
		telas: ['B09'],
		falta: 'Um visualizador de documento para o corretor; a C03 é só do correspondente.',
		task: null,
	},
	'central-de-notificacoes': {
		titulo: 'Central de notificações',
		telas: ['todas'],
		falta: 'A tela G02, que o sino abre.',
		task: '86e3dbq6d',
	},
	'busca-global': {
		titulo: 'Busca global',
		telas: ['todas'],
		falta: 'A tela G01: resultados agrupados por cliente, CPF e unidade.',
		task: null,
	},
	'busca-nas-listas': {
		titulo: 'Busca nas listas',
		telas: ['D04', 'A03', 'D03', 'A07', 'A10'],
		falta: 'Filtrar a lista pelo texto digitado.',
		task: '86e3dbq8w',
	},
	'filtros-das-listas': {
		titulo: 'Filtros das listas',
		telas: ['D04', 'A03', 'A12', 'D03', 'A07', 'A09', 'C01', 'B01', 'B04', 'B02', 'B05'],
		falta: 'O menu de opções do filtro e o recorte na API.',
		task: '86e3dbq8w',
	},
	'visualizador-de-documento': {
		titulo: 'Visualizador de documento',
		telas: ['C03'],
		falta: 'Mostrar o arquivo de verdade (zoom e girar); hoje é o desenho de exemplo do pen.',
		task: null,
	},
	'historico-do-processo': {
		titulo: 'Histórico do processo',
		telas: ['C02'],
		falta: 'A aba "Histórico" do processo na Caixa.',
		task: null,
	},
	'redistribuir-carteira-pela-linha': {
		titulo: 'Redistribuir carteira',
		telas: ['D03'],
		falta: 'A redistribuição avulsa pela linha da equipe; hoje ela só acontece ao desativar.',
		task: null,
	},
	'permissoes-do-usuario': {
		titulo: 'Permissões do usuário',
		telas: ['D03'],
		falta: 'A tela de perfil e permissões do usuário (63 do mapa).',
		task: null,
	},
	'historico-da-unidade': {
		titulo: 'Histórico da unidade',
		telas: ['A10'],
		falta: 'O detalhe e o histórico da unidade (58 do mapa).',
		task: null,
	},
	'abas-do-cliente': {
		titulo: 'Abas do cliente',
		telas: ['D05', 'B16'],
		falta: 'O conteúdo das abas Interesses, Documentos, Negociação, Financiamento, Visitas e Histórico.',
		task: '86e3dbq00',
	},
	'abas-da-negociacao': {
		titulo: 'Abas da negociação',
		telas: ['B08'],
		falta: 'O conteúdo das abas Documentos, Financiamento, Visitas e Histórico, e as contagens.',
		task: null,
	},
	'registrar-interesse-pelo-hub': {
		titulo: 'Registrar interesse pelo Hub',
		telas: ['B14'],
		falta: 'Registrar o interesse do cliente numa unidade pelo Hub; hoje só pelo app.',
		task: null,
	},
} as const satisfies Record<string, Pendencia>

export type IdDaPendencia = keyof typeof PENDENCIAS

export function rotaDaPendencia(id: IdDaPendencia): string {
	return `/dwhub/em-construcao/${id}`
}

/** A ação de clique de um controle sem destino: vai para a G06 daquela pendência. */
export function pendente(id: IdDaPendencia): () => void {
	return () => {
		window.location.assign(rotaDaPendencia(id))
	}
}

export function pendenciaPorId(id: string): (Pendencia & { id: IdDaPendencia }) | null {
	if (!Object.hasOwn(PENDENCIAS, id)) return null
	const chave = id as IdDaPendencia
	return { id: chave, ...PENDENCIAS[chave] }
}

/** A lista da página: primeiro o que não tem task, que é o que falta criar no backlog. */
export function pendenciasEmOrdem(): (Pendencia & { id: IdDaPendencia })[] {
	return (Object.keys(PENDENCIAS) as IdDaPendencia[])
		.map(id => ({ id, ...PENDENCIAS[id] }) as Pendencia & { id: IdDaPendencia })
		.sort((a, b) => Number(a.task !== null) - Number(b.task !== null) || a.titulo.localeCompare(b.titulo, 'pt-BR'))
}

export function urlDaTask(task: string): string {
	return `https://app.clickup.com/t/${task}`
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/site && bun test lib/hub/ambiente.test.ts lib/hub/pendencias.test.ts`
Expected: PASS (9 testes).

- [ ] **Step 5: Commit**

```bash
/usr/bin/git add packages/site/lib/hub/pendencias.ts packages/site/lib/hub/pendencias.test.ts packages/site/lib/hub/ambiente.ts packages/site/lib/hub/ambiente.test.ts
/usr/bin/git commit -m "feat(hub): the list of what the Hub promises and does not do yet"
```

---

### Task 2: O pen: G06, G06.1 e o aviso

**Files:**
- Modify: `design/dw-hub.pen` (via MCP do pen)
- Modify: `fidelity.config.json` (grupo `perfil`)

**Interfaces:**
- Produces: os ids dos nós G06 (produção), G06 (prévia) e G06.1, que as stories da Task 3 usam em `parameters.fidelity.pen`. Registre os ids no commit.

- [ ] **Step 1: Abrir o pen desta worktree e conferir que ele carrega**

Run: `open -a /Applications/Pen.app "$PWD/design/dw-hub.pen"`, depois `mcp__pencil__get_app_state`.
Expected: editor ativo no `design/dw-hub.pen` desta worktree e as telas listadas (não "documento vazio"; se vazio, o Pen está abaixo da 1.2.14).

- [ ] **Step 2: Desenhar a G06 · Ainda não implementado (produção)**

Copie a G04 (`ANxCt`) para achar a navbar e a estrutura de tela, e troque o corpo por uma coluna só:
- Cabeçalho: título "Ainda não implementado"; subtítulo "Esta parte do Hub ainda está sendo construída".
- Um painel com o nome do que foi clicado (ex.: "Convidar usuário") e o texto "Quando ela ficar pronta, este botão passa a funcionar."
- O botão secundário (`D17x6v`) "Voltar", com o ícone `arrow-left`.
- Navbar do Dono, sem o botão verde.
- Tamanho 1440×900, `placeholder: true` durante o trabalho.

Nome: `G06 · Ainda não implementado (produção)`.

- [ ] **Step 3: Desenhar a variação de prévia**

Copie a G06 de produção e acrescente ao painel, abaixo do nome:
- "Telas: D03";
- "O que falta: A tela de convite (62 do mapa)…";
- um aviso `$navy-soft` com o ícone `ticket` e "Sem task ainda. Crie uma e registre em lib/hub/pendencias.ts.".

Nome: `G06 · Ainda não implementado (prévia, sem task)`.

- [ ] **Step 4: Desenhar a G06.1 · O que falta construir**

- Cabeçalho: "O que falta construir"; subtítulo "27 itens · 19 sem task".
- Um painel com linhas no molde das linhas de lista da D03: título, as telas, o que falta e, à direita, o selo `$danger` "Sem task" ou o selo `$info` com o id da task.
- Desenhe as 3 primeiras linhas sem task e 2 com task, na ordem que `pendenciasEmOrdem()` devolve.

Nome: `G06.1 · O que falta construir`.

- [ ] **Step 5: Conferir e pedir o save**

Rode no `execute` a checagem de problemas (`Get(tela, (n,c) => c.problems && Print(...))`) nas três telas: zero. Tire um `TakeScreenshot` de cada. Peça ao usuário o Cmd+S e confira a hora do arquivo com `stat`.

- [ ] **Step 6: Grupo da régua e commit**

Acrescente os três ids ao grupo `perfil` do `fidelity.config.json` (ao lado da G04 `ANxCt`), com rótulos iguais aos nomes. Formate com `bun x biome format --write fidelity.config.json`.
```bash
/usr/bin/git add design/dw-hub.pen fidelity.config.json
/usr/bin/git commit -m "design(hub): draw G06 (not built yet) and G06.1 (what is missing)"
```

---

### Task 3: As telas G06 e G06.1, e o aviso na tela

**Files:**
- Create: `packages/site/components/hub/perfil/EmConstrucao.tsx` (apresentação: G06, G06.1 e `AvisoEmConstrucao`; as telas comuns a todo papel moram em `perfil/`, como a G04)
- Create: `packages/site/components/hub/perfil/EmConstrucao.stories.tsx`
- Create: `packages/site/components/hub/perfil/conectadas/EmConstrucaoConectada.tsx`
- Create: `packages/site/app/dwhub/(protegido)/em-construcao/[id]/page.tsx`
- Create: `packages/site/app/dwhub/(protegido)/em-construcao/page.tsx`
- Create: `packages/site/lib/hub/voltar.ts` e `packages/site/lib/hub/voltar.test.ts`
- Modify: `packages/site/components/hub/catalogo.css` (as classes `dwhub-em-construcao*`, novas, do nó da G06)
- Test: `packages/site/e2e/em-construcao.spec.ts`

**Interfaces:**
- Consumes: `pendenciaPorId`, `pendenciasEmOrdem`, `urlDaTask`, `ehProducao`, `IdDaPendencia`, `Pendencia` (Task 1).
- Produces:
  - `EmConstrucao(props: { navbar: NavbarProps; pendencia: (Pendencia & { id: string }) | null; idPedido: string; producao: boolean; aoVoltar?: () => void })`
  - `ListaDoQueFalta(props: { navbar: NavbarProps; itens: (Pendencia & { id: string })[] })`
  - `AvisoEmConstrucao(props: { id: IdDaPendencia; producao?: boolean })`, com `producao` padrão `ehProducao()`, importado de `@/components/hub/perfil/EmConstrucao`
  - `destinoDoVoltar(tamanhoDoHistorico: number): 'voltar' | '/dwhub'`

- [ ] **Step 1: Teste do "Voltar" (Review Focus 2)**

`packages/site/lib/hub/voltar.test.ts`:
```ts
import { describe, expect, it } from 'bun:test'
import { destinoDoVoltar } from './voltar'

describe('hub · voltar da G06', () => {
	it('aberta direto (sem histórico): vai para o início do Hub', () => expect(destinoDoVoltar(1)).toBe('/dwhub'))
	it('com histórico: volta', () => expect(destinoDoVoltar(2)).toBe('voltar'))
})
```
Run: `cd packages/site && bun test lib/hub/voltar.test.ts`. Expected: FAIL (módulo não existe).

- [ ] **Step 2: Implementar `voltar.ts`**

```ts
/** `history.length` é 1 numa aba nova: não há para onde voltar dentro do site. */
export function destinoDoVoltar(tamanhoDoHistorico: number): 'voltar' | '/dwhub' {
	return tamanhoDoHistorico > 1 ? 'voltar' : '/dwhub'
}
```
Run o teste de novo. Expected: PASS.

- [ ] **Step 3: O componente de apresentação**

Blocos que já existem e servem aqui (leia antes):
- `TelaHub`, que desenha o quadro e a navbar;
- `Cabecalho`, para título e subtítulo;
- `Painel`, o cartão com cabeçalho;
- `Botao`, o secundário é a variante `secundario`;
- `Nota`, a caixa tonal: `tom`, `icone` e texto (`children: string`);
- `Selo`, com `tom` `danger` ou `info`.

O miolo da G06 é novo: leia o nó com `bun fidelity:pen node <id da G06> --depth 4` e crie as classes `dwhub-em-construcao` e `dwhub-em-construcao-linha` no `catalogo.css`, com os tokens de espaçamento e cor que o nó usa (`var(--…)`). Não use valor arbitrário.

`perfil/EmConstrucao.tsx`:
```tsx
import { ArrowLeft, Ticket } from 'lucide-react'
import { ehProducao } from '@/lib/hub/ambiente'
import { type IdDaPendencia, type Pendencia, pendenciaPorId, urlDaTask } from '@/lib/hub/pendencias'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import type { NavbarProps } from '../Navbar'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { Selo } from '../Selo'
import { TelaHub } from '../TelaHub'

type ItemDaLista = Pendencia & { id: string }

/** O que só a equipe vê: as telas, o que falta e a task (ou o aviso de que não há). */
function Detalhe({ p }: { p: ItemDaLista }) {
	return (
		<>
			<p>Telas: {p.telas.join(', ')}</p>
			<p>O que falta: {p.falta}</p>
			{p.task ? (
				<a href={urlDaTask(p.task)} target="_blank" rel="noreferrer">
					Task no ClickUp · {p.task}
				</a>
			) : (
				<Nota tom="navy" icone={Ticket}>
					Sem task ainda. Crie uma e registre em lib/hub/pendencias.ts.
				</Nota>
			)}
		</>
	)
}

/** G06 · Ainda não implementado. Em produção, só o texto amigável (spec, decisão 4). */
export function EmConstrucao(props: {
	navbar: NavbarProps
	pendencia: ItemDaLista | null
	idPedido: string
	producao: boolean
	aoVoltar?: () => void
}) {
	return (
		<TelaHub navbar={props.navbar}>
			<Cabecalho titulo="Ainda não implementado" subtitulo="Esta parte do Hub ainda está sendo construída" />
			<Painel titulo={props.pendencia?.titulo ?? 'Esta função'}>
				<div className="dwhub-em-construcao">
					<p>Quando ela ficar pronta, este botão passa a funcionar.</p>
					{!props.producao && props.pendencia ? <Detalhe p={props.pendencia} /> : null}
					{!props.producao && !props.pendencia ? <p>Pendência desconhecida: {props.idPedido}</p> : null}
					<Botao variante="secundario" icone={ArrowLeft} aoClicar={props.aoVoltar}>
						Voltar
					</Botao>
				</div>
			</Painel>
		</TelaHub>
	)
}

/** G06.1 · O que falta construir: as sem task primeiro (a ordem vem de `pendenciasEmOrdem`). */
export function ListaDoQueFalta(props: { navbar: NavbarProps; itens: ItemDaLista[]; total?: number; semTask?: number }) {
	const total = props.total ?? props.itens.length
	const semTask = props.semTask ?? props.itens.filter(i => i.task === null).length
	return (
		<TelaHub navbar={props.navbar}>
			<Cabecalho titulo="O que falta construir" subtitulo={`${total} itens · ${semTask} sem task`} />
			<Painel titulo="Pendências" subtitulo="O que o Hub promete e ainda não faz">
				{props.itens.map(p => (
					<div key={p.id} className="dwhub-em-construcao-linha">
						<div className="dwhub-em-construcao">
							<strong>{p.titulo}</strong>
							<p>
								{p.telas.join(', ')} · {p.falta}
							</p>
						</div>
						{p.talvezRemover ? <Selo tom="neutro">talvez remover</Selo> : null}
						{p.task ? (
							<a href={urlDaTask(p.task)} target="_blank" rel="noreferrer">
								<Selo tom="info">{p.task}</Selo>
							</a>
						) : (
							<Selo tom="danger">Sem task</Selo>
						)}
					</div>
				))}
			</Painel>
		</TelaHub>
	)
}

/** Para aba ou painel sem conteúdo: o mesmo aviso, sem sair da tela. */
export function AvisoEmConstrucao({ id, producao = ehProducao() }: { id: IdDaPendencia; producao?: boolean }) {
	const p = pendenciaPorId(id)
	return (
		<div className="dwhub-em-construcao" data-slot="em-construcao">
			<p>Esta parte ainda está sendo construída.</p>
			{!producao && p ? <Detalhe p={p} /> : null}
		</div>
	)
}
```
Se o nó do pen tiver outra hierarquia (ordem dos textos, onde fica o selo), siga o nó. O pen é a referência, não este rascunho.

- [ ] **Step 4: As stories com alvo no pen**

`perfil/EmConstrucao.stories.tsx`, com os ids registrados no commit da Task 2:
```tsx
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { pendenciaPorId, pendenciasEmOrdem } from '@/lib/hub/pendencias'
import { AREAS_DO_DONO } from '../Navbar'
import { EmConstrucao, ListaDoQueFalta } from './EmConstrucao'

const navbar = { iniciais: 'GF', areas: AREAS_DO_DONO, temNotificacao: true }

const meta: Meta<typeof EmConstrucao> = {
	title: 'Hub/Perfil/G06 Ainda não implementado',
	component: EmConstrucao,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Producao: StoryObj<typeof EmConstrucao> = {
	parameters: { fidelity: { pen: 'ID_G06_PRODUCAO', kind: 'screens' } },
	args: { navbar, pendencia: pendenciaPorId('convidar-usuario'), idPedido: 'convidar-usuario', producao: true },
}

export const PreviaSemTask: StoryObj<typeof EmConstrucao> = {
	parameters: { fidelity: { pen: 'ID_G06_PREVIA', kind: 'screens' } },
	args: { ...Producao.args, producao: false },
}

/** Review Focus 1: id que não existe não quebra a tela. */
export const IdDesconhecido: StoryObj<typeof EmConstrucao> = {
	args: { ...Producao.args, pendencia: null, idPedido: 'xyz', producao: false },
}

/** O pen desenha 5 linhas (3 sem task e 2 com); o cabeçalho conta a lista inteira. */
export const Lista: StoryObj<typeof ListaDoQueFalta> = {
	render: () => {
		const todas = pendenciasEmOrdem()
		const semTask = todas.filter(p => p.task === null)
		const comTask = todas.filter(p => p.task !== null)
		return (
			<ListaDoQueFalta
				navbar={navbar}
				itens={[...semTask.slice(0, 3), ...comTask.slice(0, 2)]}
				total={todas.length}
				semTask={semTask.length}
			/>
		)
	},
	parameters: { fidelity: { pen: 'ID_G06_1', kind: 'screens' } },
}
```
`ID_G06_PRODUCAO`, `ID_G06_PREVIA` e `ID_G06_1` são os três ids de nó que a Task 2 criou e escreveu na mensagem de commit (`/usr/bin/git log -1 --format=%B -- fidelity.config.json`). Troque os três antes de rodar a régua.

- [ ] **Step 5: A conectada e as páginas**

`perfil/conectadas/EmConstrucaoConectada.tsx`, no molde da `AlertasConectada` (o menu vem do papel; o do Dono já vem pelo `ExigePapel`):
```tsx
'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { ehProducao } from '@/lib/hub/ambiente'
import { pendenciaPorId, pendenciasEmOrdem } from '@/lib/hub/pendencias'
import type { Perfil } from '@/lib/hub/perfil'
import { destinoDoVoltar } from '@/lib/hub/voltar'
import { AREAS_DO_CORRESPONDENTE, AREAS_DO_CORRETOR, type AreaHub, type NavbarProps } from '../../Navbar'
import { EmConstrucao, ListaDoQueFalta } from '../EmConstrucao'

const AREAS: Partial<Record<Perfil['papel'], AreaHub[]>> = {
	CORRETOR: AREAS_DO_CORRETOR,
	CORRESPONDENTE: AREAS_DO_CORRESPONDENTE,
}

function navbarDoPapel(iniciais: string, papel: Perfil['papel']): NavbarProps {
	return { iniciais, areas: AREAS[papel], temNotificacao: true }
}

/** G06 ligada: o "Voltar" volta, ou vai ao início quando a tela foi aberta direto. */
export function EmConstrucaoConectada({ id, iniciais, papel }: { id: string; iniciais: string; papel: Perfil['papel'] }) {
	const router = useRouter()
	return (
		<EmConstrucao
			navbar={navbarDoPapel(iniciais, papel)}
			pendencia={pendenciaPorId(id)}
			idPedido={id}
			producao={ehProducao()}
			aoVoltar={() => {
				const destino = destinoDoVoltar(window.history.length)
				if (destino === 'voltar') router.back()
				else router.push(destino)
			}}
		/>
	)
}

/** G06.1: ferramenta da equipe. Em produção volta ao início (spec, "A página da lista"). */
export function ListaDoQueFaltaConectada({ iniciais, papel }: { iniciais: string; papel: Perfil['papel'] }) {
	const router = useRouter()
	const producao = ehProducao()
	useEffect(() => {
		if (producao) router.replace('/dwhub')
	}, [producao, router])
	if (producao) return null
	return <ListaDoQueFalta navbar={navbarDoPapel(iniciais, papel)} itens={pendenciasEmOrdem()} />
}
```

`app/dwhub/(protegido)/em-construcao/[id]/page.tsx`:
```tsx
'use client'

import { useParams } from 'next/navigation'
import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { EmConstrucaoConectada } from '@/components/hub/perfil/conectadas/EmConstrucaoConectada'

/** G06 · Ainda não implementado: qualquer papel interno chega aqui por um botão sem destino. */
export default function EmConstrucaoPage() {
	const { id } = useParams<{ id: string }>()
	return (
		<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'DONO']} pagina="Ainda não implementado">
			{(iniciais, perfil) => <EmConstrucaoConectada id={id} iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
```

`app/dwhub/(protegido)/em-construcao/page.tsx`:
```tsx
'use client'

import { ExigePapel } from '@/components/hub/dono/conectadas/ExigePapel'
import { ListaDoQueFaltaConectada } from '@/components/hub/perfil/conectadas/EmConstrucaoConectada'

/** G06.1 · O que falta construir: fora do menu, só pelo endereço (e só fora de produção). */
export default function OQueFaltaPage() {
	return (
		<ExigePapel papeis={['CORRETOR', 'CORRESPONDENTE', 'DONO']} pagina="O que falta construir">
			{(iniciais, perfil) => <ListaDoQueFaltaConectada iniciais={iniciais} papel={perfil.papel} />}
		</ExigePapel>
	)
}
```

- [ ] **Step 6: E2E sem sessão**

`packages/site/e2e/em-construcao.spec.ts`, no molde de `sem-permissao.spec.ts`. Não há sessão forjada: veja o comentário daquele arquivo sobre o risco.
```ts
import { expect, test } from '@playwright/test'

/** G06 e G06.1. O caminho feliz exige sessão (ver sem-permissao.spec.ts); fica o fallback. */
test.describe('G06 · Ainda não implementado', () => {
	test('sem sessão, a G06 manda para o login', async ({ page }) => {
		await page.goto('/dwhub/em-construcao/convidar-usuario')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
	test('sem sessão, a lista também', async ({ page }) => {
		await page.goto('/dwhub/em-construcao')
		await expect(page).toHaveURL(/\/dwhub\/login/)
	})
})
```

- [ ] **Step 7: Verificar**

Run:
- `cd packages/site && bun test lib/hub && bun x tsc --noEmit -p .`
- depois, da raiz, `bun fidelity:pen export` dos três ids e `bun fidelity --pen <id>` de cada um, um por vez.

Expected: testes e `tsc` limpos; as três telas passando. Se reprovar, ajuste o componente e o CSS ao nó, não o contrário.

- [ ] **Step 8: Commit**

```bash
/usr/bin/git add packages/site/components/hub/perfil packages/site/components/hub/catalogo.css packages/site/app/dwhub/'(protegido)'/em-construcao packages/site/lib/hub/voltar.ts packages/site/lib/hub/voltar.test.ts packages/site/e2e/em-construcao.spec.ts design/telas
/usr/bin/git commit -m "feat(hub): G06 (not built yet) and G06.1 (what is missing)"
```

---

### Task 4: Componentes compartilhados: sino, busca, filtro e o carregando

**Files:**
- Modify: `packages/site/components/hub/Navbar.tsx` (sino, busca global, repasse de `desabilitado` e `dica`)
- Modify: `packages/site/components/hub/Busca.tsx`
- Modify: `packages/site/components/hub/Seletor.tsx`
- Modify: `packages/site/components/hub/EstadoDaTela.tsx`
- Create: `packages/site/lib/hub/acaoDaBusca.ts` e `packages/site/lib/hub/acaoDaBusca.test.ts`

**Interfaces:**
- Consumes: `pendente`, `IdDaPendencia` (Task 1).
- Produces:
  - `Busca` ganha `pendencia?: IdDaPendencia` (padrão `'busca-nas-listas'`), usada só sem `aoMudar`
  - `Seletor` sem `aoClicar` passa a chamar `pendente('filtros-das-listas')`
  - a ação da navbar aceita `desabilitado?: true` e `dica?: string` (a trava de tipo é da Task 8)
  - `EstadoDaTela` sempre desenha a ação desabilitada

- [ ] **Step 1: Teste da regra da busca (Review Focus 3)**

`lib/hub/acaoDaBusca.test.ts`:
```ts
import { describe, expect, it } from 'bun:test'
import { acaoDaBusca } from './acaoDaBusca'

describe('hub · busca sem filtro leva à pendência', () => {
	it('busca que filtra (aoMudar) nunca vira pendência', () =>
		expect(acaoDaBusca({ aoMudar: () => {}, pendencia: 'busca-nas-listas' })).toEqual({ tipo: 'filtra' }))
	it('busca sem aoMudar leva à pendência dada', () =>
		expect(acaoDaBusca({ pendencia: 'busca-global' })).toEqual({ tipo: 'pendente', id: 'busca-global' }))
	it('sem pendência dada, é a das listas', () =>
		expect(acaoDaBusca({})).toEqual({ tipo: 'pendente', id: 'busca-nas-listas' }))
})
```
Run: `cd packages/site && bun test lib/hub/acaoDaBusca.test.ts`. Expected: FAIL.

- [ ] **Step 2: Implementar `acaoDaBusca.ts`**

```ts
import type { IdDaPendencia } from './pendencias'

export function acaoDaBusca(p: { aoMudar?: (v: string) => void; pendencia?: IdDaPendencia }):
	| { tipo: 'filtra' }
	| { tipo: 'pendente'; id: IdDaPendencia } {
	if (p.aoMudar) return { tipo: 'filtra' }
	return { tipo: 'pendente', id: p.pendencia ?? 'busca-nas-listas' }
}
```
Run o teste. Expected: PASS.

- [ ] **Step 3: `Busca`, `Seletor`, `Navbar` e `EstadoDaTela`**

`Busca.tsx`: acrescentar `pendencia?: IdDaPendencia` às props e, no `<input>`:
```tsx
const acao = acaoDaBusca({ aoMudar, pendencia })
// …
onChange={acao.tipo === 'filtra' ? evento => aoMudar?.(evento.target.value) : undefined}
onFocus={acao.tipo === 'pendente' ? pendente(acao.id) : undefined}
readOnly={acao.tipo === 'pendente'}
```

`Seletor.tsx`: `onClick={aoClicar ?? pendente('filtros-das-listas')}`, com um comentário: "Sem ação o filtro não fica mudo: leva à G06 (spec 2026-09-25, filtros-das-listas)".

`Navbar.tsx`:
- A busca: `<Busca placeholder="Buscar cliente, CPF, unidade…" largura={280} pendencia="busca-global" />`.
- O sino: `onClick={pendente('central-de-notificacoes')}` no `<button className="dwhub-notificacoes">`.
- A ação:
```tsx
acao?: { rotulo: string; icone: LucideIcon; aoClicar?: () => void; desabilitado?: true; dica?: string }
// …
<Botao variante="primario" icone={acao.icone} aoClicar={acao.aoClicar} desabilitado={acao.desabilitado} dica={acao.dica}>
```

`EstadoDaTela.tsx`: carregando e erro não agem.
```tsx
const acao = navbar.acao ? { rotulo: navbar.acao.rotulo, icone: navbar.acao.icone, desabilitado: true as const } : undefined
return <TelaHub navbar={{ ...navbar, acao }}>…
```

- [ ] **Step 4: Verificar**

Run:
- `cd packages/site && bun test lib/hub && bun x tsc --noEmit -p .`
- da raiz, `bun fidelity` (tudo).

Expected: nenhuma tela que passava reprova. A busca com `readOnly` tem a mesma aparência; se a régua acusar, é o placeholder, e o CSS de `readonly` deve ficar igual ao do campo normal.

- [ ] **Step 5: Commit**

```bash
/usr/bin/git add packages/site/components/hub/Navbar.tsx packages/site/components/hub/Busca.tsx packages/site/components/hub/Seletor.tsx packages/site/components/hub/EstadoDaTela.tsx packages/site/lib/hub/acaoDaBusca.ts packages/site/lib/hub/acaoDaBusca.test.ts
/usr/bin/git commit -m "feat(hub): the bell, the searches and the filters go to what is missing instead of doing nothing"
```

---

### Task 5: Telas do corretor

**Onde mora a ação.** O botão verde que aparece na tela é montado na **apresentação** (`corretor/Leads.tsx:85`, `corretor/VisaoGeral.tsx:44`…), no `navbar={{ … acao }}` que ela passa à `TelaHub`. A `acao` da conectada (`corretor/conectadas/LeadsConectada.tsx:48`…) só vai para o `EstadoDaTela`, no carregando e no erro, e a Task 4 já a desliga lá. A mudança é na apresentação. A conectada só muda quando precisa passar uma prop nova.

- **Pendente:** a apresentação importa `pendente` e chama direto. A pendência é um fato do produto, não um dado da tela, e assim a story se comporta como o app.
- **Ligar ou desabilitar:** a apresentação ganha uma prop opcional. Com ela, `aoClicar`; sem ela, `desabilitado: true` e `dica`. A conectada decide quando passar.

**Files (modify):**
- `packages/site/components/hub/corretor/VisaoGeral.tsx:44` (B01 "Novo lead")
- `packages/site/components/hub/corretor/Leads.tsx:85` (B02 "Registrar contato")
- `packages/site/components/hub/corretor/Interesses.tsx:71` (B05 "Agendar visita")
- `packages/site/components/hub/corretor/Imoveis.tsx:69` (B10 "Iniciar negociação"; **não** mexer no "Ver detalhes" nem no seletor, que são da 86e3dbptv)
- `packages/site/components/hub/corretor/Negociacao.tsx:93` e `corretor/conectadas/NegociacaoConectada.tsx` (B08: navbar e abas)
- `packages/site/components/hub/corretor/NovaNegociacao.tsx:72` e `corretor/conectadas/NovaNegociacaoConectada.tsx` (B07)
- `packages/site/components/hub/corretor/Documentos.tsx:84` e `corretor/conectadas/DocumentosConectada.tsx` (B09: navbar, "Ver histórico", "Abrir", tipo do documento, "Pedir ao admin")
- `packages/site/components/hub/dono/NovoCliente.tsx:392` e `dono/conectadas/NovoClienteConectada.tsx` (B14: navbar, "Registrar um interesse")
- `packages/site/components/hub/dono/Cliente.tsx:64` e `dono/conectadas/ClienteConectada.tsx` (B16: "Nova ação", "Abrir negociação", abas)

**Interfaces:**
- Consumes: `pendente`, `rotaDaPendencia` (Task 1); `AvisoEmConstrucao` de `@/components/hub/perfil/EmConstrucao` (Task 3); a ação da navbar com `desabilitado` e `dica` (Task 4).
- Produces: as props novas das apresentações:
  - `Negociacao.aoAtualizarEtapa?: () => void`
  - `Negociacao.conteudoDaAba?: ReactNode`
  - `NovoCliente.aoNovoCliente?: () => void`
  - `Documentos.aoEscolherTipo`, que já existe e passa a ser ligada

- [ ] **Step 1: Os pendentes da navbar**

O padrão, na apresentação:
```tsx
import { pendente } from '@/lib/hub/pendencias'
// corretor/VisaoGeral.tsx:44
acao: { rotulo: 'Novo lead', icone: UserPlus, aoClicar: pendente('cadastrar-lead') },
```
- `corretor/Leads.tsx:85`: `pendente('registrar-contato-pela-navbar')`
- `corretor/Interesses.tsx:71`: `pendente('agendar-visita-pela-navbar')`
- `corretor/Imoveis.tsx:69`: `pendente('iniciar-negociacao-pelo-estoque')`
- `dono/Cliente.tsx:64`: `props.doDono ? undefined : { rotulo: 'Nova ação', icone: Plus, aoClicar: pendente('nova-acao-sem-definicao') }`

Mantenha o `rotulo` e o `icone` de cada uma.

- [ ] **Step 2: B08, "Atualizar etapa" (spec, linha 16)**

Em `corretor/Negociacao.tsx`, a navbar:
```tsx
acao: props.aoAtualizarEtapa
	? { rotulo: 'Atualizar etapa', icone: CircleArrowRight, aoClicar: props.aoAtualizarEtapa }
	: { rotulo: 'Atualizar etapa', icone: CircleArrowRight, desabilitado: true, dica: 'A etapa avança pelo financiamento' },
```
Em `NegociacaoConectada.tsx`, com a etapa crua da leitura (`CONTRATO_ASSINADO` é o único passo que o `PATCH /negociacoes/:id/etapa` aceita):
```tsx
aoAtualizarEtapa={etapa === 'CONTRATO_ASSINADO' ? pendente('registrar-entrega-do-imovel') : undefined}
```
As abas "Documentos", "Financiamento", "Visitas" e "Histórico" mostram `<AvisoEmConstrucao id="abas-da-negociacao" />` no lugar do corpo de hoje. `Negociacao.tsx` recebe o corpo por `conteudoDaAba?: ReactNode`, usado fora da aba da jornada. Tire as contagens fixas em 0 (`NegociacaoConectada.tsx:228-229`): a aba mostra só o nome.

- [ ] **Step 3: B07, a navbar faz o mesmo que "Confirmar bloqueio" (linha 17)**

Em `corretor/NovaNegociacao.tsx`, o "Confirmar bloqueio" (`:115-116`) usa `desabilitado={!marcado?.disponivel || props.confirmando}` e `aoClicar={props.aoConfirmar}`. A navbar (`:72`) reusa exatamente isso:
```tsx
acao:
	marcado?.disponivel && !props.confirmando && props.aoConfirmar
		? { rotulo: 'Iniciar negociação', icone: Handshake, aoClicar: props.aoConfirmar }
		: { rotulo: 'Iniciar negociação', icone: Handshake, desabilitado: true, dica: 'Escolha a unidade primeiro' },
```
Se `marcado` é calculado depois do `return (`, suba o cálculo para antes dele. A conectada já passa `aoConfirmar`, e ela não muda.

- [ ] **Step 4: B09**

Em `corretor/Documentos.tsx`:
- a navbar (`:84`) rola até o painel "Anexar novo documento" e foca o primeiro controle. Dê `id="anexar-documento"` à `<section>` desse painel (perto de `:96`; o `Painel` renderiza `<section>`, então envolva-o num `<div id>` se ele não repassar o `id`):
```tsx
acao: {
	rotulo: 'Anexar documento',
	icone: Paperclip,
	aoClicar: () => {
		const alvo = document.getElementById('anexar-documento')
		alvo?.scrollIntoView({ behavior: 'smooth', block: 'start' })
		alvo?.querySelector<HTMLElement>('input, select, button')?.focus()
	},
},
```
- "Ver histórico" (`:143`, `href="#"`) passa a `href={rotaDaPendencia('historico-de-documentos')}`.

Em `corretor/conectadas/DocumentosConectada.tsx`:
- "Abrir" (`:101-102` e `:157`): troque a navegação para `/dwhub/documentos/[id]` por `pendente('ver-documento-pelo-corretor')()`.
- O tipo do documento: passe `aoEscolherTipo={setTipoEscolhido}` à `Documentos` (o estado está em `:110`). Antes, confira que o tipo escolhido chega ao anexo. Se não chegar, é defeito à parte: anote no relatório da task e não ligue o campo.
- "Pedir ao admin" sem negociação: a apresentação desenha o botão desabilitado, com `dica="Sem negociação ativa, não há acesso a pedir"`, em vez do retorno calado de `:162`. O `Botao` já tem `dica`.

- [ ] **Step 5: B14 e B16**

- `dono/NovoCliente.tsx:392`:
```tsx
acao: props.aoNovoCliente
	? { rotulo: 'Novo cliente', icone: UserPlus, aoClicar: props.aoNovoCliente }
	: { rotulo: 'Novo cliente', icone: UserPlus, desabilitado: true, dica: 'Você já está no cadastro' },
```
Em `NovoClienteConectada.tsx`, passe `aoNovoCliente={aoCadastrarOutro}` só nos estados `criado`: é a mesma função de `:202`.
- B14, "Registrar um interesse" (linha 63): em `NovoClienteConectada.tsx:199-200`, troque o destino (o cliente) por `pendente('registrar-interesse-pelo-hub')`.
- B16, "Abrir negociação" fora de `UNIDADE_ESCOLHIDA` (linha 56): em `dono/Cliente.tsx:78-82`, quando `aoAbrirNegociacao` não vem, o botão aparece com `desabilitado` e `dica="O cliente ainda não escolheu a unidade"`.
- B16/D05, as abas (linhas 50-55): em `ClienteConectada.tsx`, passe `aoTrocarAba` e, fora da aba inicial, o conteúdo `<AvisoEmConstrucao id="abas-do-cliente" />`.

- [ ] **Step 6: Verificar**

Run:
- `cd packages/site && bun x tsc --noEmit -p . && bun test lib/hub`
- da raiz, `bun fidelity --group corretor`

Expected: tudo limpo; as telas do corretor que passavam continuam passando. Se uma tela com botão agora desabilitado reprovar só nesse botão, anote-a para a revisão do Gabriel (spec, seção "Pen", último item) e não mexa no pen.

- [ ] **Step 7: Commit**

```bash
/usr/bin/git add packages/site/components/hub/corretor packages/site/components/hub/dono/NovoCliente.tsx packages/site/components/hub/dono/conectadas/NovoClienteConectada.tsx packages/site/components/hub/dono/Cliente.tsx packages/site/components/hub/dono/conectadas/ClienteConectada.tsx
/usr/bin/git commit -m "feat(hub): no silent click left on the broker screens"
```

---

### Task 6: Telas do correspondente

**Onde mora a ação.** O botão verde da tela é montado na **apresentação**, no `navbar={{ … acao }}` que ela passa à `TelaHub`. A `acao` da conectada só vai para o `EstadoDaTela`, que a Task 4 já desliga. Os pendentes chamam `pendente('…')` direto na apresentação. Os condicionais trocam o `aoClicar: cond ? fn : undefined` de hoje por `desabilitado: true`.

**Files (modify):**
- `packages/site/components/hub/correspondente/VisaoGeral.tsx:52` (C01 "Nova simulação")
- `packages/site/components/hub/dono/Financiamentos.tsx:74` (A07 "Nova simulação")
- `packages/site/components/hub/dono/conectadas/ClientesConectada.tsx:41` (A03 do correspondente: a ação chega à `Clientes` por `navbarDoPapel`)
- `packages/site/components/hub/correspondente/Processo.tsx:212-217` (C02, aba "Histórico")
- `packages/site/components/hub/correspondente/Documento.tsx:66-70` e `:114-116` (C03)
- `packages/site/components/hub/correspondente/CadastrarSimulacao.tsx:135-139`, `RegistrarRetorno.tsx:88-92`, `Disponibilidade.tsx:67-71` (C04, C05 e C06)

**Interfaces:**
- Consumes: `pendente` (Task 1); `AvisoEmConstrucao` de `@/components/hub/perfil/EmConstrucao` (Task 3); a ação com `desabilitado` e `dica` (Task 4).

- [ ] **Step 1: "Nova simulação" nas três telas**

```tsx
import { pendente } from '@/lib/hub/pendencias'
acao: { rotulo: 'Nova simulação', icone: Calculator, aoClicar: pendente('nova-simulacao-pela-lista') },
```
em `correspondente/VisaoGeral.tsx:52`, `dono/Financiamentos.tsx:74` e `dono/conectadas/ClientesConectada.tsx:41`. Nesta última, só no ramo `correspondente`; o do Dono continua `acao: undefined`.

- [ ] **Step 2: C02, a aba "Histórico"**

Em `Processo.tsx:212-217`, troque o texto provisório por `<AvisoEmConstrucao id="historico-do-processo" />`.

- [ ] **Step 3: C03**

`Documento.tsx:66-70`:
```tsx
acao:
	props.podeDecidir && !props.ocupado
		? { rotulo: 'Aprovar documento', icone: Check, aoClicar: props.aoAprovar }
		: {
				rotulo: 'Aprovar documento',
				icone: Check,
				desabilitado: true,
				dica: props.podeDecidir ? undefined : 'Este documento já foi revisado',
			},
```
Se `props.aoAprovar` for opcional, o primeiro ramo precisa dele: acrescente `&& props.aoAprovar` à condição.
Os ícones de zoom e girar (`:114-116`): cada um vira `<button type="button" onClick={pendente('visualizador-de-documento')}>`, ou recebe esse `onClick` se já for botão, mantendo a classe e o `aria-label`.

- [ ] **Step 4: C04, C05 e C06 enquanto salvam**

O padrão, em `CadastrarSimulacao.tsx:135-139`:
```tsx
acao: props.salvando || !props.aoSalvar
	? { rotulo: 'Salvar simulação', icone: Check, desabilitado: true }
	: { rotulo: 'Salvar simulação', icone: Check, aoClicar: props.aoSalvar },
```
- `RegistrarRetorno.tsx:88-92`: o mesmo, com `'Registrar retorno'`, `Landmark` e `props.aoRegistrar`.
- `Disponibilidade.tsx:67-71`: o mesmo, com o rótulo e o ícone que dependem de `props.disponivel` e com `props.aoAlternarDisponivel`.

- [ ] **Step 5: Verificar e commitar**

Run:
- `cd packages/site && bun x tsc --noEmit -p .`
- da raiz, `bun fidelity --group correspondente`

Expected: limpo; as telas do correspondente que passavam continuam passando.
```bash
/usr/bin/git add packages/site/components/hub/correspondente packages/site/components/hub/dono/Financiamentos.tsx packages/site/components/hub/dono/conectadas/ClientesConectada.tsx
/usr/bin/git commit -m "feat(hub): no silent click left on the correspondent screens"
```

---

### Task 7: Telas do Dono e comuns

**Onde mora a ação.** O botão verde da tela é montado na **apresentação**, no `navbar={{ … acao }}` que ela passa à `TelaHub`. A `acao` da conectada só vai para o `EstadoDaTela`, que a Task 4 já desliga. Os pendentes chamam `pendente('…')` direto na apresentação.

**Files (modify):**
- `packages/site/components/hub/dono/Auditoria.tsx:82` e `:116-123`, `dono/conectadas/AuditoriaConectada.tsx` (A12)
- `packages/site/components/hub/dono/Equipe.tsx:71`, `dono/conectadas/EquipeConectada.tsx:92` (D03)
- `packages/site/components/hub/dono/Imoveis.tsx:61` (A09 "Novo empreendimento"; **não** mexer em "Ver unidades" nem em "Gerenciar")
- `packages/site/components/hub/dono/Unidades.tsx:57`, `:72`, `:75`, `dono/conectadas/UnidadesConectada.tsx:53` (A10)
- `packages/site/components/hub/dono/RegrasOperacionais.tsx:121` (G05)
- `packages/site/components/hub/perfil/Alertas.tsx:49` (G04)
- `packages/site/components/hub/dono/Clientes.tsx:63` (o padrão "Novo cliente", ver Step 3)

**Interfaces:**
- Consumes: `pendente` (Task 1); a ação com `desabilitado` e `dica` (Task 4).
- Produces: `Unidades.aoOcultarDoApp?: () => void` e `Unidades.aoEditar?: () => void`.

- [ ] **Step 1: Navbars**

```tsx
import { pendente } from '@/lib/hub/pendencias'
// dono/Auditoria.tsx:82
acao: { rotulo: 'Ver detalhe', icone: ScanSearch, aoClicar: pendente('detalhe-do-evento-de-auditoria') },
```
- `dono/Equipe.tsx:71`: `pendente('convidar-usuario')`
- `dono/Imoveis.tsx:61`: `pendente('cadastrar-empreendimento')`
- `dono/Unidades.tsx:57`: `pendente('cadastrar-unidade')`
- `dono/RegrasOperacionais.tsx:121`: `pendente('nova-acao-sem-definicao')`
- `perfil/Alertas.tsx:49`: `pendente('nova-acao-sem-definicao')`

Mantenha o rótulo e o ícone.

- [ ] **Step 2: Ações de linha e botões**

- A12: `AuditoriaConectada` passa `aoVerDetalhe={pendente('detalhe-do-evento-de-auditoria')}`, que a apresentação já recebe (`Auditoria.tsx:116-123`).
- D03, `EquipeConectada.tsx:92`: no lugar do retorno cedo, trate cada ação que hoje cai ali:
```tsx
if (acao === 'REDISTRIBUIR') return pendente('redistribuir-carteira-pela-linha')()
if (acao === 'PERMISSOES') return pendente('permissoes-do-usuario')()
if (acao === 'REENVIAR_CONVITE') return pendente('convidar-usuario')()
```
Os nomes das ações estão no tipo que a `Equipe` exporta. Use os nomes de lá, que podem diferir dos acima. "Desativar" e "Reativar" já funcionam e não mudam.
- A10: "Histórico" (`UnidadesConectada.tsx:53`) → `pendente('historico-da-unidade')`. "Ocultar do app" (`Unidades.tsx:72`) e "Editar" (`:75`) ganham `aoClicar={props.aoOcultarDoApp}` e `aoClicar={props.aoEditar}`. A conectada passa `pendente('publicar-empreendimento-no-app')` e `pendente('editar-empreendimento')`.

- [ ] **Step 3: O padrão de `dono/Clientes.tsx:63`**

A `Clientes` desenha `acao: { rotulo: 'Novo cliente', icone: UserPlus }` e deixa o `navbarDoPapel` sobrescrever. A conectada sempre sobrescreve: `acao: undefined` para o Dono, "Nova simulação" para o correspondente. Esse padrão sem clique não compila depois da Task 8. Tire a linha `:63`. Se alguma story da `Clientes` contar com o botão (confira no `bun fidelity --group dono`), passe-o na story por `navbarDoPapel`, com o `aoClicar` que a tela real teria.

- [ ] **Step 4: Verificar e commitar**

Run:
- `cd packages/site && bun x tsc --noEmit -p .`
- da raiz, `bun fidelity --group dono`, depois `--group admin`, depois `--group perfil`

Expected: limpo, e nenhuma tela que passava reprova.
```bash
/usr/bin/git add packages/site/components/hub/dono packages/site/components/hub/perfil
/usr/bin/git commit -m "feat(hub): no silent click left on the Dono and shared screens"
```

---

### Task 8: A trava e o teste de uso

**Files:**
- Modify: `packages/site/components/hub/Navbar.tsx` (o tipo da ação)
- Create: `packages/site/lib/hub/pendenciasEmUso.test.ts`

**Interfaces:**
- Consumes: `PENDENCIAS` (Task 1) e tudo das Tasks 4 a 7 já ligado.

- [ ] **Step 1: O teste de uso que falha (Review Focus 5)**

```ts
import { describe, expect, it } from 'bun:test'
import { PENDENCIAS } from './pendencias'

/** Varre os fontes do Hub atrás de cada forma de usar uma pendência. */
async function idsUsados(): Promise<Set<string>> {
	const padroes = [
		/pendente\('([a-z0-9-]+)'\)/g,
		/rotaDaPendencia\('([a-z0-9-]+)'\)/g,
		/AvisoEmConstrucao id="([a-z0-9-]+)"/g,
		/pendencia="([a-z0-9-]+)"/g,
	]
	const usados = new Set<string>(['busca-nas-listas']) // padrão da Busca (acaoDaBusca.ts)
	for (const raiz of ['components/hub', 'app/dwhub']) {
		for await (const arquivo of new Bun.Glob(`${raiz}/**/*.tsx`).scan('.')) {
			if (arquivo.includes('.stories.') || arquivo.includes('.test.')) continue
			const texto = await Bun.file(arquivo).text()
			for (const re of padroes) for (const m of texto.matchAll(re)) usados.add(m[1] as string)
		}
	}
	return usados
}

describe('hub · a lista de pendências não mente', () => {
	it('todo item da lista é usado por algum controle', async () => {
		const usados = await idsUsados()
		expect(Object.keys(PENDENCIAS).filter(id => !usados.has(id))).toEqual([])
	})
	it('todo id usado existe na lista', async () => {
		const usados = await idsUsados()
		expect([...usados].filter(id => !(id in PENDENCIAS))).toEqual([])
	})
})
```
Run: `cd packages/site && bun test lib/hub/pendenciasEmUso.test.ts`.
Expected: PASS se as Tasks 4 a 7 cobriram tudo. Se falhar, a mensagem lista os ids esquecidos: ligue-os no controle do spec, não os tire da lista.

- [ ] **Step 2: A trava do tipo**

Em `Navbar.tsx`:
```ts
/** Com botão, ele age ou está desligado de propósito: nunca mudo (spec 2026-09-25, decisão 3). */
export type AcaoDaNavbar = { rotulo: string; icone: LucideIcon } & (
	| { aoClicar: () => void; desabilitado?: never; dica?: never }
	| { desabilitado: true; dica?: string; aoClicar?: never }
)
// …
acao?: AcaoDaNavbar
```
O `EstadoDaTela` (Task 4) aceita a ação sem handler: tipe o `navbar` dele como `Omit<NavbarProps, 'acao'> & { acao?: { rotulo: string; icone: LucideIcon } }`.

- [ ] **Step 3: Provar a trava**

Run: `cd packages/site && bun x tsc --noEmit -p .`. Expected: limpo. Depois, prove que ela pega: num arquivo de rascunho em `$CLAUDE_JOB_DIR/tmp`, ou numa story temporária, monte `acao: { rotulo: 'x', icone: Plus }` e rode o `tsc`. Expected: erro "Property 'aoClicar' is missing". Apague o rascunho.

- [ ] **Step 4: Verificação completa**

Run:
- `cd packages/site && bun test lib && bun x tsc --noEmit -p .`
- da raiz, `bun x biome check --diagnostic-level=error packages/site`
- `bun fidelity` (tudo)
- `bunx playwright test e2e/em-construcao.spec.ts` (de `packages/site`, com o app de pé, como os outros e2e)

Expected: unitários e `tsc` limpos; lint limpo; fidelity sem reprovação nova (o login `K7gs1h` segue reprovando como na `main`); e2e passando.

- [ ] **Step 5: Commit**

```bash
/usr/bin/git add packages/site/components/hub/Navbar.tsx packages/site/components/hub/EstadoDaTela.tsx packages/site/lib/hub/pendenciasEmUso.test.ts
/usr/bin/git commit -m "feat(hub): a navbar button without an action no longer compiles"
```
