# Página `/colaboradores` — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar as seis cenas de `/colaboradores` com a narrativa dirigida pelo scroll já montada, de modo que a chegada das fotos da DW seja troca de dado e não de código.

**Architecture:** A página é renderizada no servidor em ordem semântica e legível no fluxo normal — esse é o estado que sobrevive sem JavaScript e com movimento reduzido. Um único componente cliente, `Narrativa`, liga o modo cinematográfico: marca o trilho com `data-narrativa="ligada"`, e a cada quadro escreve uma variável CSS por cena, já normalizada de 0 a 1. O CSS só consome. Nenhuma animação toca no `<img>`: ela anima o contêiner, para que as faixas de progresso sigam calibradas quando a foto real entrar na caixa.

**Tech Stack:** Next.js 16 App Router, React 19, CSS puro em `@layer components`, `IntersectionObserver` + `requestAnimationFrame`, SVG inline. Sem biblioteca de animação, conforme a §7.1 da spec.

**Branch:** `feat/landing-colaboradores`, criada **a partir de `feat/landing-duvidas`** — ela depende do conserto da rolagem, sem o qual esta página não rola um pixel em desktop.

**Specs:** `docs/spec-colaboradores.md` (conteúdo e storyboard) e `docs/superpowers/specs/2026-09-03-paginas-duvidas-colaboradores-design.md` (forma).

---

## Pré-requisitos

O arnês de medição (`packages/site/scripts/medir.mjs`) e as sondas `rolagem.js`,
`horizontal.js` e `alvos.js` vêm da branch de dúvidas. O dev server precisa estar no ar:

```bash
cd packages/site && bun run dev
```

Criar a branch:

```bash
cd /c/Users/detup/Desktop/dw-aprova
git checkout feat/landing-duvidas
git checkout -b feat/landing-colaboradores
git cherry-pick c1fa66c   # docs(site): specify collaborators page
```

Conferir depois que `docs/spec-colaboradores.md` existe e que `git log --oneline -1` mostra o
cherry-pick.

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `packages/site/lib/corretores.ts` | `Corretor[]`, a foto conjunta, o manifesto e a tabela de faixas da §7.3 |
| `packages/site/components/colaboradores/Retrato.tsx` | o slot definitivo da foto: imagem quando houver, placeholder quando não |
| `packages/site/components/colaboradores/Narrativa.tsx` | `'use client'` — liga o modo cinematográfico e escreve as variáveis |
| `packages/site/components/colaboradores/Abertura.tsx` | cena 1 |
| `packages/site/components/colaboradores/Trajetorias.tsx` | cenas 2 e 3 |
| `packages/site/components/colaboradores/Encontro.tsx` | cena 4 |
| `packages/site/components/colaboradores/TracoCasa.tsx` | o SVG da casa, decorativo |
| `packages/site/components/colaboradores/Perfis.tsx` | cena 5, com as microinterações de ponteiro |
| `packages/site/components/colaboradores/Fechamento.tsx` | cena 6 |
| `packages/site/styles/colaboradores.css` | todo o CSS da página |
| `packages/site/app/(marketing)/colaboradores/page.tsx` | a rota, que só compõe as cenas |
| `packages/site/scripts/probes/colaboradores.js` | as seis cenas existem e estão visíveis |
| `packages/site/scripts/probes/narrativa.js` | o progresso avança e as variáveis mudam |

---

### Task 1: Modelo de conteúdo e o slot da foto

**Files:**
- Create: `packages/site/lib/corretores.ts`
- Create: `packages/site/components/colaboradores/Retrato.tsx`

- [ ] **Step 1: Escrever o modelo de conteúdo**

Criar `packages/site/lib/corretores.ts`:

```ts
/**
 * Os corretores da DW e a calibragem da narrativa de /colaboradores.
 *
 * ATENÇÃO: só os nomes são reais. Cargo, CRECI, frase, história e número de WhatsApp são
 * DEMO e estão marcados NO VALOR, não em comentário — comentário não aparece na tela quando
 * alguém esquece de trocar. A §14 da spec lista tudo como bloqueio de publicação.
 *
 * Nenhuma foto de pessoa entra aqui sem autorização de uso de imagem assinada por quem
 * aparece nela. Enquanto não houver, `fotoRetrato` é null e o Retrato desenha o placeholder.
 */
export type Corretor = {
	slug: 'diego-sitonio' | 'william-honorio'
	nome: string
	primeiroNome: string
	iniciais: string
	cargo: string
	creci: string
	frase: string
	historia: string
	/** null enquanto não houver foto com autorização assinada */
	fotoRetrato: string | null
	fotoAlt: string
	/** object-position do recorte. É o único ajuste que sobra quando a foto real chega. */
	focoRetrato: string
	whatsapp: string
	instagram?: string
}

export const CORRETORES: Corretor[] = [
	{
		slug: 'diego-sitonio',
		nome: 'Diego Sitonio',
		primeiroNome: 'Diego',
		iniciais: 'DS',
		cargo: 'DEMO — cargo pendente da DW',
		creci: 'DEMO — CRECI pendente',
		frase: 'DEMO — frase pessoal pendente da DW.',
		historia:
			'DEMO — história pendente da DW. A spec pede de 45 a 70 palavras, escritas a partir de três a cinco fatos que a própria pessoa confirme. Nada aqui pode ser inventado: biografia inventada de corretor é informação falsa publicada em nome da empresa.',
		fotoRetrato: null,
		fotoAlt: 'Diego Sitonio, corretor da DW Imóveis JP',
		focoRetrato: '50% 35%',
		whatsapp: 'https://wa.me/5583900000000',
	},
	{
		slug: 'william-honorio',
		nome: 'William Honorio',
		primeiroNome: 'William',
		iniciais: 'WH',
		cargo: 'DEMO — cargo pendente da DW',
		creci: 'DEMO — CRECI pendente',
		frase: 'DEMO — frase pessoal pendente da DW.',
		historia:
			'DEMO — história pendente da DW. A spec pede de 45 a 70 palavras, escritas a partir de três a cinco fatos que a própria pessoa confirme. O tempo visual e a quantidade de conteúdo dos dois têm de ser equivalentes: nenhum perfil pode parecer o principal.',
		fotoRetrato: null,
		fotoAlt: 'William Honorio, corretor da DW Imóveis JP',
		focoRetrato: '50% 35%',
		whatsapp: 'https://wa.me/5583900000000',
	},
]

/** A foto dos dois juntos, cena 4. Mesmo bloqueio de autorização. */
export const FOTO_CONJUNTA = {
	foto: null as string | null,
	alt: 'Diego Sitonio e William Honorio juntos',
	foco: '50% 40%',
	iniciais: 'DW',
}

/** Cena 1, §5. */
export const ABERTURA_COLABORADORES = {
	frase: 'Por trás de cada conquista, existem pessoas que escutam.',
	convite: 'Role para conhecer',
}

/** Cena 4, §5. */
export const MANIFESTO = {
	titulo: ['Histórias diferentes.', 'O mesmo compromisso: ajudar você a conquistar seu imóvel.'],
	apoio:
		'Diego entende o seu momento. William encontra as possibilidades. Juntos, eles acompanham você até a chave.',
}

/** Cenas 5 e 6, §5. */
export const CONVITE_COLABORADORES = {
	tituloPerfis: 'Quem vai acompanhar você?',
	tituloFechamento: 'Seu imóvel começa com uma boa conversa.',
}

/** A mensagem aprovada na §5. Mudar exige nova aprovação da DW. */
export const mensagemPara = (primeiroNome: string) =>
	`Olá, ${primeiroNome}. Vim pelo site da DW Imóveis JP e gostaria de saber mais sobre os imóveis.`

export const conversaCom = (corretor: Corretor) =>
	`${corretor.whatsapp}?text=${encodeURIComponent(mensagemPara(corretor.primeiroNome))}`

/**
 * Faixas de progresso da §7.3, em fração de 0 a 1.
 *
 * Ficam aqui, e não espalhadas em `calc()` pelo CSS, para que a calibragem seja um lugar só.
 * Elas medem a caixa do retrato, não o conteúdo da foto — por isso continuam válidas quando
 * a imagem real substituir o placeholder.
 */
export const FAIXAS = {
	abertura: [0, 0.12],
	diego: [0.12, 0.36],
	transicao: [0.36, 0.44],
	william: [0.44, 0.68],
	encontro: [0.68, 0.82],
	casa: [0.82, 1],
} as const
```

