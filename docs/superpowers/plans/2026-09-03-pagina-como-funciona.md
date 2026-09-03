# Página `/como-funciona` — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o placeholder de `/como-funciona` por três blocos escritos, montados a partir de dado, com os guardrails de conteúdo da spec virando teste automatizado.

**Architecture:** O texto vive em `lib/conteudo.ts` como um export `COMO_FUNCIONA`, junto do resto do conteúdo da landing e sob a mesma convenção de marcador `DEMO`. A página monta os três blocos dentro do `PaginaSimples`, que já entrega o "Voltar" e a chamada de WhatsApp. Nenhum componente novo. O pacote `site` ganha seu primeiro alvo `test`, que o CI já coleta.

**Tech Stack:** Next 16 (App Router, rotas estáticas), React 19, Tailwind 4 via `globals.css`, `bun test`, Biome, nx.

**Spec:** `docs/superpowers/specs/2026-09-03-pagina-como-funciona-design.md`

## Global Constraints

- Nenhum valor em reais nesta página. A regra da landing é parcela mensal estimada e nada mais, e esta rota não mostra empreendimento.
- Nenhuma construtora nomeada e nenhuma logo. Nem BSN, nem Aurora.
- Nenhuma promessa de aprovação de crédito. Quem aprova é a Caixa, e o texto tem que dizer isso.
- Conteúdo em português, estrutura (nome de arquivo, chave, tag) em inglês.
- Piso de 14px de fonte, como no resto da landing.
- Tudo dentro de `packages/site/`.
- Tabulação, aspas simples e ponto e vírgula ausente: o Biome do repo formata assim. Rode `bun x biome check --write` antes de commitar se estiver em dúvida.
- A rota tem que continuar estática (`○ (Static)`) e continuar enviando `noindex` enquanto `NEXT_PUBLIC_INDEXAR` não estiver ligada.

## Desvio deliberado da spec

A spec manda verificar a página com `curl ... | grep aprovad` esperando zero ocorrências. **Isso está errado e o plano não segue.**

O texto correto tem que dizer "Quem aprova é a Caixa" — é justamente a frase que impede a página de prometer aprovação. Um grep por `aprovad` derrubaria a proteção junto com o problema.

O que o plano verifica no lugar, na Task 2: nenhuma ocorrência de `aprovamos`, `garantimos`, `aprovação garantida` ou `nome limpo`, e a presença obrigatória de uma frase dizendo que quem aprova é a Caixa. Isso é o que a spec queria dizer.

---

### Task 1: Alvo de teste e o módulo de conteúdo

**Files:**
- Modify: `packages/site/project.json`
- Create: `packages/site/lib/conteudo.test.ts`
- Modify: `packages/site/lib/conteudo.ts` (append ao fim, antes de `formatarReais`)

**Interfaces:**
- Consumes: nada.
- Produces: `COMO_FUNCIONA`, importável de `@/lib/conteudo`. Ele é declarado `as const`, então
  o tipo inferido é readonly e as chaves são estas:
  ```ts
  {
    readonly vendemos: readonly string[]
    readonly atendimento: readonly { readonly titulo: string; readonly detalhe: string }[]
    readonly correspondente: string
    readonly passos: readonly { readonly titulo: string; readonly detalhe: string }[]
  }
  ```
  `as const` é a convenção do arquivo (`FRASES`, `NAVEGACAO` e `CREDENCIAIS` já são assim).
  Só leitura basta: nada muda esse conteúdo em runtime. A Task 3 monta a página a partir
  dele, e a Task 2 testa o conteúdo dele.

- [ ] **Step 1: Dar ao pacote `site` um alvo `test`**

Em `packages/site/project.json`, dentro de `targets`, acrescente depois de `tsc`:

```json
"test": {
	"executor": "nx:run-commands",
	"cache": true,
	"inputs": ["{projectRoot}/lib/**/*", "{projectRoot}/components/**/*", "{projectRoot}/app/**/*"],
	"options": { "command": "bun test", "cwd": "packages/site" }
}
```

Não crie `bunfig.toml` no `site`. O `bunfig.toml` do `api` existe só para o `preload` do setup de banco, e aqui não há banco.

- [ ] **Step 2: Escrever o teste que falha**

