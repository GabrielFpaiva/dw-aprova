# Página `/duvidas` — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar `/duvidas` com as dez perguntas da spec, e destravar a rolagem das rotas internas, que hoje é impossível em desktop.

**Architecture:** Server Component puro, sem JavaScript de página. O conteúdo vive em `lib/duvidas.ts`, fora do JSX. O CSS da página sai para `styles/duvidas.css`, importado pelo `globals.css`. Antes de tudo isso, um arnês de medição em Chrome headless, porque a spec do projeto proíbe verificar layout por leitura de código.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind v4 (só como base; o CSS da página é escrito à mão em `@layer components`), Bun, Biome, Chrome DevTools Protocol para as medições.

**Branch:** `feat/landing-duvidas`, já rebaseada em `main` e já contendo `docs/spec-duvidas.md` e o design doc.

**Specs:** `docs/spec-duvidas.md` (conteúdo) e `docs/superpowers/specs/2026-09-03-paginas-duvidas-colaboradores-design.md` (forma).

---

## Por que as tarefas não têm `expect`

`packages/site` não tem framework de teste, e o CLAUDE.md limita TDD a entidades e usecases da
API. O método de verificação que a spec da landing impõe para o site é medição em Chrome
headless — porque três verificações por `grep` já deram positivo neste projeto com o
comportamento quebrado.

Então o ciclo é o mesmo, com outra ferramenta: **escrever a sonda, rodar e vê-la falhar,
implementar, rodar e vê-la passar, commitar.** A sonda é um arquivo `.js` avaliado dentro da
página; o arnês imprime o resultado em JSON.

**O servidor de dev precisa estar no ar em todas as tarefas:**

```bash
cd packages/site && bun run dev
```

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `packages/site/scripts/medir.mjs` | arnês: sobe o Chrome, aplica viewport/emulação, avalia a sonda, imprime JSON |
| `packages/site/scripts/probes/rolagem.js` | a página rola? quanto conteúdo é alcançável? |
| `packages/site/scripts/probes/horizontal.js` | há rolagem horizontal, e qual elemento estoura? |
| `packages/site/scripts/probes/faq.js` | quantos itens, quantas respostas ocultas, há `<details>`? |
| `packages/site/scripts/probes/alvos.js` | alvos interativos abaixo de 48×48 dentro do `<main>` |
| `packages/site/app/globals.css` | escopar a tela única à home; importar as parciais |
| `packages/site/styles/duvidas.css` | tudo que é exclusivo de `/duvidas` |
| `packages/site/lib/duvidas.ts` | as dez perguntas e o texto do CTA |
| `packages/site/app/(marketing)/duvidas/page.tsx` | a página |

---

### Task 1: Arnês de medição em Chrome headless

**Files:**
- Create: `packages/site/scripts/medir.mjs`
- Create: `packages/site/scripts/probes/rolagem.js`

- [ ] **Step 1: Escrever o arnês**

Criar `packages/site/scripts/medir.mjs`:

```js
/**
 * Medição de layout em Chrome headless, via DevTools Protocol.
 *
 * Existe porque leitura de código já deu positivo três vezes neste projeto com o
 * comportamento quebrado — ver "Método de verificação" na spec da landing. Só o navegador
 * responde se a página rola, se o alvo tem 48px e se o conteúdo aparece sem JavaScript.
 *
 * Uso:
 *   bun scripts/medir.mjs --url http://localhost:3000/duvidas \
 *     --probe scripts/probes/rolagem.js --viewport 1440x900
 *
 * Opções:
 *   --viewport LARGURAxALTURA        padrão 1440x900
 *   --sem-js                         desliga a execução de scripts da página
 *   --movimento reduce|no-preference emula prefers-reduced-motion
 *   --porta N                        porta do DevTools, padrão 9333
 *
 * A sonda é avaliada dentro da página e pode devolver uma promessa. O valor final precisa
 * ser serializável em JSON e sai no stdout.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const args = process.argv.slice(2)
const opcao = (nome, padrao) => {
	const i = args.indexOf(`--${nome}`)
	return i === -1 ? padrao : args[i + 1]
}
const marcada = (nome) => args.includes(`--${nome}`)

const url = opcao('url')
const sonda = opcao('probe')
if (!url || !sonda) {
	console.error(
		'uso: bun scripts/medir.mjs --url <url> --probe <arquivo.js> [--viewport 1440x900] [--sem-js] [--movimento reduce]',
	)
	process.exit(2)
}

const [largura, altura] = opcao('viewport', '1440x900').split('x').map(Number)
const expressao = readFileSync(sonda, 'utf8')
const porta = Number(opcao('porta', '9333'))
const perfil = mkdtempSync(join(tmpdir(), 'medir-'))

const chrome = spawn(
	CHROME,
	[
		'--headless=new',
		`--remote-debugging-port=${porta}`,
		`--user-data-dir=${perfil}`,
		'--no-first-run',
		'--no-default-browser-check',
		'--disable-gpu',
		'--disable-extensions',
		'about:blank',
	],
	{ stdio: 'ignore' },
)

const encerrar = (codigo) => {
	chrome.kill()
	try {
		rmSync(perfil, { recursive: true, force: true })
	} catch {}
	process.exit(codigo)
}

/** O Chrome demora a abrir a porta. Tentar em laço é mais confiável que dormir um tempo fixo. */
const esperarDevtools = async () => {
	for (let i = 0; i < 100; i++) {
		try {
			const r = await fetch(`http://127.0.0.1:${porta}/json/version`)
			if (r.ok) return await r.json()
		} catch {}
		await new Promise((ok) => setTimeout(ok, 100))
	}
	throw new Error('o DevTools não abriu a porta')
}