- [ ] **Step 2: Escrever o `Retrato`**

Criar `packages/site/components/colaboradores/Retrato.tsx`:

```tsx
/**
 * O slot definitivo da foto.
 *
 * Decide sozinho o que desenhar: a imagem, quando houver arquivo e autorização; o bloco de
 * placeholder, quando não. Mesma caixa, mesma proporção, mesmas classes, mesma posição na
 * árvore — a animação anima o contêiner e nunca o `<img>`, então as faixas da §7.3 seguem
 * calibradas quando a foto real entrar.
 *
 * Quando a DW entregar, o trabalho é preencher `fotoRetrato`, `fotoAlt` e `focoRetrato` em
 * lib/corretores.ts e pôr o arquivo em public/. Nada aqui muda.
 */
export function Retrato({
	foto,
	alt,
	foco,
	iniciais,
	formato = 'retrato',
}: {
	foto: string | null
	alt: string
	/** object-position do recorte */
	foco: string
	iniciais: string
	/** 2:3 nos retratos individuais, 4:5 na foto conjunta */
	formato?: 'retrato' | 'conjunto'
}) {
	if (!foto) {
		return (
			// decorativo: o texto alternativo descreveria uma foto que ainda não existe
			<div className="retrato retrato-demo" data-formato={formato} aria-hidden="true">
				<span className="retrato-iniciais">{iniciais}</span>
				<span className="retrato-selo">DEMO</span>
			</div>
		)
	}
	return (
		<div className="retrato" data-formato={formato}>
			<img src={foto} alt={alt} style={{ objectPosition: foco }} />
		</div>
	)
}
```

- [ ] **Step 3: Conferir que compila**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint
```

Esperado: sem erro; Biome imprime `No fixes applied.`

- [ ] **Step 4: Commit**

```bash
git add packages/site/lib/corretores.ts packages/site/components/colaboradores/Retrato.tsx
git commit -m "feat(site): add the broker content model

Diego Sitonio and William Honorio are the only real data. Role, CRECI, personal
line, story and phone number are DEMO, and the marker is in the value rather than
in a comment: a comment does not show up on screen when someone forgets.

Retrato is the final slot, not scaffolding. It draws the placeholder while
fotoRetrato is null and the photo once it is set, in the same box with the same
classes, so the scroll bands stay calibrated against the container when the real
image lands. focoRetrato carries the only thing that genuinely changes per photo,
which is where the face sits inside the crop."
```

---

### Task 2: As seis cenas, estáticas

Este é o estado que sobrevive sem JavaScript e com movimento reduzido. Nada de sticky ainda.

**Files:**
- Create: `packages/site/components/colaboradores/Abertura.tsx`
- Create: `packages/site/components/colaboradores/Trajetorias.tsx`
- Create: `packages/site/components/colaboradores/Encontro.tsx`
- Create: `packages/site/components/colaboradores/Perfis.tsx`
- Create: `packages/site/components/colaboradores/Fechamento.tsx`
- Create: `packages/site/styles/colaboradores.css`
- Modify: `packages/site/app/globals.css:2` (o `@import`)
- Modify: `packages/site/app/(marketing)/colaboradores/page.tsx` (reescrita)
- Create: `packages/site/scripts/probes/colaboradores.js`

- [ ] **Step 1: Escrever a sonda das cenas**

Criar `packages/site/scripts/probes/colaboradores.js`:

```js
/** As seis cenas existem, estão visíveis e a ordem do DOM é a da narrativa. */
;(() => {
	const cenas = [...document.querySelectorAll('[data-cena]')]
	const visivel = (el) => {
		const r = el.getBoundingClientRect()
		return r.height > 0 && getComputedStyle(el).visibility !== 'hidden'
	}
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		ordem: cenas.map((el) => el.dataset.cena),
		invisiveis: cenas.filter((el) => !visivel(el)).map((el) => el.dataset.cena),
		retratos: document.querySelectorAll('.retrato').length,
		placeholders: document.querySelectorAll('.retrato-demo').length,
		manifesto: document.querySelector('[data-cena="encontro"] h2')?.textContent?.trim() ?? null,
		ctas: [...document.querySelectorAll('main a[href*="wa.me"]')].map((a) => ({
			nome: a.getAttribute('aria-label') ?? a.textContent.trim(),
			temMensagem: a.getAttribute('href').includes('text='),
		})),
		navAtiva: document.querySelector('.barra nav a[aria-current="page"]')?.textContent?.trim() ?? null,
		narrativa: document.querySelector('[data-trilho]')?.dataset.narrativa ?? 'ausente',
	}
})()
```

- [ ] **Step 2: Rodar e vê-la falhar**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900
```

Esperado agora: `"ordem": []`, `"retratos": 0`, `"manifesto": null` — a página ainda é o toco
com `PaginaSimples`.

- [ ] **Step 3: Ligar a parcial de CSS**

Em `packages/site/app/globals.css`, o topo passa a ser:

```css
@import "tailwindcss";
@import "../styles/duvidas.css";
@import "../styles/colaboradores.css";
```

- [ ] **Step 4: Escrever a cena 1**

Criar `packages/site/components/colaboradores/Abertura.tsx`:

```tsx
import { Retrato } from '@/components/colaboradores/Retrato'
import { ABERTURA_COLABORADORES, CORRETORES } from '@/lib/corretores'

/**
 * Cena 1 — abertura dividida.
 *
 * Os dois nomes ancorados nas bordas e a frase no centro. A §5 permite que os nomes
 * extrapolem as bordas, mas rosto e informação essencial não: por isso o nome é overflow
 * escondido no palco e o retrato tem o próprio recorte.
 */
export function Abertura() {
	const [diego, william] = CORRETORES
	return (
		<section className="cena abertura" data-cena="abertura">
			<div className="abertura-metade" data-lado="esquerda">
				<Retrato
					foto={diego.fotoRetrato}
					alt={diego.fotoAlt}
					foco={diego.focoRetrato}
					iniciais={diego.iniciais}
				/>
				<p className="abertura-nome">{diego.nome}</p>
			</div>

			<div className="abertura-metade" data-lado="direita">
				<Retrato
					foto={william.fotoRetrato}
					alt={william.fotoAlt}
					foco={william.focoRetrato}
					iniciais={william.iniciais}
				/>
				<p className="abertura-nome">{william.nome}</p>
			</div>

			<div className="abertura-centro">
				<h1>{ABERTURA_COLABORADORES.frase}</h1>
				<p className="abertura-convite">{ABERTURA_COLABORADORES.convite}</p>
			</div>

			{/* a linha e decorativa: ela representa o caminho, mas nao carrega informacao */}
			<span className="linha-verde" aria-hidden="true" />
		</section>
	)
}
```

