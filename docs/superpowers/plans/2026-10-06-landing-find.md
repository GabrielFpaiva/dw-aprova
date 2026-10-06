# Landing no ritmo do FIND — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a home de uma tela só por uma página longa no ritmo do findrealestate.com, com a identidade da DW, e levar a mesma linguagem às rotas internas.

**Architecture:** O desenho vem primeiro no `design/dw-hub.pen` (página "Landing"), e cada seção vira um componente em `packages/site/components/landing/` com story na régua de fidelidade (grupo `landing`). O conteúdo de exemplo fica em `lib/home.ts`. Movimento só por CSS (scroll-driven animations), desligado com `prefers-reduced-motion`. A `Barra` e a troca de rota continuam as mesmas, só restilizadas.

**Tech Stack:** Next 16 (App Router), React 19, Tailwind 4 (`@theme` em `app/globals.css`), Storybook 10 + `bun fidelity`, Playwright, `bun test`.

**Spec:** `docs/superpowers/specs/2026-10-06-landing-find-design.md`

## Global Constraints

- Cores, logo e fonte da DW continuam: Nunito Sans (`--fonte`), `navy` #12284c, `ink-mute` #8b909e, verdes já existentes.
- Texto de botão branco, fundo `linear-gradient(120deg, #1e9e5a 0%, #157a45 100%)`, negrito, 18px.
- Lima (#97d700) nunca atrás de texto.
- Dois tons: primeira parte `navy`, continuação `ink-mute`.
- Nenhum valor arbitrário do Tailwind (`p-[18px]`): divergência se resolve com token.
- Conteúdo inventado leva comentário `PROVISÓRIO` no bloco.
- Indexação continua desligada: não setar `NEXT_PUBLIC_INDEXAR`.
- Parcela mensal estimada, nunca preço total (regra do card).
- O menu leva às rotas; a home chega a elas pelos "ver mais".
- Commits em inglês, sem `Co-Authored-By`, sem `Claude-Session:`. O último commit de cada push tem autor e committer `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`.
- Testes do site: `bun test app lib components` de dentro de `packages/site`. Nunca `bun run test` da raiz (o `.env` da raiz aponta pro remoto).
- `biome check --write` só nos caminhos tocados.
- Pen: só grava em Save manual; Insert precisa dos filhos inline no `children`.

## Review Focus

1. **Vitrine vazia ou sem parcela** (`buscarImoveis()` devolve itens com `parcela: null`, ou a API cai): a grade mostra o card sem valor, nunca R$ 0, e a seção não some. Teste na Task 5.
2. **Celular de 360px**: o título de 56px em dois tons não pode causar rolagem lateral. Teste e2e na Task 9.
3. **Movimento reduzido**: o hero não prende a rolagem (altura de uma tela), a marca DW não aparece e as seções já estão visíveis. Teste e2e na Task 9.
4. **Nome de empreendimento longo** quebra em duas linhas sem empurrar a parcela para fora do card. Story com nome longo na Task 5.
5. **Teclado**: todo "ver mais" e todo card alcançáveis por Tab, com foco visível no fundo branco (o outline lima some no branco). Teste e2e na Task 9 e token de foco na Task 2.

---

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `design/dw-hub.pen` | página "Landing": home 1440/390, internas 1440/390 |
| `packages/site/app/globals.css` | tokens novos, botão, foco, import do `landing.css` |
| `packages/site/styles/landing.css` | CSS das seções da home (parcial, como `duvidas.css`) |
| `packages/site/app/layout.tsx`, `.storybook/preview.tsx` | peso 800 da fonte |
| `packages/site/lib/home.ts` (+ `.test.ts`) | textos das seções, depoimentos, perguntas da home |
| `packages/site/components/landing/DoisTons.tsx` | frase em dois tons, usada por todas as seções |
| `packages/site/components/landing/CardImovel.tsx` | card tirado do carrossel |
| `packages/site/components/landing/*.tsx` | uma seção por arquivo |
| `packages/site/components/landing/Home.stories.tsx` | stories da régua |
| `packages/site/components/hero/Barra.tsx` | só o comentário muda; CSS em `globals.css` |
| `packages/site/app/(marketing)/page.tsx` | compõe as seções |
| `packages/site/e2e/landing.spec.ts` | testes do carrossel saem, testes da home nova entram |
| `fidelity.config.json` | grupo `landing` |

Saem no fim: `components/hero/Capa.tsx`, `components/hero/CarrosselImoveis.tsx`, `lib/carrossel.ts` (+ teste), constantes `FRASES`, `INTERVALO_CAPA`, `VELOCIDADE_CARROSSEL` (se nada mais usar).

---

### Task 1: Desenho da home no Pen (1440 e 390)

**Files:**
- Modify: `design/dw-hub.pen` (página nova "Landing")
- Create: `design/telas/<id>.png` para cada frame exportado

**Interfaces:**
- Produces: ids dos nós de cada seção, anotados numa tabela no fim deste plano (seção "Ids do Pen"). As Tasks 5–9 usam esses ids no `parameters.fidelity`.

- [ ] **Step 1: Abrir o `.pen` no Pen e ler o estilo atual**

Run: `bun fidelity:pen node <id de um frame do Hub> --depth 2` para conferir como cores e fontes estão declaradas. Ler a skill `fidelity` e as notas `pencil-insert-incremental-quebra` e `pencil-so-grava-em-save-manual` antes de inserir.

- [ ] **Step 2: Criar a página "Landing" com o frame `L01 · Home 1440`**

Um frame 1440 de largura, fundo #ffffff, com um frame filho por seção, nesta ordem e com estes nomes (o nome vira o rótulo na régua):

`L01.1 Barra` · `L01.2 Hero` · `L01.3 Por que a DW` · `L01.4 Empreendimentos` · `L01.5 Passos` · `L01.6 Quem atende` · `L01.7 Depoimentos` · `L01.8 Dúvidas` · `L01.9 Fecho`

Medidas que o código vai seguir (escrever no Pen exatamente estas):
- margem lateral 160px; vão entre seções 160px
- Barra: 84px de altura, fundo branco, linha inferior 1px #e0dbd1; logo 56px; links 16px/600 `ink`; pílula 48px de altura
- Hero: título 112px/800, entrelinha 1.0, tracking −3%; "Sua casa" em #12284c e "começa aqui" em #8b909e; subtítulo 20px `ink-soft`; botão 56px, texto 18px/700 branco no gradiente; foto 1120×560, cantos 24px, centralizada embaixo
- Por que a DW: rótulo 14px/700 à esquerda (coluna de 480px); parágrafo 32px/700, entrelinha 1.2, em dois tons, na coluna da direita; mídia 1120×560 cantos 24px
- Empreendimentos: título 56px/800 à esquerda, "Falar com um corretor →" 16px à direita; grade de 3 colunas com vão 24px; card branco, borda 1px #e0dbd1, cantos 12px, foto 4:3 em cima
- Passos: coluna esquerda com título 56px/800 em dois tons + botão; direita com 3 linhas separadas por 1px #e0dbd1, número 14px #8b909e, frase 28px/700 em dois tons; "Ver como funciona →"
- Quem atende: rótulo à esquerda; título 56px dois tons; foto conjunta 1120×640; frase 20px; "Conheça →"
- Depoimentos: título 56px; faixa de cards 420px de largura, rolando para o lado
- Dúvidas: fundo #f4f1ec (`bg-warm`), título 56px, 4 perguntas em 2 colunas (pergunta 20px/700, resposta 17px); "Ver todas as dúvidas →"
- Fecho: fundo #0b1b33, título 48px/800 branco, botão do CTA; rodapé com credenciais 14px #c9d5e6

- [ ] **Step 3: Criar `L02 · Home 390`**

Mesma ordem; margem lateral 16px; vão entre seções 96px; título do hero 56px; títulos de seção 36px; parágrafo dois tons 24px; grade de 1 coluna; Passos e Quem atende empilhados.

- [ ] **Step 4: Salvar no Pen (Cmd+S) e conferir que gravou**

Run: `bun fidelity:pen node <id do L01> --depth 1`
Expected: os 9 filhos listados com os nomes do Step 2.

- [ ] **Step 5: Exportar e mostrar ao Gabriel**

Run: `bun fidelity:pen export <id do L01>` e `bun fidelity:pen export <id do L02>`
Mostrar os dois PNGs. **GATE: parar até o Gabriel aprovar.** Ajustes pedidos voltam ao Step 2/3.

- [ ] **Step 6: Anotar os ids e commitar**

Preencher a tabela "Ids do Pen" no fim deste plano com o id de cada frame de seção (1440 e 390).

```bash
git add design/dw-hub.pen design/telas docs/superpowers/plans/2026-10-06-landing-find.md
git commit -m "design: FIND-style home in the pen (desktop and mobile)"
```

---

### Task 1b: Hero no céu, no Pen

**Files:**
- Create: `packages/site/public/hero/ceu.jpg` (céu com nuvens, azul e pêssego, gerado por IA, 2560×1600 ou maior, sem prédio nem pessoa)
- Create: `packages/site/public/hero/nuvens-frente.png` (faixa de nuvens com fundo transparente, para passar na frente do prédio)
- Create: `packages/site/public/hero/predio.png` (foto REAL de empreendimento de `public/empreendimentos/`, recortada sem fundo; nenhuma marca legível)
- Modify: `design/dw-hub.pen` (frames `L01.2 Hero` e `L02.2 Hero` refeitos; frame novo `L01.2b Hero · fim` com a marca DW)
- Modify: `design/dw-hub.pen` (`L01.3`/`L02.3`: foto `capa-pergolado-e-fachada.jpg`; card do Parque Valentina sem "Porto Resort" legível)

- [ ] **Step 1:** gerar `ceu.jpg` e `nuvens-frente.png` (skill `nano-banana-2:generate-image`; remover fundo das nuvens com a ferramenta de remoção de fundo disponível).
- [ ] **Step 2:** recortar o prédio de uma foto real (preferir `capa-pergolado-e-fachada.jpg` ou `capa-playground-e-fachada.jpg`); conferir que nenhuma marca ficou legível.
- [ ] **Step 3:** refazer `L01.2`/`L02.2`: céu de fundo, título em dois tons, subtítulo, pílula, prédio 38% abaixo da base saindo das nuvens, nuvens na frente. Desenhar `L01.2b` com "DW" vazado mostrando o prédio e "Imóveis JP" embaixo.
- [ ] **Step 4:** trocar as fotos com "Porto Resort" (Por que a DW, card Parque Valentina). Salvar, exportar, **GATE: Gabriel aprova**.

---

### Task 2: Tokens, fonte 800, botão e foco

**Files:**
- Modify: `packages/site/app/globals.css` (`@theme` e `.btn-cta`, `:focus-visible`)
- Create: `packages/site/styles/landing.css`
- Modify: `packages/site/app/layout.tsx:14-19`, `packages/site/.storybook/preview.tsx:9-14`

**Interfaces:**
- Produces: tokens `--text-display`, `--text-display-celular`, `--text-titulo-secao`, `--text-titulo-secao-celular`, `--text-dois-tons`, `--text-dois-tons-celular`, `--espaco-secao`, `--espaco-secao-celular`, `--margem-larga`, `--grad-botao`, `--color-foco`; classe `.btn-cta` com o gradiente novo.

- [ ] **Step 1: Peso 800 na fonte**

Em `app/layout.tsx` e em `.storybook/preview.tsx`, trocar `weight: ['400', '600', '700']` por:

```ts
	weight: ['400', '600', '700', '800'],
```

- [ ] **Step 2: Tokens no `@theme` de `globals.css`**

Logo depois de `--color-lime: #97d700;`, acrescentar:

```css
	--color-foco: #157a45;

	/* escala da landing (pen, página Landing) */
	--text-display: 112px;
	--text-display-celular: 56px;
	--text-titulo-secao: 56px;
	--text-titulo-secao-celular: 36px;
	--text-dois-tons: 32px;
	--text-dois-tons-celular: 24px;
	--text-passo: 28px;
	--spacing-secao: 160px;
	--spacing-secao-celular: 96px;
	--spacing-margem-larga: 160px;
```

E no `:root`, abaixo de `--grad`:

```css
	/* botão com texto branco: o lima do --grad dava 1,7:1. Verde→verde-escuro fica entre 3,4 e 5,4:1,
	   e com 18px em negrito é texto grande. */
	--grad-botao: linear-gradient(120deg, #1e9e5a 0%, #157a45 100%);
```

- [ ] **Step 3: Botão e foco**

Em `.btn-cta`, trocar o fundo e a sombra, e subir o texto para 18px:

```css
	.btn-cta {
		background: var(--grad-botao);
		color: #fff;
		font-size: 18px;
		box-shadow: 0 8px 22px -8px rgb(21 122 69 / 0.55);
	}
```

Em `:focus-visible` (bloco `@layer base`), trocar `var(--color-lime)` por `var(--color-foco)`: o lima some no fundo branco.

Conferir antes se algum `.btn-cta` está sobre fundo escuro e precisa do outline claro: `grep -n "btn-cta" -r packages/site/app packages/site/components packages/site/styles`. Nos que ficam sobre navy (`.story-final .btn`), acrescentar em `landing.css`:

```css
.story-final :focus-visible,
.lp-fecho :focus-visible {
	outline-color: var(--color-lime);
}
```

- [ ] **Step 4: Criar `styles/landing.css` e importar**

```css
/* Home no ritmo do FIND (spec 2026-10-06). Medidas do pen, página Landing. */

.lp {
	background: var(--color-surface);
}
.lp-secao {
	width: min(100% - 2 * var(--spacing-margem-larga), 1120px);
	margin-inline: auto;
	padding-block: calc(var(--spacing-secao) / 2);
}
@media (max-width: 819px) {
	.lp-secao {
		width: calc(100% - 32px);
		padding-block: calc(var(--spacing-secao-celular) / 2);
	}
}
.lp-titulo {
	font-size: var(--text-titulo-secao-celular);
	font-weight: 800;
	line-height: 1.05;
	letter-spacing: -0.03em;
}
@media (min-width: 820px) {
	.lp-titulo {
		font-size: var(--text-titulo-secao);
	}
}
.lp-forte {
	color: var(--color-navy);
}
.lp-suave {
	color: var(--color-ink-mute);
}
.lp-mais {
	font-weight: 700;
	color: var(--color-navy);
	text-decoration: underline;
	text-underline-offset: 0.25em;
	text-decoration-color: var(--color-lime);
}

/* aparece ao entrar na tela; sem suporte ou com movimento reduzido, já está lá */
@supports (animation-timeline: view()) {
	@media (prefers-reduced-motion: no-preference) {
		.lp-revela {
			animation: lp-surge linear both;
			animation-timeline: view();
			animation-range: entry 0% entry 40%;
		}
	}
}
@keyframes lp-surge {
	from {
		opacity: 0;
		translate: 0 2rem;
	}
}
```

Em `globals.css`, junto dos outros imports de parcial:

```css
@import "../styles/landing.css";
```

- [ ] **Step 5: Verificar**

Run: `cd packages/site && bun x tsc --noEmit && cd ../.. && bun run lint`
Expected: sem erro.

Run: `cd packages/site && bun x next build`
Expected: build ok.

- [ ] **Step 6: Commit**

```bash
git add packages/site/app/globals.css packages/site/styles/landing.css packages/site/app/layout.tsx packages/site/.storybook/preview.tsx
git commit -m "feat(site): landing tokens, white-text button gradient and green focus ring"
```

---

### Task 3: Conteúdo da home (`lib/home.ts`)

**Files:**
- Create: `packages/site/lib/home.ts`
- Test: `packages/site/lib/home.test.ts`

**Interfaces:**
- Consumes: `COMO_FUNCIONA` (`lib/conteudo.ts`), `DUVIDAS` (`lib/duvidas.ts`), `FOTO_CONJUNTA` (`lib/corretores.ts`).
- Produces:
  - `type DoisTons = { forte: string; suave: string }`
  - `HOME.hero: { titulo: DoisTons; subtitulo: string; acao: string; foto: string }`
  - `HOME.porQue: { rotulo: string; texto: DoisTons; midia: { video: typeof VIDEO; foto: string } }`
  - `HOME.empreendimentos: { titulo: DoisTons; acao: string }`
  - `HOME.passos: { titulo: DoisTons; acao: string; mais: string; itens: { forte: string; suave: string }[] }`
  - `HOME.quemAtende: { rotulo: string; titulo: DoisTons; frase: string; mais: string }`
  - `HOME.depoimentos: { titulo: DoisTons; itens: Depoimento[] }`, `type Depoimento = { id: string; texto: string; nome: string; bairro: string }`
  - `HOME.duvidas: { titulo: DoisTons; mais: string; itens: typeof DUVIDAS }` (4 itens)
  - `HOME.fecho: { titulo: string; acao: string }`

- [ ] **Step 1: Teste**

```ts
import { describe, expect, it } from 'bun:test'
import { COMO_FUNCIONA } from './conteudo'
import { DUVIDAS } from './duvidas'
import { HOME } from './home'

const tons = [
	HOME.hero.titulo,
	HOME.porQue.texto,
	HOME.empreendimentos.titulo,
	HOME.passos.titulo,
	HOME.quemAtende.titulo,
	HOME.depoimentos.titulo,
	HOME.duvidas.titulo,
]

describe('HOME', () => {
	it('toda frase em dois tons tem as duas partes', () => {
		for (const t of tons) {
			expect(t.forte.trim().length).toBeGreaterThan(0)
			expect(t.suave.trim().length).toBeGreaterThan(0)
		}
	})

	it('os passos são os mesmos três de /como-funciona, na mesma ordem', () => {
		expect(HOME.passos.itens.map(p => p.forte)).toEqual(COMO_FUNCIONA.passos.map(p => p.titulo))
	})

	it('a home mostra quatro dúvidas, todas tiradas de /duvidas', () => {
		expect(HOME.duvidas.itens).toHaveLength(4)
		for (const d of HOME.duvidas.itens) expect(DUVIDAS).toContain(d)
	})

	it('os depoimentos têm id único e texto', () => {
		const ids = HOME.depoimentos.itens.map(d => d.id)
		expect(new Set(ids).size).toBe(ids.length)
		for (const d of HOME.depoimentos.itens) expect(d.texto.length).toBeGreaterThan(20)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/site && bun test lib/home.test.ts`
Expected: FAIL, `Cannot find module './home'`.

- [ ] **Step 3: Implementar**

```ts
import { COMO_FUNCIONA, IMAGENS_CAPA, VIDEO } from './conteudo'
import { DUVIDAS } from './duvidas'

/**
 * Textos da home no ritmo do FIND (spec 2026-10-06).
 *
 * PROVISÓRIO: depoimentos e frases foram escritos para a página nova e ainda não são da DW.
 * Foram ao ar assim por decisão do Gabriel (06/10), com a indexação desligada.
 */

export type DoisTons = { forte: string; suave: string }
export type Depoimento = { id: string; texto: string; nome: string; bairro: string }

/** As quatro perguntas que mais pesam na decisão: entrada, FGTS, nome sujo e custo. */
const DUVIDAS_DA_HOME = ['entrada', 'fgts', 'negativado', 'custo'] as const

export const HOME = {
	hero: {
		titulo: { forte: 'Sua casa', suave: 'começa aqui' },
		subtitulo:
			'Apartamentos do Minha Casa Minha Vida em João Pessoa, com um corretor do seu lado do primeiro contato até a chave.',
		acao: 'Falar com um corretor',
		foto: IMAGENS_CAPA[0],
	},
	porQue: {
		rotulo: 'Por que a DW',
		texto: {
			forte: 'Você escolhe a casa.',
			suave: 'A gente acompanha o caminho até a chave, com a papelada da Caixa montada aqui mesmo.',
		},
		midia: { video: VIDEO, foto: IMAGENS_CAPA[1] },
	},
	empreendimentos: {
		titulo: { forte: 'Empreendimentos', suave: 'em João Pessoa' },
		acao: 'Falar com um corretor',
	},
	passos: {
		titulo: { forte: 'Do CPF', suave: 'à chave.' },
		acao: 'Começar agora',
		mais: 'Ver como funciona',
		// PROVISÓRIO: a parte suave resume o `detalhe` de /como-funciona
		itens: [
			{ forte: COMO_FUNCIONA.passos[0].titulo, suave: 'A Caixa analisa e diz quanto você pode financiar.' },
			{ forte: COMO_FUNCIONA.passos[1].titulo, suave: 'O corretor mostra o que cabe nesse limite.' },
			{ forte: COMO_FUNCIONA.passos[2].titulo, suave: 'A DW acompanha o contrato até a entrega.' },
		],
	},
	quemAtende: {
		rotulo: 'Quem atende você',
		titulo: { forte: 'Gente de verdade,', suave: 'do outro lado da conversa.' },
		frase: 'Diego e William atendem pelo WhatsApp, no plantão dos empreendimentos ou onde for melhor para você.',
		mais: 'Conheça os corretores',
	},
	depoimentos: {
		titulo: { forte: 'Quem já', suave: 'pegou a chave' },
		// PROVISÓRIO: depoimentos de exemplo. Trocar pelos reais antes de ligar a indexação.
		itens: [
			{
				id: 'ana',
				texto: 'Eu achava que com meu salário não dava. O corretor fez a simulação comigo e em três meses eu assinei.',
				nome: 'Ana',
				bairro: 'Mangabeira',
			},
			{
				id: 'carlos',
				texto: 'Usei o FGTS na entrada e ninguém me fez correr atrás de papel sozinho. Mandavam tudo pelo WhatsApp.',
				nome: 'Carlos',
				bairro: 'Valentina',
			},
			{
				id: 'joana',
				texto: 'Saí do aluguel com duas crianças. O que mais ajudou foi saber em que etapa estava, toda semana.',
				nome: 'Joana',
				bairro: 'Cristo Redentor',
			},
		] satisfies Depoimento[],
	},
	duvidas: {
		titulo: { forte: 'Dúvidas', suave: 'que todo mundo tem' },
		mais: 'Ver todas as dúvidas',
		itens: DUVIDAS.filter(d => (DUVIDAS_DA_HOME as readonly string[]).includes(d.id)),
	},
	fecho: {
		titulo: 'Um corretor responde por mensagem, sem compromisso.',
		acao: 'Falar conosco',
	},
} as const
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd packages/site && bun test lib/home.test.ts`
Expected: 4 pass.

- [ ] **Step 5: Commit**

```bash
git add packages/site/lib/home.ts packages/site/lib/home.test.ts
git commit -m "feat(site): home copy for the FIND-style landing"
```

---

### Task 4: Barra branca

**Files:**
- Modify: `packages/site/app/globals.css` (bloco `/* barra */`, linhas ~190–270)
- Modify: `packages/site/components/hero/Barra.tsx` (só o comentário "Vive sempre sobre imagem escura")

**Interfaces:**
- Consumes: nada novo. Produces: `.barra` com fundo branco e texto `ink`, fixa no topo da home.

- [ ] **Step 1: CSS**

Trocar no bloco da barra:

```css
	.barra {
		background: var(--color-surface);
		border-bottom: 1px solid var(--color-divider);
	}
	.barra nav a {
		position: relative;
		padding-block: 0.4rem;
		color: var(--color-ink-soft);
		transition: color 0.15s;
	}
	.barra nav a:hover {
		color: var(--color-ink);
	}
	.barra nav a[aria-current="page"] {
		color: var(--color-navy);
		font-weight: 700;
	}
```

O risco do item atual continua `--color-lime` (não tem texto em cima). Nas rotas internas a barra fica em `.story-nav` (absoluta sobre a capa); com fundo branco ela passa a ser uma faixa branca no topo, o que a spec aceita.

- [ ] **Step 2: Comentário do componente**

Em `Barra.tsx`, trocar o parágrafo "Vive sempre sobre imagem escura — ... e por isso tem um desenho só." por:

```ts
 * Fundo branco em todas as rotas (spec da landing de 06/10): a home deixou de abrir sobre
 * imagem escura. É o mesmo componente em todas elas para que a página atual continue marcada
```

- [ ] **Step 3: Verificar a troca de rota**

Run: `cd packages/site && bun x playwright test e2e/landing.spec.ts -g "rota"`
Expected: os testes de troca de rota passam (a barra não mudou de estrutura).

- [ ] **Step 4: Commit**

```bash
git add packages/site/app/globals.css packages/site/components/hero/Barra.tsx
git commit -m "feat(site): white navbar for the new landing"
```

---

### Task 5: Card do imóvel e seção Empreendimentos

**Files:**
- Create: `packages/site/components/landing/DoisTons.tsx`
- Create: `packages/site/components/landing/CardImovel.tsx` (markup tirado de `CarrosselImoveis.tsx`, função `CardImovel`)
- Create: `packages/site/components/landing/Empreendimentos.tsx`
- Create: `packages/site/components/landing/Home.stories.tsx`
- Modify: `packages/site/styles/landing.css`

**Interfaces:**
- Consumes: `HOME.empreendimentos` (Task 3), `Imovel`, `conversaSobreImovel`, `conversaNoWhatsapp`, `WHATSAPP`, `formatarReais` (`lib/conteudo.ts`), `IconeCheque`, `IconeZap` (`components/hero/icones.tsx`).
- Produces:
  - `DoisTons({ texto, como = 'h2', className }: { texto: DoisTons; como?: 'h1' | 'h2' | 'p'; className?: string })`
  - `CardImovel({ imovel }: { imovel: Imovel })` — `<li>` com um `<a>` cujo nome acessível contém `imovel.nome`
  - `Empreendimentos({ imoveis }: { imoveis: Imovel[] })` — `<section aria-labelledby="empreendimentos-titulo">`

- [ ] **Step 1: `DoisTons`**

```tsx
import type { DoisTons as Texto } from '@/lib/home'

/** A assinatura do FIND: a frase começa forte e termina apagada, numa linha só de leitura. */
export function DoisTons({
	texto,
	como: Tag = 'h2',
	className = 'lp-titulo',
	id,
}: {
	texto: Texto
	como?: 'h1' | 'h2' | 'p'
	className?: string
	id?: string
}) {
	return (
		<Tag className={className} id={id}>
			<span className="lp-forte">{texto.forte}</span> <span className="lp-suave">{texto.suave}</span>
		</Tag>
	)
}
```

- [ ] **Step 2: Mover o card**

Copiar a função `CardImovel` inteira de `components/hero/CarrosselImoveis.tsx` (do `function CardImovel` ao fim do arquivo, com os comentários) para `components/landing/CardImovel.tsx`, exportada:

```tsx
import { conversaSobreImovel, formatarReais, type Imovel } from '@/lib/conteudo'
import { IconeCheque, IconeZap } from '@/components/hero/icones'

export function CardImovel({ imovel }: { imovel: Imovel }) {
	// corpo idêntico ao do carrossel
}
```

Trocar a classe raiz do `<li>` para `lp-card` e manter as internas (`imovel-texto`, `imovel-nome`, `parcela`…), que já têm CSS. Não apagar o carrossel ainda (Task 9).

- [ ] **Step 3: Seção**

```tsx
import { conversaNoWhatsapp, type Imovel, WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { CardImovel } from './CardImovel'
import { DoisTons } from './DoisTons'

/**
 * A vitrine do FIND, numa grade só: com três empreendimentos, separar por bairro deixaria uma
 * fileira com um card. O carrossel automático saiu junto com a home de uma tela.
 */
export function Empreendimentos({ imoveis }: { imoveis: Imovel[] }) {
	const { titulo, acao } = HOME.empreendimentos
	return (
		<section className="lp-secao lp-revela" aria-labelledby="empreendimentos-titulo">
			<div className="lp-cabeca">
				<DoisTons texto={titulo} id="empreendimentos-titulo" />
				<a className="lp-mais" href={conversaNoWhatsapp(WHATSAPP, 'Olá! Quero conhecer os empreendimentos.')}>
					{acao} →
				</a>
			</div>
			<ul className="lp-grade">
				{imoveis.map(imovel => (
					<CardImovel key={imovel.id} imovel={imovel} />
				))}
			</ul>
		</section>
	)
}
```

- [ ] **Step 4: CSS**

Acrescentar em `landing.css`:

```css
.lp-cabeca {
	display: flex;
	flex-wrap: wrap;
	align-items: end;
	justify-content: space-between;
	gap: 1rem;
	margin-bottom: 2rem;
}
.lp-grade {
	display: grid;
	gap: 24px;
	grid-template-columns: 1fr;
}
@media (min-width: 820px) {
	.lp-grade {
		grid-template-columns: repeat(3, 1fr);
	}
}
.lp-card > a {
	display: flex;
	flex-direction: column;
	height: 100%;
	background: var(--color-surface);
	border: 1px solid var(--color-divider);
	border-radius: 12px;
	overflow: hidden;
}
.lp-card img {
	aspect-ratio: 4 / 3;
	width: 100%;
	object-fit: cover;
}
.lp-card .imovel-texto {
	display: flex;
	flex-direction: column;
	flex: 1;
	padding: 1.25rem;
}
.lp-card .imovel-pe {
	margin-top: auto;
}
```

Se a marcação do card usa outra estrutura de foto (div com `background-image`), ajustar o seletor `img` para ela, sem valor arbitrário.

- [ ] **Step 5: Stories**

```tsx
import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { IMOVEIS } from '@/lib/conteudo'
import { Empreendimentos } from './Empreendimentos'

const meta: Meta = { title: 'Landing/Home', parameters: { layout: 'fullscreen' } }
export default meta

export const SecaoEmpreendimentos: StoryObj = {
	render: () => <Empreendimentos imoveis={IMOVEIS} />,
	parameters: { fidelity: { pen: '<id L01.4>', kind: 'screens' } },
}

export const SecaoEmpreendimentosCelular: StoryObj = {
	render: () => <Empreendimentos imoveis={IMOVEIS} />,
	parameters: { fidelity: { pen: '<id L02.4>', kind: 'screens' } },
}

// Review Focus 1 e 4: sem parcela e com nome longo. Fora da régua (sem `fidelity`).
export const SemParcelaENomeLongo: StoryObj = {
	render: () => (
		<Empreendimentos
			imoveis={[
				{ ...IMOVEIS[0], parcela: null, situacao: null },
				{ ...IMOVEIS[1], nome: 'Residencial Parque das Árvores do Valentina de Figueiredo' },
				IMOVEIS[2],
			]}
		/>
	),
}
```

Trocar `<id L01.4>` e `<id L02.4>` pelos ids da tabela "Ids do Pen".

- [ ] **Step 6: Teste do card sem parcela**

Criar `packages/site/components/landing/CardImovel.test.tsx`:

```tsx
import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { IMOVEIS } from '@/lib/conteudo'
import { CardImovel } from './CardImovel'

describe('CardImovel', () => {
	it('sem parcela não mostra valor nenhum', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={{ ...IMOVEIS[0], parcela: null }} />)
		expect(html).not.toContain('R$')
		expect(html).toContain(IMOVEIS[0].nome)
	})

	it('com parcela mostra o valor mensal, nunca o total', () => {
		const html = renderToStaticMarkup(<CardImovel imovel={IMOVEIS[0]} />)
		expect(html).toContain('/mês')
	})
})
```

Run: `cd packages/site && bun test components/landing/CardImovel.test.tsx`
Expected: 2 pass. (Se `bun test` não resolver `@/`, conferir como `components/hub/*.test.tsx` importam e repetir o padrão.)

- [ ] **Step 7: Régua**

Run: `bun fidelity --pen <id L01.4>` e `bun fidelity --pen <id L02.4>`
Expected: código 0. Divergência: corrigir com token ou apontar achado contra o pen.

- [ ] **Step 8: Commit**

```bash
git add packages/site/components/landing packages/site/styles/landing.css
git commit -m "feat(site): property grid section for the new home"
```

---

### Task 6: Hero (céu, prédio e logo) e Por que a DW

**Files:**
- Create: `packages/site/public/hero/ceu.jpg`, `packages/site/public/hero/nuvens-frente.png`, `packages/site/public/hero/predio.png` (vêm da Task 1b, já no Pen)
- Create: `packages/site/components/landing/Hero.tsx`, `packages/site/components/landing/PorQue.tsx`
- Modify: `packages/site/lib/home.ts` (`hero.ceu`, `hero.nuvens`, `hero.predio`, `hero.marca`; `porQue.foto` no lugar de `porQue.midia`), `packages/site/lib/home.test.ts`
- Modify: `packages/site/styles/landing.css`, `Home.stories.tsx`

**Interfaces:**
- Consumes: `HOME.hero`, `HOME.porQue`, `DoisTons`, `WHATSAPP`, `IconeZap`, `useMovimento` (`lib/useMovimento.ts`), `motion/react` (já é dependência).
- Produces: `Hero()` (`'use client'`, `<section aria-labelledby="hero-titulo">`, `<h1 id="hero-titulo">`), `PorQue()`.

O hero copia o comportamento do FIND (spec, seção 2): o palco fica preso por 3 alturas de tela; nesse trajeto o texto some, o prédio sobe e cresce saindo das nuvens, e no fim aparece "DW" vazado com o prédio por dentro e "Imóveis JP" embaixo. Com movimento reduzido nada fica preso e só o estado inicial aparece.

- [ ] **Step 1: Conteúdo**

Em `lib/home.ts`, trocar `hero` e `porQue` por:

```ts
	hero: {
		titulo: { forte: 'Sua casa', suave: 'começa aqui' },
		subtitulo:
			'Apartamentos do Minha Casa Minha Vida em João Pessoa, com um corretor do seu lado do primeiro contato até a chave.',
		acao: 'Falar com um corretor',
		// céu e nuvens gerados por IA (não mostram nada que exista); o prédio é foto real recortada
		ceu: '/hero/ceu.jpg',
		nuvens: '/hero/nuvens-frente.png',
		predio: '/hero/predio.png',
		marca: { letras: 'DW', linha: 'Imóveis JP' },
	},
	porQue: {
		rotulo: 'Por que a DW',
		texto: {
			forte: 'Você escolhe a casa.',
			suave: 'A gente acompanha o caminho até a chave, com a papelada da Caixa montada aqui mesmo.',
		},
		// o poster do vídeo da antiga dobra mostra "Porto Resort" legível; o site não nomeia construtora
		foto: '/empreendimentos/capa-pergolado-e-fachada.jpg',
	},
```

Tirar de `lib/home.ts` os imports que ficarem sem uso (`VIDEO`, `IMAGENS_CAPA`). Acrescentar em `home.test.ts`:

```ts
import { existsSync } from 'node:fs'
import { join } from 'node:path'

it('as imagens do hero e do por que existem em public/', () => {
	for (const caminho of [HOME.hero.ceu, HOME.hero.nuvens, HOME.hero.predio, HOME.porQue.foto]) {
		expect(existsSync(join(import.meta.dir, '..', 'public', caminho))).toBe(true)
	}
})
```

Run: `cd packages/site && bun test lib/home.test.ts` → Expected: pass (as imagens já estão em `public/hero/` desde a Task 1b).

- [ ] **Step 2: Hero**

```tsx
'use client'

import { motion, useScroll, useTransform } from 'motion/react'
import { useRef } from 'react'
import { IconeZap } from '@/components/hero/icones'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { useMovimento } from '@/lib/useMovimento'
import { DoisTons } from './DoisTons'

/**
 * Abertura no céu, como a do FIND: o palco fica preso enquanto a página rola, o prédio sobe e
 * cresce saindo das nuvens, o texto some, e no fim o prédio aparece por dentro das letras "DW".
 *
 * O `h1` continua no DOM o tempo todo; a marca do fim é enfeite (`aria-hidden`). Com movimento
 * reduzido a seção tem a altura da tela, nada fica preso e só o estado inicial aparece.
 */
export function Hero() {
	const { titulo, subtitulo, acao, ceu, nuvens, predio, marca } = HOME.hero
	const movimento = useMovimento()
	const trilho = useRef<HTMLElement>(null)
	const { scrollYProgress: p } = useScroll({ target: trilho, offset: ['start start', 'end end'] })

	const textoOpacidade = useTransform(p, [0, 0.25], [1, 0])
	const textoY = useTransform(p, [0, 0.25], ['0%', '-30%'])
	const predioY = useTransform(p, [0, 0.6], ['38%', '-6%'])
	const predioEscala = useTransform(p, [0, 0.6], [1, 1.25])
	const predioOpacidade = useTransform(p, [0.6, 0.8], [1, 0])
	const nuvensY = useTransform(p, [0, 1], ['0%', '-25%'])
	const marcaOpacidade = useTransform(p, [0.6, 0.85], [0, 1])

	return (
		<section ref={trilho} className="lp-hero" data-movimento={movimento ? 'sim' : 'nao'} aria-labelledby="hero-titulo">
			<div className="lp-hero-palco">
				{/* biome-ignore lint/performance/noImgElement: camada de fundo do palco, sem layout próprio */}
				<img className="lp-hero-ceu" src={ceu} alt="" />

				<motion.div className="lp-hero-texto" style={movimento ? { opacity: textoOpacidade, y: textoY } : undefined}>
					<DoisTons texto={titulo} como="h1" className="lp-display" id="hero-titulo" />
					<p className="lp-hero-sub">{subtitulo}</p>
					<a className="btn btn-cta btn-pill" href={WHATSAPP}>
						<IconeZap tamanho={20} />
						{acao}
					</a>
				</motion.div>

				<motion.img
					className="lp-hero-predio"
					src={predio}
					alt=""
					style={movimento ? { y: predioY, scale: predioEscala, opacity: predioOpacidade } : undefined}
				/>

				{movimento && (
					<motion.div className="lp-hero-marca" aria-hidden="true" style={{ opacity: marcaOpacidade }}>
						<p className="lp-hero-letras" style={{ backgroundImage: `url(${predio})` }}>
							{marca.letras}
						</p>
						<p className="lp-hero-linha">{marca.linha}</p>
					</motion.div>
				)}

				<motion.img
					className="lp-hero-nuvens"
					src={nuvens}
					alt=""
					style={movimento ? { y: nuvensY } : undefined}
				/>
			</div>
		</section>
	)
}
```

Se o Biome não aceitar o `biome-ignore` acima (regra com outro nome), conferir o nome com `bun x biome lint packages/site/components/landing/Hero.tsx` e ajustar. Não trocar por `next/image`: o `motion.img` precisa do `<img>` nativo, e as três camadas são decorativas.

- [ ] **Step 3: Por que a DW**

```tsx
import Image from 'next/image'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

export function PorQue() {
	const { rotulo, texto, foto } = HOME.porQue
	return (
		<section className="lp-secao lp-porque lp-revela" aria-label={rotulo}>
			<p className="lp-rotulo">{rotulo}</p>
			<DoisTons texto={texto} como="p" className="lp-dois-tons" />
			<div className="lp-midia">
				<Image src={foto} alt="" fill sizes="(min-width: 820px) 1120px, 100vw" />
			</div>
		</section>
	)
}
```

- [ ] **Step 4: CSS**

```css
/* trilho de 3 telas; o palco fica preso nele */
.lp-hero {
	position: relative;
	height: 300dvh;
}
.lp-hero[data-movimento="nao"] {
	height: 100dvh;
}
.lp-hero-palco {
	position: sticky;
	top: 0;
	height: 100dvh;
	overflow: clip;
	isolation: isolate;
}
.lp-hero-ceu {
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	object-fit: cover;
	z-index: -1;
}
.lp-hero-texto {
	position: relative;
	z-index: 2;
	padding-top: calc(var(--altura-barra) + 72px);
	width: calc(100% - 32px);
	margin-inline: auto;
	display: grid;
	justify-items: center;
	gap: 1.25rem;
	text-align: center;
}
.lp-display {
	font-size: var(--text-display-celular);
	font-weight: 800;
	line-height: 1;
	letter-spacing: -0.03em;
}
@media (min-width: 820px) {
	.lp-display {
		font-size: var(--text-display);
	}
}
.lp-hero-sub {
	max-width: 36rem;
	font-size: 20px;
	color: var(--color-ink-soft);
}
.lp-hero-predio {
	position: absolute;
	left: 50%;
	bottom: 0;
	width: min(92vw, 900px);
	translate: -50% 38%;
	z-index: 1;
	transform-origin: 50% 100%;
}
/* o `y` do motion soma ao `translate` do CSS; com movimento ligado, o ponto de partida vem só dele */
.lp-hero[data-movimento="sim"] .lp-hero-predio {
	translate: -50% 0;
}
.lp-hero-nuvens {
	position: absolute;
	inset: auto 0 -2%;
	width: 100%;
	z-index: 3;
	pointer-events: none;
}
.lp-hero-marca {
	position: absolute;
	inset: 0;
	z-index: 2;
	display: grid;
	place-content: center;
	text-align: center;
}
.lp-hero-letras {
	font-size: clamp(160px, 30vw, 420px);
	font-weight: 800;
	line-height: 0.9;
	letter-spacing: -0.04em;
	background-size: cover;
	background-position: center 30%;
	-webkit-background-clip: text;
	background-clip: text;
	color: transparent;
}
.lp-hero-linha {
	font-size: var(--text-titulo-secao-celular);
	font-weight: 800;
	color: var(--color-navy);
}
@media (min-width: 820px) {
	.lp-hero-linha {
		font-size: var(--text-titulo-secao);
	}
}

.lp-porque {
	display: grid;
	gap: 2rem;
}
@media (min-width: 820px) {
	.lp-porque {
		grid-template-columns: 480px 1fr;
	}
	.lp-porque .lp-midia {
		grid-column: 1 / -1;
	}
}
.lp-rotulo {
	font-size: var(--text-legenda);
	font-weight: 700;
	color: var(--color-ink);
}
.lp-dois-tons {
	font-size: var(--text-dois-tons-celular);
	font-weight: 700;
	line-height: 1.2;
	letter-spacing: -0.02em;
}
@media (min-width: 820px) {
	.lp-dois-tons {
		font-size: var(--text-dois-tons);
	}
}
.lp-midia {
	position: relative;
	width: 100%;
	aspect-ratio: 2 / 1;
	border-radius: 24px;
	overflow: hidden;
}
.lp-midia img {
	object-fit: cover;
}
[data-movimento="nao"] .lp-revela {
	animation: none;
}
```

A posição inicial do prédio (`38%` abaixo da base) tem que bater com o frame `L01.2` do Pen. Se o Pen mostrar outra fração, trocar o `38%` nos dois lugares (CSS e `predioY`).

- [ ] **Step 5: Stories e régua**

Em `Home.stories.tsx`, acrescentar `SecaoHero`, `SecaoHeroCelular`, `SecaoPorQue`, `SecaoPorQueCelular` com os ids `L01.2`, `L02.2`, `L01.3`, `L02.3`. A régua fotografa sem movimento (`data-movimento="nao"` do preview e `?motion=0` não se aplicam ao hook): para a story do hero ficar no estado inicial e com a altura de uma tela, renderizar com `parameters: { fidelity: {...} }` e confirmar no PNG da régua que o hero saiu com 1 tela de altura; se o `useMovimento` vier `true` no Storybook, passar o `?motion=0` pela URL da story (`parameters.fidelity.query`, se o `run.ts` aceitar; senão anotar a divergência na PR).

Run: `bun fidelity --pen <id>` para os quatro. Expected: código 0.

- [ ] **Step 6: Commit**

```bash
git add packages/site/public/hero packages/site/components/landing packages/site/lib/home.ts packages/site/lib/home.test.ts packages/site/styles/landing.css
git commit -m "feat(site): sky hero with the rising building and the DW mask, and why-DW section"
```

---

### Task 7: Passos e Quem atende

**Files:**
- Create: `packages/site/components/landing/Passos.tsx`, `packages/site/components/landing/QuemAtende.tsx`
- Modify: `packages/site/styles/landing.css`, `Home.stories.tsx`

**Interfaces:**
- Consumes: `HOME.passos`, `HOME.quemAtende`, `FOTO_CONJUNTA` (`{ foto: string | null; alt: string; foco: string }`) e `MIDIA_COLABORADORES` (`lib/corretores.ts`), `DoisTons`, `WHATSAPP`.
- Produces: `Passos()` com link `href="/como-funciona"`; `QuemAtende()` com link `href="/colaboradores"`.

- [ ] **Step 1: Passos**

```tsx
import Link from 'next/link'
import { WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

export function Passos() {
	const { titulo, acao, mais, itens } = HOME.passos
	return (
		<section className="lp-secao lp-passos lp-revela" aria-labelledby="passos-titulo">
			<div className="lp-passos-cabeca">
				<DoisTons texto={titulo} id="passos-titulo" />
				<a className="btn btn-cta btn-pill" href={WHATSAPP}>
					{acao} →
				</a>
			</div>
			<div>
				<ol className="lp-passos-lista">
					{itens.map((passo, i) => (
						<li key={passo.forte}>
							<span className="lp-passo-numero">{String(i + 1).padStart(2, '0')}</span>
							<DoisTons texto={passo} como="p" className="lp-passo-frase" />
						</li>
					))}
				</ol>
				<Link className="lp-mais" href="/como-funciona">
					{mais} →
				</Link>
			</div>
		</section>
	)
}
```

O `Link` daqui não anota a troca de rota (`anotarTroca`), que só a `Barra` faz: a rota nova entra com o padrão da `TrocaDeRota` para navegação sem anotação. Conferir em `components/TrocaDeRota.tsx` que o padrão é o esmaecer simples; se for outro, aceitar e anotar na PR.

- [ ] **Step 2: Quem atende**

```tsx
import Image from 'next/image'
import Link from 'next/link'
import { FOTO_CONJUNTA, MIDIA_COLABORADORES } from '@/lib/corretores'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/**
 * A foto dos dois juntos ainda é `null` (falta autorização de imagem): até ela chegar, entra a
 * mesma foto de empreendimento que abre /colaboradores, sem texto alternativo de pessoa.
 */
export function QuemAtende() {
	const { rotulo, titulo, frase, mais } = HOME.quemAtende
	const foto = FOTO_CONJUNTA.foto ?? MIDIA_COLABORADORES
	const alt = FOTO_CONJUNTA.foto ? FOTO_CONJUNTA.alt : ''
	return (
		<section className="lp-secao lp-quem lp-revela" aria-labelledby="quem-titulo">
			<p className="lp-rotulo">{rotulo}</p>
			<div>
				<DoisTons texto={titulo} id="quem-titulo" />
				<div className="lp-quem-foto">
					<Image
						src={foto}
						alt={alt}
						fill
						sizes="(min-width: 820px) 1120px, 100vw"
						style={{ objectPosition: FOTO_CONJUNTA.foco }}
					/>
				</div>
				<p className="lp-quem-frase">{frase}</p>
				<Link className="lp-mais" href="/colaboradores">
					{mais} →
				</Link>
			</div>
		</section>
	)
}
```

- [ ] **Step 3: CSS**

```css
.lp-passos,
.lp-quem {
	display: grid;
	gap: 2.5rem;
}
@media (min-width: 820px) {
	.lp-passos,
	.lp-quem {
		grid-template-columns: 480px 1fr;
	}
}
.lp-passos-cabeca {
	display: grid;
	align-content: start;
	justify-items: start;
	gap: 2rem;
}
.lp-passos-lista {
	border-top: 1px solid var(--color-divider);
	margin-bottom: 2rem;
}
.lp-passos-lista li {
	display: grid;
	grid-template-columns: 3rem 1fr;
	padding-block: 1.75rem;
	border-bottom: 1px solid var(--color-divider);
}
.lp-passo-numero {
	font-size: var(--text-legenda);
	color: var(--color-ink-mute);
	padding-top: 0.6em;
}
.lp-passo-frase {
	font-size: var(--text-dois-tons-celular);
	font-weight: 700;
	line-height: 1.25;
	letter-spacing: -0.02em;
}
@media (min-width: 820px) {
	.lp-passo-frase {
		font-size: var(--text-passo);
	}
}
.lp-quem-foto {
	position: relative;
	aspect-ratio: 7 / 4;
	margin-block: 2rem;
	border-radius: 24px;
	overflow: hidden;
}
.lp-quem-foto img {
	object-fit: cover;
}
.lp-quem-frase {
	font-size: 20px;
	color: var(--color-ink-soft);
	margin-bottom: 1.5rem;
}
```

- [ ] **Step 4: Stories e régua**

Stories `SecaoPassos`, `SecaoPassosCelular`, `SecaoQuemAtende`, `SecaoQuemAtendeCelular` com `L01.5`, `L02.5`, `L01.6`, `L02.6`.

Run: `bun fidelity --pen <id>` para os quatro. Expected: código 0.

- [ ] **Step 5: Commit**

```bash
git add packages/site/components/landing packages/site/styles/landing.css
git commit -m "feat(site): steps and who-serves-you sections"
```

---

### Task 8: Depoimentos, Dúvidas e Fecho

**Files:**
- Create: `packages/site/components/landing/Depoimentos.tsx`, `DuvidasDaHome.tsx`, `Fecho.tsx`
- Modify: `packages/site/styles/landing.css`, `Home.stories.tsx`

**Interfaces:**
- Consumes: `HOME.depoimentos`, `HOME.duvidas`, `HOME.fecho`, `CREDENCIAIS`, `WHATSAPP`, `IconeZap`, `DoisTons`.
- Produces: `Depoimentos()` (`<section aria-labelledby="depoimentos-titulo">` com `<ul>` rolável e `tabIndex={0}`), `DuvidasDaHome()` com link `href="/duvidas"`, `Fecho()` (`<footer>`).

- [ ] **Step 1: Depoimentos**

Sem autoplay: uma faixa com rolagem nativa e `scroll-snap`. O carrossel automático custou 200 linhas e 15 testes; aqui ninguém precisa que a faixa ande sozinha.

```tsx
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

export function Depoimentos() {
	const { titulo, itens } = HOME.depoimentos
	return (
		<section className="lp-secao lp-revela" aria-labelledby="depoimentos-titulo">
			<DoisTons texto={titulo} id="depoimentos-titulo" />
			{/* região rolável precisa de foco para quem usa teclado conseguir rolar */}
			<ul className="lp-depoimentos" tabIndex={0} aria-label="Depoimentos. Role para os lados para ver todos.">
				{itens.map(d => (
					<li key={d.id}>
						<blockquote>
							<p>“{d.texto}”</p>
							<footer>
								{d.nome}, {d.bairro}
							</footer>
						</blockquote>
					</li>
				))}
			</ul>
		</section>
	)
}
```

- [ ] **Step 2: Dúvidas**

```tsx
import Link from 'next/link'
import { HOME } from '@/lib/home'
import { DoisTons } from './DoisTons'

/** Respostas abertas, sem `<details>`: mesma regra de /duvidas. */
export function DuvidasDaHome() {
	const { titulo, mais, itens } = HOME.duvidas
	return (
		<section className="lp-faixa-bege" aria-labelledby="duvidas-home-titulo">
			<div className="lp-secao lp-revela">
				<DoisTons texto={titulo} id="duvidas-home-titulo" />
				<div className="lp-duvidas">
					{itens.map(d => (
						<article key={d.id}>
							<h3>{d.pergunta}</h3>
							<p>{d.resposta}</p>
						</article>
					))}
				</div>
				<Link className="lp-mais" href="/duvidas">
					{mais} →
				</Link>
			</div>
		</section>
	)
}
```

- [ ] **Step 3: Fecho**

```tsx
import { IconeZap } from '@/components/hero/icones'
import { CREDENCIAIS, WHATSAPP } from '@/lib/conteudo'
import { HOME } from '@/lib/home'

export function Fecho() {
	const { titulo, acao } = HOME.fecho
	return (
		<footer className="lp-fecho">
			<div className="lp-secao lp-fecho-inner">
				<h2>{titulo}</h2>
				<a className="btn btn-cta btn-pill" href={WHATSAPP}>
					<IconeZap tamanho={20} />
					{acao}
				</a>
			</div>
			<ul className="lp-secao lp-credenciais">
				{CREDENCIAIS.map(c => (
					<li key={c.termo}>
						<b>{c.termo}</b> {c.detalhe}
					</li>
				))}
			</ul>
		</footer>
	)
}
```

- [ ] **Step 4: CSS**

```css
.lp-depoimentos {
	display: grid;
	grid-auto-flow: column;
	grid-auto-columns: min(85%, 420px);
	gap: 24px;
	margin-top: 2rem;
	overflow-x: auto;
	scroll-snap-type: x mandatory;
	padding-bottom: 1rem;
}
.lp-depoimentos li {
	scroll-snap-align: start;
	border: 1px solid var(--color-divider);
	border-radius: 12px;
	padding: 2rem;
}
.lp-depoimentos p {
	font-size: 20px;
	font-weight: 600;
	color: var(--color-navy);
}
.lp-depoimentos footer {
	margin-top: 1.5rem;
	font-size: var(--text-legenda);
	color: var(--color-ink-mute);
}
.lp-faixa-bege {
	background: var(--color-bg-warm);
}
.lp-duvidas {
	display: grid;
	gap: 2rem;
	margin-block: 2rem;
}
@media (min-width: 820px) {
	.lp-duvidas {
		grid-template-columns: 1fr 1fr;
	}
}
.lp-duvidas h3 {
	font-size: 20px;
	color: var(--color-navy);
	margin-bottom: 0.5rem;
}
.lp-duvidas p {
	color: var(--color-ink-soft);
}
.lp-fecho {
	background: var(--color-navy-deep);
	color: #fff;
}
.lp-fecho-inner {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 2rem;
}
.lp-fecho h2 {
	font-size: var(--text-titulo-secao-celular);
	font-weight: 800;
	max-width: 22ch;
}
@media (min-width: 820px) {
	.lp-fecho h2 {
		font-size: 48px;
	}
}
.lp-credenciais {
	display: flex;
	flex-wrap: wrap;
	gap: 1.5rem;
	border-top: 1px solid rgb(255 255 255 / 0.16);
	font-size: var(--text-legenda);
	color: #c9d5e6;
}
```

Se o Pen tiver 48px no título do fecho, criar o token `--text-titulo-fecho: 48px` no `@theme` em vez do número solto.

- [ ] **Step 5: Stories e régua**

Stories `SecaoDepoimentos`, `SecaoDuvidas`, `SecaoFecho` e as versões `Celular`, com `L01.7`–`L01.9` e `L02.7`–`L02.9`.

Run: `bun fidelity --pen <id>` para os seis. Expected: código 0.

- [ ] **Step 6: Commit**

```bash
git add packages/site/components/landing packages/site/styles/landing.css
git commit -m "feat(site): testimonials, short FAQ and closing band"
```

---

### Task 9: Montar a home, tirar o carrossel, e2e e grupo `landing`

**Files:**
- Modify: `packages/site/app/(marketing)/page.tsx`
- Delete: `packages/site/components/hero/Capa.tsx`, `packages/site/components/hero/CarrosselImoveis.tsx`, `packages/site/lib/carrossel.ts`, `packages/site/lib/carrossel.test.ts`
- Modify: `packages/site/lib/conteudo.ts` (tirar `FRASES`, `INTERVALO_CAPA`, `VELOCIDADE_CARROSSEL` se sem uso), `packages/site/lib/conteudo.test.ts`
- Modify: `packages/site/app/globals.css` (tirar `.dobra`, `.hero`, `.carrossel*`, `.capa*` sem uso)
- Modify: `packages/site/e2e/landing.spec.ts`
- Modify: `fidelity.config.json`

**Interfaces:**
- Consumes: todas as seções das Tasks 5–8, `Barra`, `buscarImoveis`.

- [ ] **Step 1: Reescrever os testes da home (antes do código)**

Em `e2e/landing.spec.ts`:
- apagar `janela`, `rolagem`, `andouEm` e todo `test.describe('carrossel de empreendimentos', …)` **exceto** os dois testes abaixo, que passam a morar num `describe('home')`;
- manter intactos os blocos de troca de rota.

```ts
test.describe('home', () => {
	test('cada card abre o WhatsApp já falando daquele imóvel', async ({ page }) => {
		await page.goto('/')
		const grade = page.getByRole('region', { name: /Empreendimentos/ })
		for (const imovel of IMOVEIS) {
			const card = grade.getByRole('link', { name: new RegExp(imovel.nome) })
			await expect(card).toHaveCount(1)
			await expect(card).toHaveAttribute('href', conversaSobreImovel(imovel))
		}
	})

	test('a home não tem botão flutuante do WhatsApp', async ({ page }) => {
		await page.goto('/')
		await expect(page.locator('.zap')).toHaveCount(0)
	})

	for (const [nome, destino] of [
		['Ver como funciona', '/como-funciona'],
		['Conheça os corretores', '/colaboradores'],
		['Ver todas as dúvidas', '/duvidas'],
	] as const) {
		test(`"${nome}" leva a ${destino}`, async ({ page }) => {
			await page.goto('/')
			await page.getByRole('link', { name: new RegExp(nome) }).click()
			await expect(page).toHaveURL(destino)
		})
	}

	test('o título do hero está em dois tons', async ({ page }) => {
		await page.goto('/')
		const h1 = page.getByRole('heading', { level: 1 })
		await expect(h1).toHaveText(/Sua casa\s+começa aqui/)
		const cores = await h1.locator('span').evaluateAll(els => els.map(e => getComputedStyle(e).color))
		expect(new Set(cores).size).toBe(2)
	})

	test.describe('em 360px', () => {
		test.use({ viewport: { width: 360, height: 740 } })
		test('nada vaza para o lado', async ({ page }) => {
			await page.goto('/')
			const vazamento = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
			)
			expect(vazamento).toBe(0)
		})
	})

	test.describe('com movimento reduzido', () => {
		test.use({ reducedMotion: 'reduce' })
		test('o hero não prende a rolagem e as seções já estão no lugar', async ({ page }) => {
			await page.goto('/')
			const medida = await page.evaluate(() => ({
				alturaHero: (document.querySelector('.lp-hero') as HTMLElement).offsetHeight,
				tela: window.innerHeight,
				marca: document.querySelectorAll('.lp-hero-marca').length,
				animacoes: [...document.querySelectorAll('.lp-revela')].map(el => getComputedStyle(el).animationName),
			}))
			expect(medida.alturaHero).toBe(medida.tela)
			expect(medida.marca).toBe(0)
			expect(medida.animacoes.every(nome => nome === 'none')).toBe(true)
		})
	})

	test('com movimento, o hero prende por três telas e mostra a marca DW no fim', async ({ page }) => {
		await page.goto('/?motion=1')
		const tela = await page.evaluate(() => window.innerHeight)
		await expect.poll(() => page.evaluate(() => (document.querySelector('.lp-hero') as HTMLElement).offsetHeight)).toBe(tela * 3)
		await page.evaluate(t => window.scrollTo(0, t * 1.9), tela)
		await expect.poll(() => page.locator('.lp-hero-marca').evaluate(el => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.9)
	})

	test('dá para chegar a cada "ver mais" pelo teclado', async ({ page }) => {
		await page.goto('/')
		const alvos = page.locator('a.lp-mais')
		const total = await alvos.count()
		const vistos = new Set<string>()
		for (let i = 0; i < 80 && vistos.size < total; i++) {
			await page.keyboard.press('Tab')
			const texto = await page.evaluate(() =>
				document.activeElement?.classList.contains('lp-mais') ? document.activeElement.textContent : null,
			)
			if (texto) vistos.add(texto)
		}
		expect(vistos.size).toBe(total)
	})
})
```

Ajustar os imports do topo: sair `FRASES` e `PNG` se não forem mais usados; `CAPA_DA_ROTA` fica se os testes de rota o usam.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/site && bun x playwright test e2e/landing.spec.ts -g "home"`
Expected: FAIL (a home ainda é a antiga).

- [ ] **Step 3: Montar a página**

```tsx
import { Barra } from '@/components/hero/Barra'
import { Depoimentos } from '@/components/landing/Depoimentos'
import { DuvidasDaHome } from '@/components/landing/DuvidasDaHome'
import { Empreendimentos } from '@/components/landing/Empreendimentos'
import { Fecho } from '@/components/landing/Fecho'
import { Hero } from '@/components/landing/Hero'
import { Passos } from '@/components/landing/Passos'
import { PorQue } from '@/components/landing/PorQue'
import { QuemAtende } from '@/components/landing/QuemAtende'
import { buscarImoveis } from '@/lib/vitrine'

/**
 * Home longa no ritmo do FIND (spec 2026-10-06), que substitui a home de uma tela só
 * ("divergência 3"). Cada seção resume uma rota e leva a ela pelo "ver mais"; a barra continua
 * levando às rotas, com a troca de página de sempre.
 *
 * Os cards vêm da vitrine da API (só o publicado), relida a cada 5 minutos; sem ela, do conteúdo
 * fixo (`lib/vitrine.ts`, task 74).
 */
export default async function Home() {
	const imoveis = await buscarImoveis()
	return (
		<main className="lp">
			<div className="lp-barra">
				<Barra />
			</div>
			<Hero />
			<PorQue />
			<Empreendimentos imoveis={imoveis} />
			<Passos />
			<QuemAtende />
			<Depoimentos />
			<DuvidasDaHome />
			<Fecho />
		</main>
	)
}
```

Em `landing.css`:

```css
.lp-barra {
	position: fixed;
	inset: 0 0 auto;
	z-index: 20;
}
```

- [ ] **Step 4: Apagar o que ficou sem uso**

```bash
git rm packages/site/components/hero/Capa.tsx packages/site/components/hero/CarrosselImoveis.tsx packages/site/lib/carrossel.ts packages/site/lib/carrossel.test.ts
grep -rn "FRASES\|INTERVALO_CAPA\|VELOCIDADE_CARROSSEL\|IndicadorDeCarga\|\.dobra\|carrossel" packages/site --include=*.ts --include=*.tsx --include=*.css -l | grep -v node_modules
```

Para cada constante sem uso restante, tirar de `lib/conteudo.ts` e do `conteudo.test.ts`. Tirar de `globals.css` os blocos `.hero`, `.dobra*`, `.carrossel*`, `.imovel-card`/foto do carrossel que não sejam usados pelo `CardImovel` (conferir cada seletor com grep antes de apagar). `IndicadorDeCarga` continua: a `Barra` usa.

`lib/capas.ts`: `CAPA_DA_ROTA['/']` aponta para `IMAGENS_CAPA[0]`, que agora é a foto do hero. Fica como está.

- [ ] **Step 5: Rodar tudo**

Run: `cd packages/site && bun x playwright test e2e/landing.spec.ts e2e/movimento-reduzido.spec.ts`
Expected: tudo passa. Se `movimento-reduzido.spec.ts` testava a dobra antiga, reescrever o caso para o hero novo no mesmo commit.

Run: `cd packages/site && bun test app lib components && bun x tsc --noEmit && cd ../.. && bun run lint`
Expected: verde.

- [ ] **Step 6: Grupo `landing`**

Em `fidelity.config.json`, dentro de `groups`:

```json
"landing": [
	{ "node": "<id L01.2>", "label": "L01.2 · Hero 1440" },
	{ "node": "<id L01.3>", "label": "L01.3 · Por que a DW 1440" },
	{ "node": "<id L01.4>", "label": "L01.4 · Empreendimentos 1440" },
	{ "node": "<id L01.5>", "label": "L01.5 · Passos 1440" },
	{ "node": "<id L01.6>", "label": "L01.6 · Quem atende 1440" },
	{ "node": "<id L01.7>", "label": "L01.7 · Depoimentos 1440" },
	{ "node": "<id L01.8>", "label": "L01.8 · Dúvidas 1440" },
	{ "node": "<id L01.9>", "label": "L01.9 · Fecho 1440" },
	{ "node": "<id L02.2>", "label": "L02.2 · Hero 390" },
	{ "node": "<id L02.3>", "label": "L02.3 · Por que a DW 390" },
	{ "node": "<id L02.4>", "label": "L02.4 · Empreendimentos 390" },
	{ "node": "<id L02.5>", "label": "L02.5 · Passos 390" },
	{ "node": "<id L02.6>", "label": "L02.6 · Quem atende 390" },
	{ "node": "<id L02.7>", "label": "L02.7 · Depoimentos 390" },
	{ "node": "<id L02.8>", "label": "L02.8 · Dúvidas 390" },
	{ "node": "<id L02.9>", "label": "L02.9 · Fecho 390" }
]
```

Ids da tabela "Ids do Pen".

Run: `bun fidelity --group landing`
Expected: código 0.

- [ ] **Step 7: Commit**

```bash
git add -A packages/site fidelity.config.json design/fidelity
git commit -m "feat(site): long FIND-style home replaces the one-screen fold"
```

---

### Task 10: Rotas internas na linguagem nova

**Files:**
- Modify: `design/dw-hub.pen` (frames `L03 · Como funciona`, `L04 · Colaboradores`, `L05 · Dúvidas`, 1440 e 390)
- Modify: `packages/site/app/globals.css` (bloco `/* Como funciona: storytelling */`, `.story-*`), `packages/site/styles/duvidas.css`, `packages/site/styles/colaboradores.css`
- Modify: `fidelity.config.json` (entram no grupo `landing`)

**Interfaces:**
- Consumes: tokens da Task 2, classes `.lp-titulo`, `.lp-forte`, `.lp-suave`, `.lp-revela`.

- [ ] **Step 1: Desenho no Pen**

Para cada rota, um frame 1440 e um 390. Regra: o conteúdo é o mesmo de hoje (não mexer em texto). Muda a casca:
- fundo `.story-page` vira #ffffff; o bege fica só numa faixa por página;
- capa `.story-hero`: sai a foto escura de tela cheia com scrim; entra a abertura clara do hero da home (título display em dois tons, kicker, frase) com a foto em 1120×560 cantos 24px embaixo;
- títulos `h2` das seções em 56px/800 (36px no celular), com o kicker virando `.lp-rotulo`;
- itens numerados (`.story-atendimento-item`, `.faq-item`) sem caixa: linha fina em cima, número cinza 14px;
- faixa final `.story-final` fica azul-marinho, botão com o gradiente novo.

Salvar, exportar e **GATE: parar até o Gabriel aprovar.**

- [ ] **Step 2: CSS das rotas**

Aplicar o desenho em `globals.css` (`.story-page`, `.story-hero*`, `.story-section`, `.story-atendimento*`, `.story-final`) e nas parciais. A `TrocaDeRota` e o `aquecerCapas` dependem da capa ser `background-image` em `.story-hero-media`: manter a foto como `background-image` desse elemento, só mudando tamanho e posição, para não quebrar o aquecimento (`lib/capas.ts`).

- [ ] **Step 3: Stories da régua**

Para cada rota, uma story de página inteira com `parameters.fidelity = { pen: '<id>', kind: 'screens' }`, em `app/(marketing)/<rota>/<rota>.stories.tsx`, no formato de `app/dwhub/login/login.stories.tsx`. Somar os 6 ids ao grupo `landing`.

Run: `bun fidelity --group landing`
Expected: código 0.

- [ ] **Step 4: e2e das rotas**

Run: `cd packages/site && bun x playwright test e2e/landing.spec.ts e2e/captura.spec.ts e2e/movimento-reduzido.spec.ts && bun run test:e2e:celular`
Expected: tudo passa. O teste "a foto de capa das outras rotas já está baixada antes do clique" tem que continuar verde.

- [ ] **Step 5: Commit**

```bash
git add -A design packages/site fidelity.config.json
git commit -m "feat(site): internal routes follow the new landing language"
```

---

### Task 11: Comentários DEMO, revisão e PR

**Files:**
- Modify: `packages/site/lib/conteudo.ts` (comentários `DEMO E NÃO PODE IR AO AR`), `packages/site/lib/site.ts:7-9`

- [ ] **Step 1: Atualizar os avisos**

Os comentários dizem "não pode ir ao ar", e a decisão de 06/10 foi subir assim. Trocar, em `lib/conteudo.ts`, o cabeçalho e o comentário de `IMOVEIS`:

```ts
 * ATENÇÃO: os itens marcados com DEMO são conteúdo de demonstração. Estão no ar por decisão do
 * Gabriel (06/10/2026), com a indexação desligada (`lib/site.ts`). Trocar antes de ligar a indexação.
```

```ts
/**
 * DEMO. As fotos são empreendimentos reais da BSN, mas o nome, o bairro, a metragem e a parcela
 * dos três são inventados. No ar por decisão de 06/10/2026, sem indexação; ligar a indexação
 * sem trocar isto é anunciar imóvel que não existe.
 * Regra fixa: sempre parcela mensal estimada, nunca preço total.
 */
```

Em `lib/site.ts`, trocar `(docs/pendencias-dw-landing.md)` por `(lib/conteudo.ts e lib/home.ts, marcados DEMO/PROVISÓRIO)`, porque o arquivo de pendências foi apagado.

- [ ] **Step 2: Verificação completa**

Run (de `packages/site`): `bun test app lib components && bun x tsc --noEmit && bun x next build && bun x playwright test`
Run (da raiz): `bun run lint && bun fidelity --group landing`
Expected: tudo verde. Se algo falhar, voltar à task dona.

- [ ] **Step 3: Revisão**

Rodar `/revisar-pr` sobre o diff contra a `main`. Corrigir o que proceder num commit `fix: address the review of the landing`.

- [ ] **Step 4: Último commit com autor Gabriel e push**

```bash
git add packages/site/lib/conteudo.ts packages/site/lib/site.ts
GIT_AUTHOR_NAME="Gabriel Fernandes Paiva" GIT_AUTHOR_EMAIL=gabrielpurse006@gmail.com \
GIT_COMMITTER_NAME="Gabriel Fernandes Paiva" GIT_COMMITTER_EMAIL=gabrielpurse006@gmail.com \
git commit -m "docs(site): demo content is live by decision, indexing stays off"
git push -u origin feat/landing-find
```

- [ ] **Step 5: PR**

```bash
gh pr create --base main --title "Landing in the FIND rhythm" --body "$(cat <<'EOF'
Home longa no ritmo do findrealestate.com, com a identidade da DW. Spec: docs/superpowers/specs/2026-10-06-landing-find-design.md

- 8 seções novas em components/landing, cada uma com story na régua (grupo `landing`)
- rotas internas com a mesma linguagem, conteúdo igual
- botão com texto branco no gradiente #1e9e5a→#157a45 (o lima dava 1,7:1)
- carrossel automático e a home de uma tela saíram

Conteúdo de exemplo continua (DEMO/PROVISÓRIO), indexação desligada.
EOF
)"
```

Sem rodapé de atribuição. Mandar o link do preview da Vercel ao Gabriel. Ele confere e mescla.

---

## Ids do Pen

Preenchida na Task 1 (home) e na Task 10 (rotas).

| Frame | 1440 | 390 |
|---|---|---|
| Barra (.1) | | |
| Hero (.2) | | |
| Por que a DW (.3) | | |
| Empreendimentos (.4) | | |
| Passos (.5) | | |
| Quem atende (.6) | | |
| Depoimentos (.7) | | |
| Dúvidas (.8) | | |
| Fecho (.9) | | |
| Como funciona (L03) | | |
| Colaboradores (L04) | | |
| Dúvidas (L05) | | |