/** Sessão CDP mínima: correlaciona respostas por id e deixa esperar um evento. */
class Sessao {
	constructor(ws) {
		this.ws = ws
		this.id = 0
		this.pendentes = new Map()
		this.ouvintes = []
		ws.addEventListener('message', (evento) => {
			const msg = JSON.parse(evento.data)
			if (msg.id && this.pendentes.has(msg.id)) {
				const { ok, falha } = this.pendentes.get(msg.id)
				this.pendentes.delete(msg.id)
				if (msg.error) falha(new Error(msg.error.message))
				else ok(msg.result)
			} else if (msg.method) {
				for (const ouvinte of this.ouvintes) ouvinte(msg)
			}
		})
	}
	envia(metodo, params = {}) {
		const id = ++this.id
		return new Promise((ok, falha) => {
			this.pendentes.set(id, { ok, falha })
			this.ws.send(JSON.stringify({ id, method: metodo, params }))
		})
	}
	espera(evento) {
		return new Promise((ok) => {
			const ouvinte = (msg) => {
				if (msg.method !== evento) return
				this.ouvintes = this.ouvintes.filter((x) => x !== ouvinte)
				ok(msg.params)
			}
			this.ouvintes.push(ouvinte)
		})
	}
}

try {
	await esperarDevtools()

	// o Chrome exige PUT em /json/new desde a versão 111
	const alvo = await (
		await fetch(`http://127.0.0.1:${porta}/json/new?about:blank`, { method: 'PUT' })
	).json()

	const ws = new WebSocket(alvo.webSocketDebuggerUrl)
	await new Promise((ok, falha) => {
		ws.addEventListener('open', ok)
		ws.addEventListener('error', falha)
	})
	const sessao = new Sessao(ws)

	await sessao.envia('Page.enable')
	// setDeviceMetricsOverride dá o viewport exato; --window-size erra por causa da moldura
	await sessao.envia('Emulation.setDeviceMetricsOverride', {
		width: largura,
		height: altura,
		deviceScaleFactor: 1,
		mobile: false,
	})
	if (marcada('sem-js')) await sessao.envia('Emulation.setScriptExecutionDisabled', { value: true })
	const movimento = opcao('movimento')
	if (movimento) {
		await sessao.envia('Emulation.setEmulatedMedia', {
			features: [{ name: 'prefers-reduced-motion', value: movimento }],
		})
	}

	const carregou = sessao.espera('Page.loadEventFired')
	await sessao.envia('Page.navigate', { url })
	await carregou

	const r = await sessao.envia('Runtime.evaluate', {
		expression: expressao,
		returnByValue: true,
		awaitPromise: true,
	})
	if (r.exceptionDetails) {
		console.error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
		encerrar(1)
	}
	console.log(JSON.stringify(r.result.value, null, 2))
	encerrar(0)
} catch (erro) {
	console.error(erro.message)
	encerrar(1)
}
```

- [ ] **Step 2: Escrever a sonda de rolagem**

Criar `packages/site/scripts/probes/rolagem.js`:

```js
/** A página rola? Quanto do conteúdo é alcançável? */
;(() => {
	const antes = window.scrollY
	window.scrollTo(0, 5000)
	const alcancado = window.scrollY
	window.scrollTo(0, antes)
	const doc = document.documentElement
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		conteudo: doc.scrollHeight,
		janela: innerHeight,
		rola: alcancado > 0,
		alcancado,
		inalcancavel: Math.max(0, doc.scrollHeight - innerHeight - alcancado),
		htmlOverflowY: getComputedStyle(doc).overflowY,
		bodyOverflowY: getComputedStyle(document.body).overflowY,
	}
})()
```

- [ ] **Step 3: Provar que o arnês mede de verdade**

Com o dev server no ar, rodar contra a home em duas alturas:

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/ --probe scripts/probes/rolagem.js --viewport 1440x900
bun scripts/medir.mjs --url http://localhost:3000/ --probe scripts/probes/rolagem.js --viewport 1440x700
```