- [ ] **Step 5: Escrever as cenas 2 e 3**

Criar `packages/site/components/colaboradores/Trajetorias.tsx`:

```tsx
import { Retrato } from '@/components/colaboradores/Retrato'
import { CORRETORES } from '@/lib/corretores'

/**
 * Cenas 2 e 3 — as duas trajetórias.
 *
 * Mesma hierarquia para os dois, na mesma ordem e com o mesmo peso: a §5 é explícita em que
 * nenhum perfil pode parecer principal ou subordinado. Por isso é um `.map`, e não dois
 * blocos escritos à mão que podem divergir com o tempo.
 */
export function Trajetorias() {
	return (
		<>
			{CORRETORES.map((corretor, i) => (
				<section
					className="cena trajetoria"
					data-cena={corretor.slug}
					data-lado={i === 0 ? 'esquerda' : 'direita'}
					key={corretor.slug}
				>
					<div className="trajetoria-retrato">
						<Retrato
							foto={corretor.fotoRetrato}
							alt={corretor.fotoAlt}
							foco={corretor.focoRetrato}
							iniciais={corretor.iniciais}
						/>
					</div>

					<div className="trajetoria-texto">
						<p className="capitulo">
							{String(i + 1).padStart(2, '0')} — {corretor.nome}
						</p>
						<p className="cargo">{corretor.cargo}</p>
						<h2 className="frase-pessoal">{corretor.frase}</h2>
						<p className="historia">{corretor.historia}</p>
						<p className="creci">{corretor.creci}</p>
					</div>
				</section>
			))}
		</>
	)
}
```

- [ ] **Step 6: Escrever a cena 4**

Criar `packages/site/components/colaboradores/Encontro.tsx`:

```tsx
import { Retrato } from '@/components/colaboradores/Retrato'
import { TracoCasa } from '@/components/colaboradores/TracoCasa'
import { FOTO_CONJUNTA, MANIFESTO } from '@/lib/corretores'

/**
 * Cena 4 — quando os caminhos se encontram. É a assinatura visual da página.
 *
 * A foto continua sendo o elemento dominante: a casa é traço fino por cima, não ilustração.
 */
export function Encontro() {
	return (
		<section className="cena encontro" data-cena="encontro">
			<div className="encontro-foto">
				<Retrato
					foto={FOTO_CONJUNTA.foto}
					alt={FOTO_CONJUNTA.alt}
					foco={FOTO_CONJUNTA.foco}
					iniciais={FOTO_CONJUNTA.iniciais}
					formato="conjunto"
				/>
				<TracoCasa />
			</div>

			<div className="encontro-texto">
				<h2>
					{MANIFESTO.titulo.map((linha) => (
						<span key={linha}>{linha}</span>
					))}
				</h2>
				<p>{MANIFESTO.apoio}</p>
			</div>
		</section>
	)
}
```

Criar `packages/site/components/colaboradores/TracoCasa.tsx`:

```tsx
/**
 * A forma abstrata de casa da cena 4: duas diagonais e uma base.
 *
 * `pathLength="1"` normaliza o comprimento para que o CSS possa consumir `--p-casa`
 * diretamente em `stroke-dashoffset`, sem precisar medir o path em JavaScript.
 * Decorativa: quem não vê a tela não perde informação nenhuma.
 */
export function TracoCasa() {
	return (
		<svg className="traco-casa" viewBox="0 0 100 100" fill="none" aria-hidden="true">
			<path
				d="M4 66 L50 20 L96 66 M14 94 H86"
				pathLength="1"
				stroke="var(--color-lime)"
				strokeWidth="1.5"
				strokeLinecap="round"
				strokeLinejoin="round"
				vectorEffect="non-scaling-stroke"
			/>
		</svg>
	)
}
```

- [ ] **Step 7: Escrever as cenas 5 e 6**

Criar `packages/site/components/colaboradores/Perfis.tsx`:

```tsx
import { Retrato } from '@/components/colaboradores/Retrato'
import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/**
 * Cena 5 — escolha com quem conversar.
 *
 * No toque, nada depende de hover e o primeiro toque no CTA já abre o destino: sem etapa
 * intermediária escondida, conforme a §5.
 */
export function Perfis() {
	return (
		<section className="cena perfis" data-cena="perfis">
			<h2>{CONVITE_COLABORADORES.tituloPerfis}</h2>

			<div className="perfis-grade">
				{CORRETORES.map((corretor) => (
					<article className="perfil" key={corretor.slug}>
						<Retrato
							foto={corretor.fotoRetrato}
							alt={corretor.fotoAlt}
							foco={corretor.focoRetrato}
							iniciais={corretor.iniciais}
						/>
						<h3>{corretor.nome}</h3>
						<p className="cargo">{corretor.cargo}</p>
						<p className="creci">{corretor.creci}</p>
						<p className="frase-pessoal">{corretor.frase}</p>
						<a
							className="btn btn-cta"
							href={conversaCom(corretor)}
							aria-label={`Falar com ${corretor.primeiroNome} pelo WhatsApp`}
						>
							<IconeZap tamanho={20} />
							Falar com {corretor.primeiroNome}
						</a>
					</article>
				))}
			</div>
		</section>
	)
}
```

Criar `packages/site/components/colaboradores/Fechamento.tsx`:

```tsx
import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/** Cena 6 — os dois botões com o mesmo peso, conforme a §5. */
export function Fechamento() {
	return (
		<section className="cena fechamento" data-cena="fechamento">
			<h2>{CONVITE_COLABORADORES.tituloFechamento}</h2>
			<div className="fechamento-acoes">
				{CORRETORES.map((corretor) => (
					<a
						className="btn btn-cta"
						href={conversaCom(corretor)}
						aria-label={`Falar com ${corretor.primeiroNome} pelo WhatsApp`}
						key={corretor.slug}
					>
						<IconeZap tamanho={20} />
						Falar com {corretor.primeiroNome}
					</a>
				))}
			</div>
		</section>
	)
}
```

- [ ] **Step 8: Escrever a rota**

Substituir todo o conteúdo de `packages/site/app/(marketing)/colaboradores/page.tsx`:

```tsx
import type { Metadata } from 'next'
import { Abertura } from '@/components/colaboradores/Abertura'
import { Encontro } from '@/components/colaboradores/Encontro'
import { Fechamento } from '@/components/colaboradores/Fechamento'
import { Perfis } from '@/components/colaboradores/Perfis'
import { Trajetorias } from '@/components/colaboradores/Trajetorias'
import { Barra } from '@/components/hero/Barra'

export const metadata: Metadata = {
	title: 'Diego Sitonio e William Honorio — DW Imóveis JP',
	description:
		'Conheça os corretores da DW Imóveis JP e fale com quem vai acompanhar você na conquista do seu imóvel em João Pessoa.',
	alternates: { canonical: '/colaboradores' },
}

/**
 * A rota só compõe. A ordem do DOM é a da narrativa — Diego, William, encontro, contatos —
 * qualquer que seja a composição visual, porque é ela que o leitor de tela percorre.
 *
 * Até a Task 4 não há movimento nenhum: este arquivo é o estado que sobrevive sem
 * JavaScript, e é ele que continua valendo quando alguém pede menos movimento.
 */
export default function Colaboradores() {
	return (
		<>
			<Barra tema="escuro" />
			<main className="colaboradores">
				<Abertura />
				<Trajetorias />
				<Encontro />
				<Perfis />
				<Fechamento />
			</main>
		</>
	)
}
```