Crie `packages/site/lib/conteudo.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { COMO_FUNCIONA } from './conteudo'

describe('COMO_FUNCIONA', () => {
	it('abre explicando o que a DW vende', () => {
		expect(COMO_FUNCIONA.vendemos.length).toBeGreaterThan(0)
		expect(COMO_FUNCIONA.vendemos.join(' ')).toContain('Minha Casa Minha Vida')
	})

	it('lista as quatro formas de atendimento', () => {
		expect(COMO_FUNCIONA.atendimento).toHaveLength(4)
		for (const forma of COMO_FUNCIONA.atendimento) {
			expect(forma.titulo.length).toBeGreaterThan(0)
			expect(forma.detalhe.length).toBeGreaterThan(0)
		}
	})

	it('fecha o bloco de atendimento nomeando o correspondente', () => {
		expect(COMO_FUNCIONA.correspondente).toContain('correspondente')
	})

	it('tem exatamente três passos, na ordem análise, escolha, assinatura', () => {
		expect(COMO_FUNCIONA.passos).toHaveLength(3)
		expect(COMO_FUNCIONA.passos[2].titulo).toContain('Assinar')
	})
})
```

- [ ] **Step 3: Rodar o teste e ver falhar**

Run: `cd packages/site && bun test lib/conteudo.test.ts`
Expected: FAIL. O erro é de importação, algo como `Export named 'COMO_FUNCIONA' not found in module`.

- [ ] **Step 4: Escrever o conteúdo**

Em `packages/site/lib/conteudo.ts`, acrescente antes de `formatarReais`:

```ts
/**
 * Conteúdo de `/como-funciona`.
 *
 * DEMO no `correspondente`: a página afirma credenciamento regulado (Res. CMN 4.935) e a
 * DW ainda não comprovou o contrato. Ver pendência 12. Se o contrato for de um parceiro e
 * não da DW, a frase muda para "trabalhamos com um correspondente" e o passo 1 muda junto.
 *
 * Os detalhes de `atendimento` estão propositalmente sem número: raio do corretor, dias de
 * plantão, endereço e janela do WhatsApp são a pendência 13. Nenhuma frase aqui promete
 * horário que a DW não confirmou.
 */
export const COMO_FUNCIONA = {
	vendemos: [
		'A DW vende apartamentos do Minha Casa Minha Vida em João Pessoa e região.',
		'Os apartamentos são de construtoras parceiras. Quem levanta a obra e entrega a chave é a construtora. Quem acompanha você, do primeiro contato até a assinatura, é a DW.',
	],
	atendimento: [
		{
			titulo: 'O corretor vai até você',
			detalhe: 'Ele atende onde for combinado, sem você precisar tirar o dia para isso.',
		},
		{
			titulo: 'Plantão nos empreendimentos',
			detalhe: 'Há corretor no local, para quem prefere ver o apartamento antes de conversar.',
		},
		{
			titulo: 'Escritório',
			detalhe: 'Se preferir vir até nós, o endereço está no rodapé.',
		},
		{
			titulo: 'WhatsApp',
			detalhe: 'Dá para começar por mensagem e decidir depois, sem compromisso.',
		},
	],
	correspondente:
		'Além do corretor, a DW é correspondente da Caixa. Na prática, a papelada do seu financiamento é montada e encaminhada aqui mesmo, sem passar por terceiro.',
	passos: [
		{
			titulo: 'Ver se o seu nome passa',
			detalhe:
				'O corretor reúne seus documentos e a DW encaminha para a Caixa analisar. Quem aprova é a Caixa, e a análise dela é que diz quanto você pode financiar.',
		},
		{
			titulo: 'Escolher o apartamento',
			detalhe:
				'Com esse limite em mãos, o corretor mostra o que cabe nele entre os empreendimentos das construtoras parceiras.',
		},
		{
			titulo: 'Assinar na Caixa',
			detalhe: 'A DW acompanha a assinatura do contrato e o que vem depois dela, até a chave.',
		},
	],
} as const
```

- [ ] **Step 5: Rodar o teste e ver passar**

Run: `cd packages/site && bun test lib/conteudo.test.ts`
Expected: PASS, 4 testes.

- [ ] **Step 6: Conferir os tipos**

Run: `cd packages/site && bun x tsc --noEmit`
Expected: sem saída.

- [ ] **Step 7: Commitar**

```bash
git add packages/site/project.json packages/site/lib/conteudo.ts packages/site/lib/conteudo.test.ts
git commit -m "feat(site): write the como-funciona content as data"
```

---

### Task 2: Os guardrails de conteúdo viram teste

**Files:**
- Modify: `packages/site/lib/conteudo.test.ts`

**Interfaces:**
- Consumes: `COMO_FUNCIONA` da Task 1.
- Produces: nada que outra task use. Este é o teste que impede a página de ir ao ar dizendo o que não pode.

- [ ] **Step 1: Escrever os testes que falham**

Acrescente ao fim de `packages/site/lib/conteudo.test.ts`:

```ts
const textoDaPagina = () =>
	[
		...COMO_FUNCIONA.vendemos,
		...COMO_FUNCIONA.atendimento.flatMap((f) => [f.titulo, f.detalhe]),
		COMO_FUNCIONA.correspondente,
		...COMO_FUNCIONA.passos.flatMap((p) => [p.titulo, p.detalhe]),
	].join(' ')

describe('guardrails de /como-funciona', () => {
	it('não mostra valor em reais', () => {
		expect(textoDaPagina()).not.toMatch(/R\$|reais/i)
	})

	it('não nomeia construtora', () => {
		expect(textoDaPagina()).not.toMatch(/BSN|Aurora/i)
	})

	// A spec pedia grep por "aprovad", o que derrubaria "Quem aprova é a Caixa" — a frase
	// que existe justamente para não prometer aprovação. O teste mira nas promessas.
	it('não promete aprovação de crédito', () => {
		expect(textoDaPagina()).not.toMatch(/aprovamos|garantimos|aprovação garantida|nome limpo/i)
	})

	it('diz que quem aprova é a Caixa', () => {
		expect(textoDaPagina()).toMatch(/quem aprova é a Caixa/i)
	})
})
```

- [ ] **Step 2: Rodar e ver o resultado**

Run: `cd packages/site && bun test lib/conteudo.test.ts`
Expected: PASS, 8 testes. O conteúdo da Task 1 já respeita as quatro regras, então este passo é confirmação de que os testes prendem o comportamento certo.

- [ ] **Step 3: Provar que os guardrails mordem**

Edite temporariamente `COMO_FUNCIONA.vendemos[0]` para `'A DW vende apartamentos a partir de R$ 620 por mês.'` e rode o teste de novo.
Expected: FAIL em "não mostra valor em reais". **Desfaça a edição** e rode outra vez para voltar ao verde.

Um teste que nunca falhou não protege nada. Este passo existe para você ver o vermelho.

- [ ] **Step 4: Commitar**

```bash
git add packages/site/lib/conteudo.test.ts
git commit -m "test(site): guard the como-funciona copy against price, brand and approval claims"
```

---

### Task 3: A página monta os três blocos

**Files:**
- Modify: `packages/site/app/(marketing)/como-funciona/page.tsx` (arquivo inteiro)
- Modify: `packages/site/app/globals.css` (na seção `paginas internas`, que já existe)

**Interfaces:**
- Consumes: `COMO_FUNCIONA` da Task 1, `PaginaSimples` de `@/components/PaginaSimples`.
- Produces: a rota renderizada. Nada importa dela.

- [ ] **Step 1: Reescrever a página**

Substitua o conteúdo de `packages/site/app/(marketing)/como-funciona/page.tsx` por:

```tsx
import type { Metadata } from 'next'
import { PaginaSimples } from '@/components/PaginaSimples'
import { COMO_FUNCIONA } from '@/lib/conteudo'

export const metadata: Metadata = {
	title: 'Como funciona — dwimoveisjp',
	description: 'Do CPF à chave: os três passos para sair do aluguel com o Minha Casa Minha Vida.',
}

export default function ComoFunciona() {
	return (
		<PaginaSimples
			titulo="Como funciona"
			convite="Se ficou alguma dúvida, um corretor responde por mensagem, sem compromisso."
		>
			{COMO_FUNCIONA.vendemos.map((paragrafo) => (
				<p key={paragrafo}>{paragrafo}</p>
			))}

			<h2>Perto de você</h2>
			<ul className="atendimento">
				{COMO_FUNCIONA.atendimento.map((forma) => (
					<li key={forma.titulo}>
						<strong>{forma.titulo}</strong>
						{forma.detalhe}
					</li>
				))}
			</ul>
			<p>{COMO_FUNCIONA.correspondente}</p>

			<h2>Os três passos</h2>
			<ol className="passos">
				{COMO_FUNCIONA.passos.map((passo) => (
					<li key={passo.titulo}>
						<strong>{passo.titulo}</strong>
						{passo.detalhe}
					</li>
				))}
			</ol>
		</PaginaSimples>
	)
}
```

O `convite` mudou de propósito. O texto antigo pedia desculpa por a página não estar pronta, e a página agora está.

- [ ] **Step 2: Estilar as duas listas**

Em `packages/site/app/globals.css`, na seção `/* ---------------- paginas internas ---------------- */`, acrescente:

```css
	.folha h2 {
		font-size: var(--text-secao);
		color: var(--color-navy);
		margin: 2.5rem 0 1rem;
	}

	.folha .atendimento,
	.folha .passos {
		display: grid;
		gap: 1rem;
		padding: 0;
		margin: 0 0 1.5rem;
	}

	.folha .atendimento {
		list-style: none;
	}

	.folha .passos {
		list-style: decimal;
		padding-left: 1.5rem;
	}

	.folha .atendimento li,
	.folha .passos li {
		color: var(--color-ink-soft);
	}

	.folha .atendimento strong,
	.folha .passos strong {
		display: block;
		color: var(--color-ink);
	}
```

`display: block` no `strong` é o que separa título de detalhe sem precisar de outro elemento.