Esperado: em `1440x900` o JSON traz `"htmlOverflowY": "hidden"` e `"rola": false`; em
`1440x700` traz `"htmlOverflowY": "visible"`. Se os dois derem igual, o arnês não está
aplicando o viewport — conferir `Emulation.setDeviceMetricsOverride` antes de seguir.

- [ ] **Step 4: Provar que `--sem-js` desliga o script da página**

```bash
bun scripts/medir.mjs --url http://localhost:3000/ --probe scripts/probes/rolagem.js --viewport 1440x900 --sem-js
```

Esperado: imprime JSON normalmente. `Runtime.evaluate` continua funcionando porque é o
depurador, não script da página — é justamente por isso que o CDP serve aqui e um
`--dump-dom` não serviria. Se em vez de JSON vier erro, remover `--sem-js` das tarefas
seguintes e verificar o estado sem JavaScript por `curl` no HTML do servidor, anotando a
troca neste plano.

- [ ] **Step 5: Commit**

```bash
cd /c/Users/detup/Desktop/dw-aprova
git add packages/site/scripts
git commit -m "chore(site): measure layout in headless chrome instead of reading css

Three grep checks in this repo already passed while the behaviour was broken.
The harness drives Chrome over the DevTools Protocol so a task can assert what
the browser actually did: whether the page scrolls, how big a target is, what
survives with scripting off."
```

---

### Task 2: A regra de tela única passa a valer só na home

**Files:**
- Modify: `packages/site/app/globals.css:656-663`

- [ ] **Step 1: Medir o estado quebrado nas quatro rotas**

```bash
cd packages/site
for rota in / /como-funciona /colaboradores /duvidas; do
  echo "== $rota"
  bun scripts/medir.mjs --url "http://localhost:3000$rota" --probe scripts/probes/rolagem.js --viewport 1440x900
done
```

Esperado agora, e é o defeito: **as quatro** rotas trazem `"htmlOverflowY": "hidden"` e
`"rola": false`. Só a primeira deveria.

- [ ] **Step 2: Escopar a regra**

Em `packages/site/app/globals.css`, trocar o bloco que hoje é:

```css
/* Tela unica so onde ha altura. Abaixo disso a pagina rola: espremer quebraria
   o piso de 14px ou o alvo de toque de 48px, e o publico nao paga essa conta. */
@media (min-width: 820px) and (min-height: 760px) {
	html,
	body {
		height: 100%;
		overflow: hidden;
	}
}
```

por:

```css
/* Tela unica so onde ha altura. Abaixo disso a pagina rola: espremer quebraria
   o piso de 14px ou o alvo de toque de 48px, e o publico nao paga essa conta.

   E so na home. A regra nasceu para a dobra mas valia para as quatro rotas, o que
   deixava as paginas internas sem rolagem nenhuma acima de 820x760 — medido em
   1440x900 e 1920x1080, com scrollTo(0, 5000) parando em 0. `.hero` so existe na
   home (components/hero/Capa.tsx). Sem suporte a :has ninguem trava, que e o
   comportamento antigo e nao uma pagina quebrada. */
@media (min-width: 820px) and (min-height: 760px) {
	html:has(.hero),
	html:has(.hero) body {
		height: 100%;
		overflow: hidden;
	}
}
```

- [ ] **Step 3: Medir de novo**

```bash
cd packages/site
for rota in / /como-funciona /colaboradores /duvidas; do
  echo "== $rota"
  bun scripts/medir.mjs --url "http://localhost:3000$rota" --probe scripts/probes/rolagem.js --viewport 1440x900
done
```

Esperado: `/` continua `"htmlOverflowY": "hidden"`; as outras três passam a
`"htmlOverflowY": "visible"`. Nas internas `"rola": false` ainda é aceitável **só** porque
elas são tocos curtos que cabem na tela — confirmar então que `conteudo` é menor ou igual a
`janela`. Se `conteudo` for maior e `rola` for `false`, a correção não pegou.

- [ ] **Step 4: Confirmar a home nos dois eixos do limiar**

```bash
bun scripts/medir.mjs --url http://localhost:3000/ --probe scripts/probes/rolagem.js --viewport 1920x1080
bun scripts/medir.mjs --url http://localhost:3000/ --probe scripts/probes/rolagem.js --viewport 800x900
```