- [ ] **Step 9: Escrever o CSS estático**

Criar `packages/site/styles/colaboradores.css`:

```css
/*
 * /colaboradores.
 *
 * Este arquivo tem duas camadas. A primeira e o estado estatico: tudo no fluxo normal,
 * tudo visivel, nenhuma cena presa. E o que a pessoa recebe sem JavaScript, com movimento
 * reduzido, e enquanto a hidratacao nao termina.
 *
 * A segunda camada e o modo cinematografico, e so vale sob [data-narrativa="ligada"], que
 * o componente Narrativa marca depois de montar. Nada de essencial pode viver la dentro.
 */
@layer components {
	.colaboradores {
		background: var(--color-navy-deep);
		color: #fff;
	}
	/* a goteira do shell vira padding da propria cena: as cenas sao grids, e envelopar os
	   filhos num `.cena > *` com largura fixa quebraria a composicao dividida da abertura */
	.cena {
		position: relative;
		padding-block: clamp(3rem, 8vw, 6rem);
		padding-inline: max(1.25rem, calc((100% - 1200px) / 2));
	}

	/* ---------------- retrato: o slot da foto ---------------- */
	.retrato {
		position: relative;
		overflow: hidden;
		border-radius: 18px;
		background: var(--color-ph-warm);
		aspect-ratio: 2 / 3;
	}
	.retrato[data-formato="conjunto"] {
		aspect-ratio: 4 / 5;
	}
	.retrato img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	.retrato-demo {
		display: grid;
		place-content: center;
		gap: 0.6rem;
		color: var(--color-ink-mute);
	}
	.retrato-iniciais {
		font-size: clamp(2rem, 6vw, 3.5rem);
		font-weight: 700;
		letter-spacing: 0.06em;
	}
	/* o selo e visivel de proposito: placeholder discreto vira foto real por engano */
	.retrato-selo {
		justify-self: center;
		padding: 0.15rem 0.6rem;
		border-radius: 999px;
		background: var(--color-warn-soft);
		color: var(--color-warn-text);
		font-size: var(--text-legenda);
		font-weight: 700;
	}

	/* ---------------- cena 1 ---------------- */
	.abertura {
		display: grid;
		gap: 1.5rem;
	}
	.abertura-metade {
		display: grid;
		gap: 0.8rem;
	}
	.abertura-nome {
		font-size: clamp(2rem, 8vw, 3.5rem);
		font-weight: 700;
		line-height: 0.9;
		letter-spacing: -0.03em;
	}
	.abertura-centro h1 {
		font-size: clamp(1.6rem, 5vw, 2.6rem);
		max-width: 22ch;
	}
	.abertura-convite {
		margin-top: 1rem;
		font-size: var(--text-legenda);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #c9d5e6;
	}
	/* no estatico a linha nao cresce: ela e so um traco curto, sem promessa de movimento */
	.linha-verde {
		display: block;
		width: 2px;
		height: 48px;
		margin-inline: auto;
		border-radius: 2px;
		background: var(--grad);
	}

	/* ---------------- cenas 2 e 3 ---------------- */
	.trajetoria {
		display: grid;
		gap: 1.5rem;
	}
	.capitulo {
		font-size: var(--text-legenda);
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--color-lime);
	}
	.cargo {
		color: #c9d5e6;
		font-size: var(--text-apoio);
	}
	.frase-pessoal {
		margin-top: 1rem;
		font-size: clamp(1.4rem, 3.5vw, 2.2rem);
	}
	.historia {
		margin-top: 1rem;
		max-width: 60ch;
		color: #c9d5e6;
	}
	.creci {
		margin-top: 0.8rem;
		font-size: var(--text-legenda);
		color: var(--color-ink-mute);
	}

	/* ---------------- cena 4 ---------------- */
	.encontro-foto {
		position: relative;
	}
	.traco-casa {
		position: absolute;
		inset: 0;
		margin: auto;
		width: min(52%, 320px);
		height: auto;
		/* no estatico a casa ja esta desenhada: sem JS ninguem veria o traco acontecer */
		opacity: 0.9;
	}
	.encontro-texto h2 {
		display: grid;
		gap: 0.4rem;
		margin-top: 2rem;
		font-size: clamp(1.8rem, 5vw, 3.2rem);
	}
	.encontro-texto p {
		margin-top: 1.2rem;
		max-width: 56ch;
		color: #c9d5e6;
	}

	/* ---------------- cena 5 ---------------- */
	.perfis {
		background: var(--color-bg-warm);
		color: var(--color-ink);
	}
	.perfis > h2 {
		font-size: clamp(1.8rem, 4vw, 2.6rem);
		margin-bottom: 2rem;
	}
	.perfis-grade {
		display: grid;
		gap: 2.5rem;
	}
	.perfil .retrato {
		margin-bottom: 1.2rem;
	}
	.perfil h3 {
		font-size: clamp(1.3rem, 3vw, 1.7rem);
	}
	.perfil .cargo,
	.perfil .historia {
		color: var(--color-ink-soft);
	}
	.perfil .frase-pessoal {
		font-size: var(--text-corpo);
		color: var(--color-ink-soft);
	}
	.perfil .btn {
		margin-top: 1.2rem;
	}

	/* ---------------- cena 6 ---------------- */
	.fechamento {
		text-align: center;
	}
	.fechamento h2 {
		font-size: clamp(1.8rem, 5vw, 3rem);
		max-width: 20ch;
		margin-inline: auto;
	}
	.fechamento-acoes {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 1rem;
		margin-top: 2rem;
	}
}
```

- [ ] **Step 10: Rodar a sonda e vê-la passar**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900
```

Esperado:
`"ordem": ["abertura","diego-sitonio","william-honorio","encontro","perfis","fechamento"]`,
`"invisiveis": []`, `"retratos": 5`, `"placeholders": 5`, `"manifesto": "Histórias diferentes.O mesmo compromisso: ajudar você a conquistar seu imóvel."`,
quatro `ctas` todos com `"temMensagem": true`, `"navAtiva": "Colaboradores"` e
`"narrativa": "ausente"` — ainda não existe trilho.

- [ ] **Step 11: Confirmar sem JavaScript**

```bash
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900 --sem-js
```

Esperado: `"invisiveis": []` e a mesma `ordem`. É o critério de aceite da §13 sobre conteúdo
legível com JavaScript desabilitado, e é a garantia que precisa continuar valendo depois da
Task 4.

- [ ] **Step 12: Verificar tipos, lint e rolagem**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/rolagem.js --viewport 1440x900
```

Esperado: sem erro de tipo, `No fixes applied.`, e `"rola": true` com `"inalcancavel": 0` —
prova de que o conserto herdado da branch de dúvidas está valendo aqui.

- [ ] **Step 13: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova
git add packages/site/components/colaboradores packages/site/styles/colaboradores.css \
        packages/site/app/globals.css "packages/site/app/(marketing)/colaboradores/page.tsx" \
        packages/site/scripts/probes/colaboradores.js
git commit -m "feat(site): build the collaborators page structure