- [ ] **Step 3: Ver a página no navegador**

Run: `cd packages/site && bun run dev`
Abra `http://localhost:3000/como-funciona`.
Expected: dois parágrafos de abertura, o título "Perto de você" com quatro itens, a frase do correspondente, o título "Os três passos" com uma lista numerada de 1 a 3, e o botão de WhatsApp no fim.

- [ ] **Step 4: Conferir em 390px**

No devtools, largura 390px.
Expected: os quatro itens e os três passos cabem sem quebrar palavra ao meio, e nenhum texto fica abaixo de 14px.

- [ ] **Step 5: Rodar tipos e lint**

Run: `cd packages/site && bun x tsc --noEmit && cd ../.. && bun x biome check --diagnostic-level=error .`
Expected: sem erro.

- [ ] **Step 6: Commitar**

```bash
git add "packages/site/app/(marketing)/como-funciona/page.tsx" packages/site/app/globals.css
git commit -m "feat(site): build the como-funciona page from its content module"
```

---

### Task 4: Verificação e as pendências novas

**Files:**
- Modify: `docs/pendencias-dw-landing.md`

**Interfaces:**
- Consumes: a página da Task 3.
- Produces: o documento que vai para a DW, com os dois itens que faltam.

- [ ] **Step 1: Buildar e confirmar que a rota continua estática**

Run: `cd packages/site && bun run build`
Expected: na tabela de rotas, `○ /como-funciona`. Se aparecer `ƒ` (dinâmica), pare: alguma coisa introduziu runtime na página, e o plano não previu isso.

- [ ] **Step 2: Confirmar o `noindex` no HTML gerado**

Run: `cd packages/site && grep -o 'name="robots" content="[^"]*"' .next/server/app/como-funciona.html | head -1`
Expected: `name="robots" content="noindex, nofollow, nocache"`

- [ ] **Step 3: Rodar a verificação inteira do monorepo**

Run: `cd ../.. && bun x nx run-many -t tsc && bun x nx run-many -t test --exclude=e2e`
Expected: passa, e o alvo `site:test` aparece na lista. É a mesma sequência que o CI roda.

- [ ] **Step 4: Escrever as duas pendências**

Em `docs/pendencias-dw-landing.md`, acrescente antes da seção `## Resumo`:

```markdown
## 🔴 12. Comprovação do correspondente Caixa

**Hoje na página:** `/como-funciona` afirma que a DW é correspondente da Caixa.

Correspondente bancário é credenciamento formal sob a Resolução CMN 4.935, não jeito de
falar. A afirmação é o que sustenta o argumento de que a DW instrui o financiamento sem
terceirizar o cliente, e é do mesmo peso do CRECI: dita sem contrato, é afirmação falsa de
credenciamento.

**Precisamos:** o contrato de correspondente com a Caixa, e sob qual CNPJ ele está.

Se o contrato for de um parceiro e não da DW, o texto muda de "somos correspondente" para
"trabalhamos com um correspondente", e o primeiro dos três passos muda junto.

## 🟡 13. Dados das quatro formas de atendimento

**Hoje na página:** `/como-funciona` diz que há corretor que vai até o cliente, plantão nos
empreendimentos, escritório e WhatsApp. Nenhum dos quatro tem número.

**Precisamos:**

- Até onde o corretor se desloca
- Em quais empreendimentos há plantão, e em que dias
- Endereço e horário do escritório, que é o mesmo dado do item 7
- A janela real de atendimento do WhatsApp, incluindo fim de semana
```

E acrescente as duas linhas ao fim da tabela do `## Resumo`:

```markdown
| 12 | Contrato de correspondente Caixa | 🔴 conformidade |
| 13 | Dados das quatro formas de atendimento | 🟡 |
```

- [ ] **Step 5: Commitar**

```bash
git add docs/pendencias-dw-landing.md
git commit -m "docs: add the correspondente and coverage items DW still owes"
```

---

## Definição de pronto

- `/como-funciona` renderiza os três blocos a partir de `COMO_FUNCIONA`, sem texto solto no componente
- A chamada final não pede mais desculpa por página incompleta
- Nenhuma construtora nomeada, nenhum valor em reais, nenhuma promessa de aprovação, e os quatro testes de guardrail provam isso
- `site:test` existe e o CI o coleta
- A rota sai como `○ (Static)` e continua com `noindex`
- As pendências 12 e 13 estão no documento que vai para a DW

## Fora de escopo

- Componentes visuais novos (`Passos`, `Cobertura`). Se o Pablo desenhar essas seções no `.pen`, vira spec própria.
- Faixa de logos de parceiras, que é assunto da dobra
- Política de privacidade, que segue sendo a pendência 9
- Qualquer mudança na navegação: continuam quatro rotas