Esperado: `1920x1080` trava (`hidden`); `800x900` não trava (`visible`), porque está abaixo
dos 820px de largura.

- [ ] **Step 5: Verificar tipos e lint**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint
```

Esperado: `tsc` sem saída de erro e o Biome imprimindo `No fixes applied.`

- [ ] **Step 6: Commit**

```bash
git add packages/site/app/globals.css
git commit -m "fix(site): keep the single-screen rule on the home route

The rule was written for the hero, which is one screen on purpose, but it sat
unscoped at the top level and applied to all four routes. Measured at 1440x900
and 1920x1080, scrollTo(0, 5000) landed on 0 with 4158px of content in an 805px
window: roughly 3350px unreachable, with no scrollbar, no wheel and no keyboard.

It was invisible only because the three inner routes are two-paragraph stubs.
The FAQ has ten questions and the collaborators page is scroll-driven, so both
would have been born broken."
```

---

### Task 3: Conteúdo do FAQ

**Files:**
- Create: `packages/site/lib/duvidas.ts`

- [ ] **Step 1: Escrever o modelo de conteúdo**

Criar `packages/site/lib/duvidas.ts`. As respostas são as da §5.2 da spec, palavra por
palavra:

```ts
/**
 * Perguntas frequentes de docs/spec-duvidas.md §5.2.
 *
 * ATENÇÃO: a DW ainda não validou estas respostas, e elas afirmam coisas comerciais e
 * operacionais — se o atendimento inicial é gratuito, o que o FGTS permite, o que a análise
 * exige. Enquanto a §15 da spec estiver aberta, NEXT_PUBLIC_INDEXAR fica desligado.
 *
 * Regra editorial da §10, que vale para qualquer resposta nova: nada de prometer aprovação,
 * compra sem entrada, valor de subsídio, faixa de renda ou prazo.
 */
export type DuvidaFrequente = {
	id: string
	pergunta: string
	resposta: string
}

export const DUVIDAS: DuvidaFrequente[] = [
	{
		id: 'entrada',
		pergunta: 'Preciso dar entrada para comprar meu imóvel?',
		resposta:
			'Depende da sua renda, do imóvel escolhido e das condições do financiamento. Benefícios e recursos como o FGTS podem ajudar na composição, mas não é correto prometer compra sem entrada para todas as pessoas. Um corretor pode avaliar o seu caso e explicar as possibilidades.',
	},
	{
		id: 'fgts',
		pergunta: 'Posso usar meu FGTS?',
		resposta:
			'Em muitos casos, o FGTS pode ser usado na compra do imóvel, desde que o comprador e a operação atendam às regras aplicáveis. A equipe verifica sua situação e orienta quais documentos serão necessários.',
	},
	{
		id: 'negativado',
		pergunta: 'Quem está com o nome negativado pode financiar?',
		resposta:
			'Restrições no CPF podem dificultar a aprovação do financiamento. Como cada situação é diferente, o melhor caminho é conversar com um corretor para entender o que precisa ser regularizado antes de seguir.',
	},
	{
		id: 'mcmv',
		pergunta: 'Como sei se posso participar do Minha Casa Minha Vida?',
		resposta:
			'O enquadramento depende de critérios como renda familiar, situação do comprador e características do imóvel. A equipe faz uma avaliação inicial e explica quais possibilidades fazem sentido para o seu perfil.',
	},
	{
		id: 'renda',
		pergunta: 'Qual renda preciso ter?',
		resposta:
			'Não existe um único valor que sirva para todos. A renda necessária varia conforme o imóvel, a composição familiar, o financiamento e as condições disponíveis. É possível fazer uma análise inicial antes de escolher o imóvel.',
	},
	{
		id: 'compor-renda',
		pergunta: 'Posso juntar minha renda com a de outra pessoa?',
		resposta:
			'Dependendo das regras da operação, pode ser possível compor renda com outra pessoa. O corretor deve confirmar quem pode participar e quais documentos serão exigidos no seu caso.',
	},
	{
		id: 'documentos',
		pergunta: 'Quais documentos preciso apresentar?',
		resposta:
			'Normalmente são solicitados documentos de identificação, comprovantes de renda, residência e informações sobre estado civil. A lista exata varia conforme o perfil do comprador e a etapa da análise. A equipe envia a relação correta antes de você separar os documentos.',
	},
	{
		id: 'prazo',
		pergunta: 'Quanto tempo demora a análise?',
		resposta:
			'O prazo varia conforme a documentação, a instituição responsável e a situação de cada cliente. A equipe acompanha o processo e informa quando houver alguma pendência ou atualização.',
	},
	{
		id: 'custo',
		pergunta: 'O atendimento da DW tem algum custo?',
		resposta:
			'O atendimento e a orientação inicial da DW não têm custo para o cliente. Antes de avançar, a equipe também deve explicar com clareza os custos que podem fazer parte da compra do imóvel.',
	},
	{
		id: 'escolher-imovel',
		pergunta: 'Já preciso escolher um imóvel para falar com vocês?',
		resposta:
			'Não. Você pode começar entendendo sua situação e as possibilidades disponíveis. Depois da avaliação inicial, a equipe ajuda a encontrar imóveis compatíveis com o seu momento e sua renda.',
	},
]