Six scenes in narrative order, everything in normal flow and everything visible.
This is the state that survives with scripting off, with reduced motion, and
before hydration finishes -- the cinematic layer lands on top of it in a later
commit and may never hold anything essential.

The two trajectories are a map rather than two hand-written blocks: the spec is
explicit that neither broker may read as the principal one, and two blocks drift."
```

---

### Task 3: Responsividade

**Files:**
- Modify: `packages/site/styles/colaboradores.css`

- [ ] **Step 1: Medir o estouro horizontal antes**

```bash
cd packages/site
for vp in 360x800 390x844 768x1024 1024x768 1440x900; do
  echo "== $vp"
  bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/horizontal.js --viewport "$vp"
done
```

Esperado agora: os nomes da abertura usam `clamp(2rem, 8vw, 3.5rem)` e podem estourar em
360px. Anotar quais viewports acusam `"rolaHorizontal": true` e qual classe aparece em
`estouros`.

- [ ] **Step 2: Acrescentar os cortes da §8**

Ao final de `packages/site/styles/colaboradores.css`, fora do `@layer`:

```css
/* ---------------- tablet: 768px ---------------- */
@media (min-width: 768px) {
	.abertura {
		grid-template-columns: 1fr 1fr;
		align-items: end;
	}
	.abertura-centro {
		grid-column: 1 / -1;
		order: -1;
	}
	.trajetoria {
		grid-template-columns: minmax(0, 38%) minmax(0, 1fr);
		gap: 2.5rem;
		align-items: center;
	}
	.perfis-grade {
		grid-template-columns: 1fr 1fr;
		gap: 2.5rem;
	}
	/* a §8 limita o texto a 46% da tela no tablet para o rosto nao ser espremido */
	.trajetoria-texto {
		max-width: 46vw;
	}
}

/* ---------------- desktop: 1024px ---------------- */
@media (min-width: 1024px) {
	.abertura {
		align-items: center;
		min-height: 100svh;
	}
	.abertura-centro {
		grid-column: 1 / -1;
		order: 0;
		justify-self: center;
		text-align: center;
	}
	.abertura-metade[data-lado="esquerda"] .abertura-nome {
		text-align: left;
	}
	.abertura-metade[data-lado="direita"] .abertura-nome {
		text-align: right;
	}
	.trajetoria {
		grid-template-columns: minmax(0, 34%) minmax(0, 1fr);
		gap: 4rem;
	}
	.trajetoria[data-lado="direita"] .trajetoria-retrato {
		order: 2;
	}
	.trajetoria-texto {
		max-width: none;
	}
	.encontro {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 4rem;
		align-items: center;
	}
	.encontro-texto h2 {
		margin-top: 0;
	}
	/* os tamanhos da §3.2 valem a partir daqui; abaixo de 1024 a §8 autoriza reduzir os
	   nomes para eles nao cobrirem os rostos */
	.abertura-nome {
		font-size: clamp(3.5rem, 10vw, 9rem);
		line-height: 0.86;
	}
	.encontro-texto h2 {
		font-size: clamp(2.2rem, 6vw, 5.8rem);
	}
}

/* Mobile: a abertura empilha, Diego acima e William abaixo, conforme a §8.
   O nome cai um degrau para nao estourar os 360px. */
@media (max-width: 767px) {
	.abertura-nome {
		font-size: clamp(1.75rem, 7vw, 2.5rem);
	}
	/* a barra do iPhone come o rodape da cena final */
	.fechamento {
		padding-bottom: calc(clamp(3rem, 8vw, 6rem) + env(safe-area-inset-bottom));
	}
}
```

- [ ] **Step 3: Medir de novo**

```bash
cd packages/site
for vp in 360x800 390x844 768x1024 1024x768 1440x900; do
  echo "== $vp"
  bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/horizontal.js --viewport "$vp"
done
```

Esperado: `"rolaHorizontal": false` e `"estouros": []` nos cinco. Se algum ainda acusar, o
campo `estouros` nomeia a classe — corrigir e repetir antes de seguir.

- [ ] **Step 4: Medir os alvos de toque**

```bash
for vp in 360x800 1440x900; do
  echo "== $vp"
  bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/alvos.js --viewport "$vp"
done
```

Esperado: `"pequenos": []` nos dois. Os quatro CTAs usam `.btn`, que está em 54px.

- [ ] **Step 5: Confirmar que as cenas continuam visíveis nos cinco viewports**

```bash
for vp in 360x800 390x844 768x1024 1024x768 1440x900; do
  echo "== $vp"
  bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport "$vp"
done
```

Esperado: `"invisiveis": []` nos cinco, e a mesma `ordem` em todos — a ordem do DOM não pode
mudar com o viewport, porque é ela que o leitor de tela percorre.

- [ ] **Step 6: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova
git add packages/site/styles/colaboradores.css
git commit -m "feat(site): make the collaborators page responsive

The three breakpoints from the spec, measured at 360x800, 390x844, 768x1024,
1024x768 and 1440x900 for horizontal overflow, touch targets and scene
visibility. DOM order stays identical across all five: it is what a screen
reader walks, so it may not follow the visual composition around."
```

---

### Task 4: A narrativa dirigida pelo scroll

**Files:**
- Create: `packages/site/components/colaboradores/Narrativa.tsx`
- Create: `packages/site/scripts/probes/narrativa.js`
- Modify: `packages/site/app/(marketing)/colaboradores/page.tsx`
- Modify: `packages/site/styles/colaboradores.css`

- [ ] **Step 1: Escrever a sonda da narrativa**

Criar `packages/site/scripts/probes/narrativa.js`:

```js
/**
 * O progresso avança com o scroll e as variáveis por cena mudam junto.
 *
 * Mede em dois instantes porque foi assim que o bug anterior deste projeto apareceu: a
 * marcação estava certa e o valor não mudava.
 */
;(() => {
	const trilho = document.querySelector('[data-trilho]')
	if (!trilho) return { erro: 'trilho ausente' }
	const ler = () => {
		const s = getComputedStyle(trilho)
		return {
			progresso: s.getPropertyValue('--progresso').trim(),
			diego: s.getPropertyValue('--p-diego').trim(),
			william: s.getPropertyValue('--p-william').trim(),
			encontro: s.getPropertyValue('--p-encontro').trim(),
			casa: s.getPropertyValue('--p-casa').trim(),
		}
	}
	const quadro = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))
	return (async () => {
		window.scrollTo(0, 0)
		await quadro()
		const topo = ler()
		const alvo = trilho.getBoundingClientRect().height - innerHeight
		window.scrollTo(0, Math.round(alvo * 0.55))
		await quadro()
		const meio = ler()
		window.scrollTo(0, Math.round(alvo))
		await quadro()
		const fim = ler()
		window.scrollTo(0, 0)
		return {
			narrativa: trilho.dataset.narrativa ?? 'ausente',
			alturaTrilho: Math.round(trilho.getBoundingClientRect().height),
			topo,
			meio,
			fim,
			avancou: Number(fim.progresso) > Number(topo.progresso),
			palcoSticky: getComputedStyle(trilho.querySelector('.palco')).position,
		}
	})()
})()
```

- [ ] **Step 2: Rodar e vê-la falhar**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/narrativa.js --viewport 1440x900
```

Esperado agora: `{"erro": "trilho ausente"}`.

- [ ] **Step 3: Escrever o componente `Narrativa`**

Criar `packages/site/components/colaboradores/Narrativa.tsx`:

```tsx
'use client'

import { type ReactNode, useEffect, useRef } from 'react'
import { FAIXAS } from '@/lib/corretores'

/** Quanto da faixa já foi percorrido, de 0 a 1. */
const fatia = (faixa: readonly [number, number], progresso: number) => {
	const [inicio, fim] = faixa
	return Math.min(1, Math.max(0, (progresso - inicio) / (fim - inicio)))
}

/**
 * Liga o modo cinematográfico.
 *
 * É enfeite por cima do estado estático, nunca o portão dele: o atributo
 * `data-narrativa="ligada"` só aparece depois da montagem, então sem JavaScript, com
 * movimento reduzido e antes da hidratação a página continua sendo a da Task 2.
 *
 * Escreve uma variável por cena, já normalizada. A tabela de faixas mora em
 * lib/corretores.ts para que a calibragem seja um lugar só — a alternativa era `clamp()`
 * dentro de `calc()` espalhado por trinta seletores do CSS.
 */
export function Narrativa({ children }: { children: ReactNode }) {
	const trilho = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const alvo = trilho.current
		if (!alvo) return
		// quem pede menos movimento nao recebe o modo cinematografico, e nao so uma versao
		// mais lenta dele: o conteudo ja esta todo visivel sem ele
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

		alvo.dataset.narrativa = 'ligada'
		let ativo = false
		let quadro = 0

		const escreve = () => {
			const r = alvo.getBoundingClientRect()
			const curso = r.height - window.innerHeight
			const progresso = curso <= 0 ? 0 : Math.min(1, Math.max(0, -r.top / curso))
			alvo.style.setProperty('--progresso', progresso.toFixed(4))
			for (const [nome, faixa] of Object.entries(FAIXAS)) {
				alvo.style.setProperty(`--p-${nome}`, fatia(faixa, progresso).toFixed(4))
			}
			if (ativo) quadro = requestAnimationFrame(escreve)
		}

		// so mede enquanto o trilho esta na tela: rAF permanente gasta bateria a pagina inteira
		const observador = new IntersectionObserver(([entrada]) => {
			ativo = entrada.isIntersecting
			alvo.dataset.ativo = String(ativo)
			if (ativo) quadro = requestAnimationFrame(escreve)
			else cancelAnimationFrame(quadro)
		})
		observador.observe(alvo)

		return () => {
			observador.disconnect()
			cancelAnimationFrame(quadro)
			delete alvo.dataset.narrativa
			delete alvo.dataset.ativo
		}
	}, [])

	return (
		<div className="trilho" data-trilho="narrativa" ref={trilho}>
			<div className="palco">{children}</div>
		</div>
	)
}
```

- [ ] **Step 4: Envolver as cenas 1 a 4**

Em `packages/site/app/(marketing)/colaboradores/page.tsx`, trocar o corpo do `<main>` por:

```tsx
			<main className="colaboradores">
				<Narrativa>
					<Abertura />
					<Trajetorias />
					<Encontro />
				</Narrativa>
				<Perfis />
				<Fechamento />
			</main>
```

E acrescentar o import:

```tsx
import { Narrativa } from '@/components/colaboradores/Narrativa'
```

- [ ] **Step 5: Escrever o CSS do modo cinematográfico**

Ao final de `packages/site/styles/colaboradores.css`:

```css
/*
 * Modo cinematografico.
 *
 * Tudo aqui depende de [data-narrativa="ligada"], que so existe depois que o componente
 * Narrativa monta. Sem JavaScript e com movimento reduzido nada disto se aplica, e a pagina
 * segue sendo a versao estatica — que ja esta completa.
 */
@media (prefers-reduced-motion: no-preference) {
	/* valores de repouso: se o rAF ainda nao escreveu, o palco nasce no comeco da narrativa */
	[data-narrativa="ligada"] {
		--progresso: 0;
		--p-abertura: 0;
		--p-diego: 0;
		--p-transicao: 0;
		--p-william: 0;
		--p-encontro: 0;
		--p-casa: 0;
		position: relative;
		height: var(--trilho, 440vh);
	}
	[data-narrativa="ligada"] .palco {
		position: sticky;
		top: 0;
		height: 100svh;
		overflow: hidden;
		display: grid;
	}
	[data-narrativa="ligada"] .palco > .cena {
		grid-area: 1 / 1;
		align-self: center;
		width: 100%;
		padding-block: 0;
	}

	/* a linha verde cresce ate 15% da tela e espera o scroll, conforme a cena 1 */
	[data-narrativa="ligada"] .linha-verde {
		height: calc(48px + 15vh * var(--p-abertura));
	}

	/*
	 * O palco persiste da cena 1 a cena 3.
	 *
	 * A composicao dividida da §5 e UMA cena que muda de peso, nao tres cenas empilhadas:
	 * "William permanece visivel, escurecido e silencioso" enquanto Diego esta em foco. Por
	 * isso os retratos da abertura ficam, e as trajetorias contribuem so o texto — os
	 * retratos delas somem aqui. No estatico e o contrario: cada trajetoria carrega o
	 * proprio retrato, porque ali nao existe palco persistente.
	 */
	[data-narrativa="ligada"] .trajetoria-retrato {
		display: none;
	}

	/* a divisoria vai a 68% do lado em foco. O peso do William desconta o dobro porque
	   --p-diego continua em 1 depois da faixa dele: e progresso, nao estado. */
	[data-narrativa="ligada"] .abertura {
		--peso: calc(0.5 + 0.18 * var(--p-diego) - 0.36 * var(--p-william));
		grid-template-columns: calc(var(--peso) * 100%) 1fr;
		opacity: calc(1 - var(--p-encontro));
	}
	[data-narrativa="ligada"] .abertura-centro {
		opacity: calc(1 - var(--p-diego));
	}

	/* a cor volta conforme a linha atravessa a cena; a escala fica no teto de 1.08 da §7.2.
	   Diego perde saturacao parcialmente quando William assume, e nunca some. */
	[data-narrativa="ligada"] .abertura-metade[data-lado="esquerda"] .retrato {
		filter: saturate(calc(0.15 + 0.85 * var(--p-diego) - 0.45 * var(--p-william)));
		transform: scale(calc(1 + 0.08 * var(--p-diego) - 0.05 * var(--p-william)));
	}
	[data-narrativa="ligada"] .abertura-metade[data-lado="direita"] .retrato {
		filter: saturate(calc(0.15 + 0.85 * var(--p-william)));
		transform: scale(calc(1 + 0.08 * var(--p-william)));
	}

	/* uma historia por vez, e as duas com o mesmo tempo de tela */
	[data-narrativa="ligada"] .trajetoria[data-cena="diego-sitonio"] {
		opacity: calc(var(--p-diego) - var(--p-william));
	}
	[data-narrativa="ligada"] .trajetoria[data-cena="william-honorio"] {
		opacity: calc(var(--p-william) - var(--p-encontro));
	}
	[data-narrativa="ligada"] .encontro {
		opacity: var(--p-encontro);
	}

	/* will-change so na secao ativa, conforme a §7.2 */
	[data-narrativa="ligada"][data-ativo="true"] .retrato {
		will-change: transform, filter;
	}
}
```

Acrescentar também os trilhos por viewport, fora do `@layer`:

```css
/* A §8 reduz os trilhos em cerca de 20% no tablet, e no mobile a §8 pede cenas curtas
   para nao prender a pessoa por muitos gestos. */