/** Cabeçalho da página, §4 da spec. */
export const TOPO_DUVIDAS = {
	eyebrow: 'Dúvidas frequentes',
	titulo: 'Comprar seu imóvel pode ser mais simples.',
	apoio:
		'Reunimos as respostas das perguntas que mais recebemos. Se a sua situação for diferente, fale com a nossa equipe — cada caso precisa ser avaliado com cuidado.',
}

/** CTA final, §6 da spec. A mensagem é a aprovada; mudar exige nova aprovação da DW. */
export const CONVITE_DUVIDAS = {
	titulo: 'Ainda ficou com alguma dúvida?',
	texto: 'Conte sua situação para a nossa equipe. A gente explica o próximo passo sem complicação.',
	acao: 'Tirar dúvida no WhatsApp',
	mensagem:
		'Olá! Vim pela página de dúvidas da DW Imóveis JP e gostaria de entender melhor como funciona a compra do meu imóvel.',
}
```

- [ ] **Step 2: Conferir que compila**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc
```

Esperado: sem erro. O arquivo ainda não tem consumidor, então isto só prova que os tipos
fecham.

- [ ] **Step 3: Commit**

```bash
git add packages/site/lib/duvidas.ts
git commit -m "feat(site): add the FAQ content model

Ten questions from the spec, verbatim, kept outside the JSX so the DW can review
the copy without reading a component. The answers make commercial and operational
claims nobody has validated yet, so the file says so where a writer will see it."
```

---

### Task 4: A página

**Files:**
- Create: `packages/site/styles/duvidas.css`
- Modify: `packages/site/app/globals.css:1` (o `@import`)
- Modify: `packages/site/app/(marketing)/duvidas/page.tsx` (reescrita)
- Create: `packages/site/scripts/probes/faq.js`

- [ ] **Step 1: Escrever a sonda do FAQ**

Criar `packages/site/scripts/probes/faq.js`:

```js
/** Dez itens, nenhuma resposta escondida, nenhuma sanfona. */
;(() => {
	const itens = [...document.querySelectorAll('.faq-item')]
	const oculta = (el) => {
		const resposta = el.querySelector('.faq-resposta')
		if (!resposta) return true
		const r = resposta.getBoundingClientRect()
		return r.height === 0 || getComputedStyle(resposta).visibility === 'hidden'
	}
	return {
		total: itens.length,
		respostasOcultas: itens.filter(oculta).length,
		sanfonas: document.querySelectorAll('details, [aria-expanded]').length,
		titulos: itens.map((el) => el.querySelector('h2')?.textContent?.trim() ?? null),
		numeros: itens.map((el) => el.querySelector('.faq-numero')?.textContent?.trim() ?? null),
		navAtiva: document.querySelector('.barra nav a[aria-current="page"]')?.textContent?.trim() ?? null,
	}
})()
```

- [ ] **Step 2: Rodar e vê-la falhar**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/faq.js --viewport 1440x900
```

Esperado agora: `"total": 0` e `"titulos": []`, porque a página ainda é o toco com
`PaginaSimples`. `"navAtiva": "Dúvidas"` já deve aparecer — isso veio da PR #4.

- [ ] **Step 3: Ligar a parcial de CSS**

Em `packages/site/app/globals.css`, a primeira linha passa de:

```css
@import "tailwindcss";
```

para:

```css
@import "tailwindcss";
@import "../styles/duvidas.css";
```

- [ ] **Step 4: Escrever o CSS da página**

Criar `packages/site/styles/duvidas.css`:

```css
/*
 * /duvidas — lista editorial, não cartões.
 *
 * A §5.1 da spec proíbe cartão branco repetido, sombra forte e ícone de + ou −: com dez
 * itens e todas as respostas abertas, a divisória é mais leve e não sugere que há algo
 * escondido atrás de um clique.
 */