@media (prefers-reduced-motion: no-preference) {
	[data-narrativa="ligada"] {
		--trilho: 300vh;
	}
	@media (min-width: 768px) {
		[data-narrativa="ligada"] {
			--trilho: 350vh;
		}
	}
	@media (min-width: 1024px) {
		[data-narrativa="ligada"] {
			--trilho: 440vh;
		}
	}
}
```

- [ ] **Step 6: Rodar a sonda e vê-la passar**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/narrativa.js --viewport 1440x900
```

Esperado: `"narrativa": "ligada"`, `"palcoSticky": "sticky"`, `"avancou": true`,
`topo.progresso` perto de `0`, `fim.progresso` perto de `1`, `meio.diego` em `1` e
`meio.william` entre `0` e `1`. Se `avancou` for `false` com o trilho presente, o rAF não
está escrevendo — conferir se o `IntersectionObserver` disparou.

- [ ] **Step 7: Confirmar que o estático continua intacto**

```bash
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900 --sem-js
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900 --movimento reduce
```

Esperado nos dois: `"invisiveis": []`, a mesma `ordem` de seis cenas e
`"narrativa": "ausente"`. Este é o passo que impede a narrativa de virar portão do conteúdo,
e é a regra do projeto de testar `prefers-reduced-motion` nos dois estados.

- [ ] **Step 8: Confirmar que a rolagem não foi capturada**

```bash
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/rolagem.js --viewport 1440x900
```

Esperado: `"rola": true` e `"inalcancavel": 0`. A §7.2 proíbe capturar ou bloquear o scroll;
se `inalcancavel` for maior que zero, o `.palco` está comendo altura do documento.

- [ ] **Step 9: Verificar tipos e lint**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint
```

Esperado: sem erro; `No fixes applied.`

- [ ] **Step 10: Commit**

```bash
git add packages/site/components/colaboradores/Narrativa.tsx \
        "packages/site/app/(marketing)/colaboradores/page.tsx" \
        packages/site/styles/colaboradores.css packages/site/scripts/probes/narrativa.js
git commit -m "feat(site): drive the broker narrative from the scroll

One client component writes one CSS variable per scene, already normalised, from
a rAF loop gated by an IntersectionObserver. The band table lives in TypeScript
so the calibration sits in one place instead of being spread across thirty
selectors as clamp() inside calc().

The cinematic layer hangs off data-narrativa=\"ligada\", set after mount, so
scripting off and reduced motion both keep the static page rather than a slower
version of the animation. Verified in both motion states."
```

---

### Task 5: A cena do encontro e o traço da casa

**Files:**
- Modify: `packages/site/styles/colaboradores.css`
- Modify: `packages/site/scripts/probes/narrativa.js`

- [ ] **Step 1: Estender a sonda para medir o traço**

Em `packages/site/scripts/probes/narrativa.js`, dentro da função `ler`, acrescentar ao objeto
devolvido:

```js
			dashoffset: getComputedStyle(document.querySelector('.traco-casa path')).strokeDashoffset,
			fotoConjunta: getComputedStyle(document.querySelector('.encontro-foto')).clipPath,
```

- [ ] **Step 2: Rodar e ver o traço parado**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/narrativa.js --viewport 1440x900
```

Esperado agora: `dashoffset` idêntico em `topo`, `meio` e `fim` — o traço ainda não responde
ao progresso.

- [ ] **Step 3: Escrever a cena 4 animada**

Ao final de `packages/site/styles/colaboradores.css`, dentro do bloco
`@media (prefers-reduced-motion: no-preference)` do modo cinematográfico:

```css
	/* os retratos individuais saem por mascara horizontal e a foto conjunta e revelada
	   do centro para as extremidades, conforme a sequencia da cena 4.
	   Os retratos em cena sao os do palco da abertura, nao os das trajetorias, que estao
	   em display:none no modo cinematografico. */
	[data-narrativa="ligada"] .abertura-metade .retrato {
		clip-path: inset(0 calc(50% * var(--p-encontro)) 0 calc(50% * var(--p-encontro)));
	}
	[data-narrativa="ligada"] .encontro-foto {
		clip-path: inset(0 calc(50% - 50% * var(--p-encontro)) 0 calc(50% - 50% * var(--p-encontro)));
	}
	[data-narrativa="ligada"] .encontro-texto {
		opacity: var(--p-casa);
		transform: translateY(calc(16px - 16px * var(--p-casa)));
	}
	/* pathLength="1" deixa o offset ser o proprio progresso, sem medir o path em JS */
	[data-narrativa="ligada"] .traco-casa path {
		stroke-dasharray: 1;
		stroke-dashoffset: calc(1 - var(--p-casa));
	}
	[data-narrativa="ligada"][data-ativo="true"] .traco-casa path,
	[data-narrativa="ligada"][data-ativo="true"] .encontro-foto {
		will-change: stroke-dashoffset, clip-path;
	}
```

- [ ] **Step 4: Rodar e ver o traço desenhar**

```bash
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/narrativa.js --viewport 1440x900
```

Esperado: `topo.dashoffset` igual a `1`, `fim.dashoffset` igual ou muito perto de `0`, e
`meio.dashoffset` entre os dois. `fotoConjunta` muda de `inset(0px 50% 0px 50%)` no topo para
`inset(0px)` no fim.

- [ ] **Step 5: Confirmar que a casa aparece inteira sem narrativa**

```bash
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900 --movimento reduce
```

Esperado: `"invisiveis": []`. A §9 pede que, com movimento reduzido, a foto dos dois e o
manifesto sejam apresentados diretamente — sem `data-narrativa`, o `clip-path` e o
`stroke-dashoffset` nem chegam a existir, e o traço fica desenhado.

- [ ] **Step 6: Verificar tipos, lint e build**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint && bun x nx run site:build
```

Esperado: os três sem erro.

- [ ] **Step 7: Commit**

```bash
git add packages/site/styles/colaboradores.css packages/site/scripts/probes/narrativa.js
git commit -m "feat(site): draw the house as the two paths meet

Portraits leave under a horizontal mask, the joint photo opens from the centre,
and the line closes an abstract house. pathLength=\"1\" normalises the stroke so
the dash offset is the scene progress itself, with nothing measured in JS.

Verified by reading stroke-dashoffset at three scroll positions rather than by
reading the CSS: this repo has had markup that looked right while the value never
moved. With reduced motion the house is simply already drawn."
```

---

### Task 6: Os perfis e as duas conversas

**Files:**
- Modify: `packages/site/components/colaboradores/Perfis.tsx`
- Modify: `packages/site/styles/colaboradores.css`

- [ ] **Step 1: Medir os CTAs antes**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900
```

Esperado: quatro `ctas`, cada um com `nome` do tipo `"Falar com Diego pelo WhatsApp"` e
`"temMensagem": true`. Confirmar que os dois primeiros nomes são distintos — se forem iguais,
o `aria-label` não está usando o corretor certo.

- [ ] **Step 2: Acrescentar a luz de ponteiro**

Substituir todo o conteúdo de `packages/site/components/colaboradores/Perfis.tsx`:

```tsx
'use client'

import { type PointerEvent, useCallback } from 'react'
import { Retrato } from '@/components/colaboradores/Retrato'
import { IconeZap } from '@/components/hero/icones'
import { CONVITE_COLABORADORES, CORRETORES, conversaCom } from '@/lib/corretores'

/**
 * Cena 5 — escolha com quem conversar.
 *
 * A luz radial que segue o ponteiro é a única coisa aqui que precisa de JavaScript, e ela
 * é enfeite: some inteira no toque, e nada de informação depende dela. O guarda é
 * `pointerType === 'mouse'` e não uma media query, porque um aparelho híbrido tem as duas
 * coisas e o que importa é qual delas a pessoa está usando agora.
 *
 * No toque, o primeiro toque no CTA já abre o destino: sem etapa intermediária escondida.
 */
export function Perfis() {
	const aoMover = useCallback((evento: PointerEvent<HTMLElement>) => {
		if (evento.pointerType !== 'mouse') return
		const alvo = evento.currentTarget
		const r = alvo.getBoundingClientRect()
		alvo.style.setProperty('--luz-x', `${((evento.clientX - r.left) / r.width) * 100}%`)
		alvo.style.setProperty('--luz-y', `${((evento.clientY - r.top) / r.height) * 100}%`)
		alvo.dataset.luz = 'acesa'
	}, [])

	const aoSair = useCallback((evento: PointerEvent<HTMLElement>) => {
		delete evento.currentTarget.dataset.luz
	}, [])

	return (
		<section className="cena perfis" data-cena="perfis">
			<h2>{CONVITE_COLABORADORES.tituloPerfis}</h2>

			<div className="perfis-grade">
				{CORRETORES.map((corretor) => (
					<article
						className="perfil"
						key={corretor.slug}
						onPointerMove={aoMover}
						onPointerLeave={aoSair}
					>
						<Retrato
							foto={corretor.fotoRetrato}
							alt={corretor.fotoAlt}
							foco={corretor.focoRetrato}
							iniciais={corretor.iniciais}
						/>
						<h3>{corretor.nome}</h3>
						<p className="cargo">{corretor.cargo}</p>
						<p className="creci">{corretor.creci}</p>
						<p className="frase-pessoal">{corretor.frase}</p>
						<a
							className="btn btn-cta"
							href={conversaCom(corretor)}
							aria-label={`Falar com ${corretor.primeiroNome} pelo WhatsApp`}
						>
							<IconeZap tamanho={20} />
							Falar com {corretor.primeiroNome}
						</a>
					</article>
				))}
			</div>
		</section>
	)
}
```

- [ ] **Step 3: Escrever o CSS das microinterações**

Ao final de `packages/site/styles/colaboradores.css`:

```css
/*
 * Microinteracoes dos perfis, §5.
 *
 * Limites da §7.2: escala no teto de 3%, nome desloca no maximo 8px. Tudo isto e hover e
 * ponteiro, entao nada aqui carrega informacao — no toque a pagina fica igual, menos a luz.
 */
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
	.perfil {
		position: relative;
		transition: transform 180ms cubic-bezier(0.22, 0.68, 0.28, 1);
	}
	.perfil .retrato {
		transition: transform 180ms cubic-bezier(0.22, 0.68, 0.28, 1);
	}
	.perfil:hover .retrato {
		transform: scale(1.03);
	}
	.perfil h3 {
		transition: transform 180ms cubic-bezier(0.22, 0.68, 0.28, 1);
	}
	.perfil:hover h3 {
		transform: translateX(8px);
	}
	.perfil:hover .btn-cta {
		box-shadow: 0 12px 28px -8px rgb(46 157 69 / 0.75);
	}
	/* a luz e um pseudo-elemento para nao entrar na arvore de acessibilidade */
	.perfil::before {
		content: "";
		position: absolute;
		inset: 0;
		border-radius: 18px;
		opacity: 0;
		transition: opacity 180ms;
		pointer-events: none;
		background: radial-gradient(
			240px circle at var(--luz-x, 50%) var(--luz-y, 50%),
			rgb(151 215 0 / 0.14),
			transparent 70%
		);
	}
	.perfil[data-luz="acesa"]::before {
		opacity: 1;
	}
}
```

- [ ] **Step 4: Conferir que os CTAs continuam certos**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 1440x900
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/alvos.js --viewport 360x800
```

Esperado: os mesmos quatro `ctas` com nomes distintos por corretor e `"temMensagem": true`;
`"pequenos": []`.

- [ ] **Step 5: Conferir que nada essencial depende do ponteiro**

```bash
bun scripts/medir.mjs --url http://localhost:3000/colaboradores --probe scripts/probes/colaboradores.js --viewport 390x844 --sem-js
```

Esperado: `"invisiveis": []` e os quatro `ctas` presentes. Sem JavaScript não há luz nem
`onPointerMove`, e a cena 5 continua completa — que é o critério da §13.

- [ ] **Step 6: Verificar tipos, lint e build**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint && bun x nx run site:build
```

Esperado: os três sem erro.

- [ ] **Step 7: Commit**

```bash
git add packages/site/components/colaboradores/Perfis.tsx packages/site/styles/colaboradores.css
git commit -m "feat(site): give each broker their own conversation

Two CTAs of equal weight, same number, different prefilled message, each naming
its broker in the accessible name. The pointer light is guarded on
pointerType === 'mouse' rather than a media query, because a hybrid device has
both and what matters is which one is in the person's hand right now.

Nothing here carries information: with scripting off the profiles are complete
and both CTAs still open the right conversation."
```

---

## Verificação final da branch

- [ ] `bun x nx run site:tsc` sem erro
- [ ] `bun run lint` imprimindo `No fixes applied.`
- [ ] `bun x nx run site:build` concluído
- [ ] seis cenas na ordem `abertura, diego-sitonio, william-honorio, encontro, perfis, fechamento`
- [ ] nenhuma cena invisível nos cinco viewports obrigatórios
- [ ] sem rolagem horizontal nos cinco
- [ ] nenhum alvo abaixo de 48×48 dentro do `<main>`
- [ ] `--progresso` avança de ~0 a ~1 e `stroke-dashoffset` vai de 1 a 0
- [ ] com `--sem-js` e com `--movimento reduce`: todas as cenas visíveis, `narrativa: "ausente"`
- [ ] a rolagem nunca é capturada (`inalcancavel: 0`)
- [ ] os quatro CTAs nomeiam o corretor certo e levam a mensagem
- [ ] `Colaboradores` marcada com `aria-current="page"`

## Critérios da §13 que este plano não fecha

- **Nenhum dado biográfico inventado** — cumprido pela ausência: tudo é `DEMO` explícito. O
  critério só fecha quando a DW entregar os fatos.
- **Fotos com autorização de uso** — bloqueio da DW. `fotoRetrato` fica `null` até lá.
- **Safari iOS e Chrome Android reais** — o passo 8 da §16 pede aparelho de verdade, e o
  arnês headless não substitui. Fica para quando houver build de preview.
- **Lighthouse mobile acima de 90** — exige rede simulada, fora do arnês.
- **Eventos de mensuração da §12** — a própria seção condiciona a "se houver analytics
  aprovado", e não há nenhum no site. Nada é instrumentado.
- **Instagram profissional** — o campo existe em `Corretor` e nenhuma cena o renderiza. A §5
  só autoriza exibir se for canal profissional confirmado, e não é.

Enquanto qualquer um destes estiver aberto, `NEXT_PUBLIC_INDEXAR` continua desligado.

## O que sobra quando as fotos chegarem

Nenhuma estrutura. Preencher `fotoRetrato`, `fotoAlt` e `focoRetrato` em
`lib/corretores.ts`, pôr `foto` em `FOTO_CONJUNTA`, colocar os arquivos em `public/`, e uma
passada visual para confirmar que a dessaturação e a escala leem bem em imagem real. Essa
última é olho, não código.