@layer components {
	.faq {
		padding-block: clamp(1.6rem, 4vw, 2.6rem) clamp(3rem, 7vw, 4.5rem);
		display: flex;
		flex-direction: column;
		gap: clamp(1.6rem, 4vw, 2.4rem);
		align-items: flex-start;
	}

	/* ---------------- cabecalho ---------------- */
	.faq-topo {
		max-width: 760px;
	}
	.eyebrow {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		font-size: var(--text-legenda);
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-green-dark);
		margin-bottom: 0.9rem;
	}
	/* o detalhe linear verde da §4; decorativo, por isso nasce de ::after e nao do DOM */
	.eyebrow::after {
		content: "";
		flex: 1;
		max-width: 96px;
		height: 2px;
		border-radius: 2px;
		background: var(--grad);
	}
	.faq-topo h1 {
		font-size: clamp(2.25rem, 5vw, 3.4rem);
	}
	.faq-apoio {
		margin-top: 1rem;
		max-width: 60ch;
		color: var(--color-ink-soft);
		font-size: var(--text-corpo);
	}
	/* entrada discreta: as respostas ja estao visiveis, entao isto e enfeite, nunca portao */
	@media (prefers-reduced-motion: no-preference) {
		.faq-topo {
			animation: faq-entra 420ms cubic-bezier(0.22, 0.68, 0.28, 1) both;
		}
		@keyframes faq-entra {
			from {
				opacity: 0;
				transform: translateY(16px);
			}
		}
	}

	/* ---------------- lista ---------------- */
	.faq-lista {
		width: 100%;
		border-bottom: 1px solid var(--color-divider);
	}
	.faq-item {
		display: grid;
		gap: 0.5rem;
		padding-block: clamp(1.5rem, 3vw, 2rem);
		border-top: 1px solid var(--color-divider);
	}
	.faq-numero {
		font-size: var(--text-legenda);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--color-ink-mute);
	}
	.faq-item h2 {
		font-size: clamp(1.15rem, 2.2vw, 1.35rem);
	}
	.faq-resposta {
		color: var(--color-ink-soft);
		font-size: var(--text-corpo);
		max-width: 620px;
	}

	/* ---------------- convite final ---------------- */
	.faq-convite {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 1rem 2rem;
		max-width: 760px;
	}
	.faq-convite h2 {
		font-size: clamp(1.4rem, 3vw, 1.8rem);
		flex-basis: 100%;
	}
	.faq-convite p {
		flex: 1 1 24ch;
		color: var(--color-ink-soft);
		font-size: var(--text-apoio);
	}
}

/* Tablet: o numero ganha coluna propria, pergunta e resposta dividem a outra. */
@media (min-width: 768px) {
	.faq-item {
		grid-template-columns: 3.5rem minmax(0, 1fr);
		gap: 0.6rem 1.5rem;
	}
	.faq-numero {
		grid-row: span 2;
	}
}

/* Desktop: as tres colunas da §8 — numero, pergunta, resposta. */
@media (min-width: 1024px) {
	.faq-item {
		grid-template-columns: 4rem minmax(0, 22ch) minmax(0, 620px);
		gap: 0 2.5rem;
		align-items: start;
	}
	.faq-numero {
		grid-row: auto;
	}
}
```

- [ ] **Step 5: Escrever a página**

Substituir todo o conteúdo de `packages/site/app/(marketing)/duvidas/page.tsx`:

```tsx
import type { Metadata } from 'next'
import Link from 'next/link'
import { Barra } from '@/components/hero/Barra'
import { IconeSeta, IconeZap } from '@/components/hero/icones'
import { WHATSAPP } from '@/lib/conteudo'
import { CONVITE_DUVIDAS, DUVIDAS, TOPO_DUVIDAS } from '@/lib/duvidas'

export const metadata: Metadata = {
	title: 'Dúvidas frequentes sobre seu imóvel — DW Imóveis JP',
	description:
		'Tire dúvidas sobre entrada, FGTS, renda, documentos e análise para comprar seu imóvel em João Pessoa.',
	alternates: { canonical: '/duvidas' },
}

/**
 * Server Component puro: o FAQ não tem estado e o CTA é um link comum.
 *
 * As respostas ficam abertas, sem `<details>`. A §5.1 da spec proíbe a sanfona, e o motivo
 * é o público: esconder resposta atrás de clique cobra um gesto de quem só quer saber se
 * precisa dar entrada.
 */
export default function Duvidas() {
	const conversa = `${WHATSAPP}?text=${encodeURIComponent(CONVITE_DUVIDAS.mensagem)}`

	return (
		<>
			<Barra tema="claro" />
			<main className="shell faq">
				<Link href="/" className="voltar">
					<IconeSeta tamanho={18} lado="esquerda" />
					Voltar
				</Link>

				<header className="faq-topo">
					<p className="eyebrow">{TOPO_DUVIDAS.eyebrow}</p>
					<h1>{TOPO_DUVIDAS.titulo}</h1>
					<p className="faq-apoio">{TOPO_DUVIDAS.apoio}</p>
				</header>

				<div className="faq-lista">
					{DUVIDAS.map((duvida, i) => (
						<section className="faq-item" key={duvida.id}>
							{/* o numero orienta a leitura, mas ler "zero um" antes de cada pergunta atrapalha */}
							<p className="faq-numero" aria-hidden="true">
								{String(i + 1).padStart(2, '0')}
							</p>
							<h2>{duvida.pergunta}</h2>
							<p className="faq-resposta">{duvida.resposta}</p>
						</section>
					))}
				</div>

				<aside className="faq-convite">
					<h2>{CONVITE_DUVIDAS.titulo}</h2>
					<p>{CONVITE_DUVIDAS.texto}</p>
					<a className="btn btn-cta" href={conversa}>
						<IconeZap tamanho={20} />
						{CONVITE_DUVIDAS.acao}
					</a>
				</aside>
			</main>
		</>
	)
}
```

- [ ] **Step 6: Rodar a sonda e vê-la passar**

```bash
cd packages/site
bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/faq.js --viewport 1440x900
```

Esperado: `"total": 10`, `"respostasOcultas": 0`, `"sanfonas": 0`, `"navAtiva": "Dúvidas"`,
`numeros` de `"01"` a `"10"` e os dez títulos preenchidos.

- [ ] **Step 7: Confirmar que a página passou a rolar**

```bash
bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/rolagem.js --viewport 1440x900
```

Esperado: `"rola": true`, `"inalcancavel": 0` e `"htmlOverflowY": "visible"`. Se
`inalcancavel` for maior que zero, sobrou conteúdo fora do alcance e a Task 2 não pegou.

- [ ] **Step 8: Confirmar que o conteúdo existe sem JavaScript**

```bash
bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/faq.js --viewport 1440x900 --sem-js
```

Esperado: os mesmos `"total": 10` e `"respostasOcultas": 0`. É o critério de aceite da §14
sobre respostas visíveis sem clique — e prova que a página não depende de hidratação.

- [ ] **Step 9: Verificar tipos e lint**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:tsc && bun run lint
```

Esperado: sem erro; Biome imprime `No fixes applied.`

- [ ] **Step 10: Commit**

```bash
git add packages/site/styles/duvidas.css packages/site/app/globals.css \
        "packages/site/app/(marketing)/duvidas/page.tsx" packages/site/scripts/probes/faq.js
git commit -m "feat(site): build the FAQ page

Ten questions as an editorial list: number, question, answer, divided by a rule.
No repeated white cards and no accordion -- hiding an answer behind a click
charges a gesture from someone who only wants to know whether they need a down
payment, and the spec forbids it.

Page CSS moves to styles/duvidas.css. globals.css was at 716 lines before these
two pages added another 400."
```

---

### Task 5: Responsividade e alvos de toque

**Files:**
- Create: `packages/site/scripts/probes/horizontal.js`
- Create: `packages/site/scripts/probes/alvos.js`
- Modify: `packages/site/styles/duvidas.css` (só se a medição acusar)

- [ ] **Step 1: Escrever a sonda de rolagem horizontal**

Criar `packages/site/scripts/probes/horizontal.js`:

```js
/** Nenhuma largura pode estourar a janela. Se estourar, dizer qual elemento. */
;(() => {
	const doc = document.documentElement
	const limite = doc.clientWidth + 1
	const estouros = [...document.querySelectorAll('body *')]
		.map((el) => ({ el, r: el.getBoundingClientRect() }))
		.filter(({ r }) => r.width > 0 && (r.right > limite || r.left < -1))
		.slice(0, 5)
		.map(({ el, r }) => ({
			tag: el.tagName.toLowerCase(),
			classe: String(el.className || '').slice(0, 60),
			esquerda: Math.round(r.left),
			direita: Math.round(r.right),
		}))
	return {
		viewport: `${innerWidth}x${innerHeight}`,
		larguraDocumento: doc.scrollWidth,
		larguraJanela: doc.clientWidth,
		rolaHorizontal: doc.scrollWidth > limite,
		estouros,
	}
})()
```

- [ ] **Step 2: Escrever a sonda de alvos de toque**

Criar `packages/site/scripts/probes/alvos.js`:

```js
/**
 * Alvos interativos abaixo de 48x48, dentro do <main>.
 *
 * O escopo é o <main> de propósito: os links da barra hoje não têm min-height e isso é
 * dívida anterior a estas páginas. Medir a barra aqui daria vermelho permanente e
 * ensinaria a ignorar a sonda.
 */
;(() => {
	const alvos = [...document.querySelectorAll('main a[href], main button')]
	const pequenos = alvos
		.map((el) => ({ el, r: el.getBoundingClientRect() }))
		.filter(({ r }) => r.width > 0 && r.height > 0 && (r.width < 48 || r.height < 48))
		.map(({ el, r }) => ({
			texto: el.textContent.trim().slice(0, 40),
			largura: Math.round(r.width),
			altura: Math.round(r.height),
		}))
	return { total: alvos.length, pequenos }
})()
```

- [ ] **Step 3: Medir os cinco viewports obrigatórios**

Os viewports são os da §8 da spec.

```bash
cd packages/site
for vp in 360x800 390x844 768x1024 1024x768 1440x900; do
  echo "== $vp"
  bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/horizontal.js --viewport "$vp"
done
```

Esperado: `"rolaHorizontal": false` e `"estouros": []` nos cinco. Se algum acusar, o campo
`estouros` nomeia a classe culpada — corrigir em `styles/duvidas.css` e medir de novo antes
de seguir.

- [ ] **Step 4: Medir os alvos de toque**

```bash
for vp in 360x800 1440x900; do
  echo "== $vp"
  bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/alvos.js --viewport "$vp"
done
```

Esperado: `"pequenos": []` nos dois. O `.btn` está em 54px e o `.voltar` em 48px, então a
lista deve vir vazia; se não vier, ela diz o texto e as medidas do alvo.

- [ ] **Step 5: Conferir a lista nos dois estados de movimento**

```bash
bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/faq.js --viewport 1440x900 --movimento reduce
bun scripts/medir.mjs --url http://localhost:3000/duvidas --probe scripts/probes/faq.js --viewport 1440x900 --movimento no-preference
```

Esperado: `"respostasOcultas": 0` nos dois. Testar os dois estados é regra do projeto: a
máquina de quem desenvolve pode estar em qualquer um, e o bug se disfarça de "ainda não
implementei".

- [ ] **Step 6: Build de produção**

```bash
cd /c/Users/detup/Desktop/dw-aprova
bun x nx run site:build
```

Esperado: build concluído, com `/duvidas` listada como rota estática. Se ela aparecer como
dinâmica, algo puxou runtime para a página — investigar antes de commitar.

- [ ] **Step 7: Commit**

```bash
git add packages/site/scripts/probes packages/site/styles/duvidas.css
git commit -m "feat(site): verify the FAQ across the five required viewports

Probes for horizontal overflow and for touch targets under 48px, run at 360x800,
390x844, 768x1024, 1024x768 and 1440x900, and with reduced motion both on and
off. The target probe is scoped to <main>: the bar's nav links have no min-height
and that is debt older than this page, so measuring it here would go permanently
red and teach everyone to ignore the probe."
```

---

## Verificação final da branch

- [ ] `bun x nx run site:tsc` sem erro
- [ ] `bun run lint` imprimindo `No fixes applied.`
- [ ] `bun x nx run site:build` concluído
- [ ] `/` continua sem rolar em 1440×900 e 1920×1080
- [ ] `/duvidas`, `/como-funciona` e `/colaboradores` rolam em 1440×900
- [ ] `/duvidas` com dez itens, nenhuma resposta oculta, nenhuma sanfona
- [ ] o mesmo com `--sem-js`
- [ ] sem rolagem horizontal nos cinco viewports
- [ ] nenhum alvo abaixo de 48×48 dentro do `<main>`
- [ ] `Dúvidas` marcada com `aria-current="page"`

## Um item da spec que este plano deixa de fora

A §7 permite que os itens apareçam em pequenos grupos conforme entram na viewport, com até
50ms entre pergunta e resposta. Fica de fora: isso pede `IntersectionObserver`, e a §13 da
mesma spec manda evitar JavaScript no FAQ e manter a página majoritariamente como Server
Component. Como a §7 diz "podem" e a §13 diz "evitar", a leitura é que a entrada escalonada é
opcional e o custo em JavaScript não é. O cabeçalho, esse sim, entra animado — é CSS puro.

## Critérios da §14 que este plano não fecha

Ficam registrados porque são da DW, não do código:

- validação das dez respostas pela DW
- confirmação de que o atendimento inicial é gratuito
- número real de WhatsApp
- Lighthouse mobile acima de 90 — exige medição em rede simulada, fora do arnês

Enquanto a validação não vier, `NEXT_PUBLIC_INDEXAR` continua desligado.
