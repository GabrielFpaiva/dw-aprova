# Task 31 — acompanhamento, push e segunda leva no app: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Neste repo a execução é o pipeline de cinco agentes** (ver "Pipeline" no fim): o implementador toma as tasks
> na ordem, uma PR por letra (A–G); o revisor, o aprovador, o de testes e o de comunicação trabalham em cima das PRs.

**Goal:** ligar as abas "Minha compra" e "Perfil" do app, mostrar a compra com o corretor e a linha do tempo, deixar
o cliente enviar a segunda leva e reenviar o devolvido, e registrar o aparelho para o push de visita (Android,
desligado até o Firebase).

**Architecture:** a API ganha leituras do app (negociação com corretor e data, último interesse aberto, dados do
cliente), o encerramento da sessão e as rotas `/meus-documentos` (lista, envio e confirmação) em cima da regra das
levas que o Hub já usa. O app ganha as rotas `/minha-compra`, `/minha-compra/documentos` e `/perfil`, fora da guarda
da jornada, com as telas puras medidas pela régua contra o `design/dw-aprova-e-hub.pen`. O push é um módulo do app
atrás de uma flag de build, com o plugin nativo carregado só quando ligado.

**Tech Stack:** Bun, Hono, Drizzle, Postgres (5437), zod 4 na API; Vite, React 19.2.8, TanStack Router e Query,
Tailwind 4, Storybook 10, Playwright, Capacitor 8 (Android) e `@capacitor/push-notifications` no app.

**Spec:** `docs/superpowers/specs/2026-10-19-task-31-acompanhamento-push-segunda-leva-design.md`

## Global Constraints

- Testes da API **só de dentro de `packages/api`** (`bun test`), com o Postgres na 5437. Nunca `bun run test` da raiz:
  o `.env` da raiz é o banco remoto.
- Toda bateria que usa o 5437 (API e e2e do app) toma a trava: `until mkdir /tmp/dw-aprova-5437.lock 2>/dev/null; do
  sleep 5; done; trap 'rmdir /tmp/dw-aprova-5437.lock' EXIT` no mesmo comando. O `bun run test:e2e` do app já a toma.
- Commits em inglês, sem `Co-Authored-By`, sem `Claude-Session:`, sem rodapé de atribuição na PR. O último commit de
  cada push tem autor e committer `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`.
- Toda PR passa pelo `.claude/skills/revisar-pr/SKILL.md` antes de abrir e antes de cada push que muda código.
  **Nunca escrever "@codex"** em PR, comentário ou commit.
- Import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime
  para design:paramtypes`. `biome check --write` só nos caminhos tocados.
- Domínio em português, infraestrutura em inglês, todo texto para o usuário em português.
- O app nunca diz "aprovado" para o financiamento (decisão 3). Inconformidade é "Em análise"; conformidade é
  "Análise concluída, falta assinar".
- O motivo da devolução escrito pelo revisor nunca vai ao app.
- Portas da 31: e2e com `APP_E2E_PORTA_BASE=3350` (app 3350, API 3351, Supabase de mentira 3352, leitor do código
  3353), em todos os papéis (a trava do 5437 já serializa os e2e). Dev do app na 3305 (`bun x vite --port 3305`).
  Não usar 3300 (dev da 29), 3310–3343 (e2e da frente 3 e da 29), 3000/3100/3200–3202 (site e percurso).
- Sem migration nesta task. Se uma PR acabar pedindo coluna, ela só mescla depois da migration em produção
  (`bun scripts/release/manual.ts`, ver `CLAUDE.md`).
- O Render publica a `main` sozinho: antes de qualquer merge, `curl -s https://dw-aprova-z2lo.onrender.com/version`.
- A Vercel publica só a `main`. O `APP_DO_CLIENTE_ABERTO` é decisão do Gabriel.
- Divergência da régua se resolve com token, nunca com valor arbitrário do Tailwind (`p-[18px]`).
- Ordem com a task 29, frente 4: as PRs A e B andam já. A PR C (pen) só começa depois de mesclada a PR A da 29. A PR
  E consome o envio de arquivo da PR F da 29 (`src/lib/envio.ts`, `src/ui/EnvioDeArquivo.tsx`); a 31 não cria outro.

## Review Focus

1. **Dois toques em "Enviar" no mesmo documento, ou duas abas.** Uma intenção de envio só, e o segundo pedido recebe a
   mesma URL. Teste na Task 7 (corrida contra o Postgres) e a trava síncrona do `useAcaoUnica` na Task 14.
2. **A negociação encerra entre o envio e a confirmação.** A confirmação recusa com `NEGOCIACAO_NAO_ENCONTRADA` e o
   documento não entra em revisão. Teste na Task 8.
3. **Sair sem rede, ou com a API recusando cada passo.** O app apaga a sessão local e volta à 01 mesmo assim. Teste
   na Task 12.
4. **API à frente do app** (valor novo de `SituacaoNoApp`, `EtapaNegociacao` ou `TipoDocumento`). A linha do tempo
   cai em "Em análise" e o tipo desconhecido em "Documento", nunca tela em branco. Testes nas Tasks 11 e 14.
5. **Push ligado sem o Firebase, ou permissão negada.** Nada quebra: sem a flag nada roda, e o plugin que falha não
   derruba o app. Teste na Task 15.

Também: o corretor sem WhatsApp cadastrado leva ao WhatsApp geral da DW (Task 11), e a renda não declarada deixa a
segunda leva vazia, sem erro (Task 5).

## Rulings do plano (decididos aqui, contra ou além da spec)

- **R1.** `POST /clientes/sessao/encerrar` com refresh desconhecido, revogado ou já substituído responde **401
  `SESSAO_INVALIDA`**, e não 204. O `Handler` com `auditoria: 'registra'` exige um evento por execução, e não há
  cliente para auditar quando o token não existe. O `/clientes/sessao/renovar` já responde 401 ao mesmo token, então
  nada novo vaza. O caminho bom responde 200 `{ encerrada: true }`: o `Router` sempre escreve JSON, e 204 não leva
  corpo. Custo se errado: trocar o status de uma rota.
- **R2.** O corretor e a data da negociação vêm de uma leitura própria (`LeituraDaNegociacaoNoApp`), e não do agregado
  `Negociacao`: ele não carrega `updated_at` nem o nome do corretor, e nada no domínio decide com eles. Custo se
  errado: mover dois campos para o agregado.
- **R3.** "Interesse aberto" é o de estado fora de `ESTADOS_TERMINAIS`, o mesmo critério de `findVivosDoCliente`. Nas
  linhas válidas é o mesmo que `encerrado_em` nulo (a entidade amarra os dois). Custo se errado: um filtro.
- **R4.** `GET /cliente` devolve a renda no formato do domínio, `{ tipo, valorMensalCentavos }`. O app formata.
- **R5.** O token do push fica em memória no módulo `Push`, e não no `Cofre`: o plugin o entrega de novo a cada
  início, e o "Sair" remove o da execução atual. Custo se errado: um aparelho que fecha o app antes do registro fica
  na lista até o FCM responder `TOKEN_MORTO`.
- **R6.** O contrato do envio de arquivo da 29 (PR F) que a PR E consome está na Task 14 ("Interfaces"). Se o plano
  da 29 der outros nomes, a PR E segue o da 29 e registra o ruling na PR.
- **R7.** Um `ENVIANDO` do corretor na mesma vaga não é abandonado pelo app: o envio do cliente recebe **409
  `DOCUMENTO_JA_ANEXADO`**. Só o `ENVIANDO` do próprio app é retomado (mesmo arquivo) ou abandonado (outro arquivo).
- **R8.** A PR D depende também da PR B (a linha do tempo conta os documentos que faltam). A tabela da spec dizia A
  e C. As duas são de API e andam já, então não atrasa nada.

## Mapa de arquivos

**API, PR A**
- Create `packages/api/src/negociacao/repositories/{LeituraDaNegociacaoNoApp,MockLeituraDaNegociacaoNoApp,DrizzleLeituraDaNegociacaoNoApp}.ts` e o teste do Drizzle.
- Modify `packages/api/src/negociacao/repositories/index.ts`, `registry.ts`, `usecases/ObterMinhaNegociacao.ts`, `usecases/NegociacaoUsecases.test.ts`.
- Create `packages/api/src/interesse/repositories/{LeituraDoInteresseNoApp,MockLeituraDoInteresseNoApp,DrizzleLeituraDoInteresseNoApp}.ts`, `usecases/ObterMeuInteresse.ts` e os testes.
- Modify `packages/api/src/interesse/repositories/index.ts`, `usecases/index.ts`, `registry.ts`, `handlers/external.ts`.
- Create `packages/api/src/cliente/usecases/ObterMeusDados.ts` e o teste, `cliente/handlers/external.ts`.
- Modify `packages/api/src/cliente/usecases/index.ts`, `cliente/handlers/index.ts`, `cliente/registry.ts`, `src/index.ts`.
- Create `packages/api/src/identificacao/usecases/EncerrarSessao.ts` e o teste.
- Modify `packages/api/src/identificacao/usecases/index.ts`, `registry.ts`, `handlers/external.ts`, `shared/auditoria/acoes.ts`, `shared/http/middlewares/PortaDoApp.http.test.ts`.

**API, PR B**
- Create `packages/api/src/documento/objects/DocumentosNoApp.ts` e o teste.
- Create `packages/api/src/documento/usecases/{abertasDoCliente,ListarMeusDocumentos,IniciarEnvioDaLeva,ConfirmarEnvioDaLeva}.ts`, `MeusDocumentos.test.ts`, `IniciarEnvioDaLeva.corrida.test.ts`.
- Modify `packages/api/src/documento/objects/index.ts`, `objects/HistoricoDoDocumento.ts`, `usecases/index.ts`, `usecases/ListarDocumentosDoCliente.ts`, `registry.ts`, `handlers/external.ts`, `shared/auditoria/acoes.ts`, `shared/notificacao/regras.ts`, `PortaDoApp.http.test.ts`, `shared/notificacao/derivar.test.ts`.

**Pen, PR C**
- Modify `design/dw-aprova-e-hub.pen`; Create `design/telas-app/<id>.png` dos alvos novos.

**App, PRs D–F** (tudo em `packages/app/`, mais o e2e na API)
```
src/api/{tipos.ts,rotasDaApi.ts,rotasDaApi.test.ts,erros.ts,erros.test.ts,sessao.ts,sessao.test.ts}
src/contexto.ts  src/main.tsx
src/lib/{compra.ts,compra.test.ts,corretor.ts,corretor.test.ts,sair.ts,sair.test.ts,documentos.ts,documentos.test.ts,navegacao.ts}
src/push/{push.ts,push.test.ts,lembrete.ts,pluginNativo.ts}
src/ui/{BarraDeBaixo.tsx,BarraDeBaixo.stories.tsx,TelaDeAba.tsx}
src/telas/{MinhaCompra.tsx,MinhaCompra.stories.tsx,Perfil.tsx,Perfil.stories.tsx,MeusDocumentos.tsx,MeusDocumentos.stories.tsx}
src/telas/{Explorar.tsx,Explorar.stories.tsx,ConfirmarInteresse.tsx,ConfirmarInteresse.stories.tsx}
src/rotas/{compra.tsx,arvore.tsx,explorar.tsx,montadas.test.tsx}
fidelity.config.json  README.md  e2e/compra.spec.ts
../api/scripts/{seed-app.ts,app-e2e/dados.ts}
```

---

## PR A — `feat/task-31-a-leituras-do-app`

Worktree `.worktrees/task-31-a`, branch a partir da `origin/main`. Anda já, em paralelo com a 29.

Comando da bateria desta PR, de dentro de `packages/api`:

```bash
until mkdir /tmp/dw-aprova-5437.lock 2>/dev/null; do sleep 5; done; trap 'rmdir /tmp/dw-aprova-5437.lock' EXIT
bun test src/negociacao src/interesse src/cliente src/identificacao src/shared/http src/shared/auditoria
```

### Task 1: `/negociacao` com o corretor e a data

**Files:**
- Create: `packages/api/src/negociacao/repositories/LeituraDaNegociacaoNoApp.ts`
- Create: `packages/api/src/negociacao/repositories/MockLeituraDaNegociacaoNoApp.ts`
- Create: `packages/api/src/negociacao/repositories/DrizzleLeituraDaNegociacaoNoApp.ts`
- Create: `packages/api/src/negociacao/repositories/LeituraDaNegociacaoNoApp.test.ts`
- Modify: `packages/api/src/negociacao/repositories/index.ts`, `packages/api/src/negociacao/registry.ts`
- Modify: `packages/api/src/negociacao/usecases/ObterMinhaNegociacao.ts`
- Test: `packages/api/src/negociacao/usecases/NegociacaoUsecases.test.ts`

**Interfaces:**
- Produces: `GET /negociacao` com `corretor: { primeiroNome: string; whatsapp: string | null } | null` e
  `atualizadoEm: Date | null` a mais. `LeituraDaNegociacaoNoApp.detalhes(negociacaoId, tx?)` →
  `{ atualizadaEm: Date; corretorNome: string; corretorWhatsapp: string | null } | null`.

- [ ] **Step 1: Testes que falham**

`LeituraDaNegociacaoNoApp.test.ts`, contra o Postgres:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import {
	CORRETOR_ID,
	DADOS_DE_CORRETOR,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { DrizzleLeituraDaNegociacaoNoApp } from './DrizzleLeituraDaNegociacaoNoApp'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

describe('DrizzleLeituraDaNegociacaoNoApp', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE)
	})

	it('o nome e o WhatsApp do corretor da negociação, e o updated_at', async () => {
		await db.update(usuario).set(DADOS_DE_CORRETOR).where(eq(usuario.id, CORRETOR_ID))
		const id = await semearNegociacao(UNIDADE)
		const detalhes = await new DrizzleLeituraDaNegociacaoNoApp().detalhes(id)
		expect(detalhes).toMatchObject({
			corretorNome: 'Corretor de Teste',
			corretorWhatsapp: DADOS_DE_CORRETOR.whatsapp,
		})
		expect(detalhes?.atualizadaEm).toBeInstanceOf(Date)
	})

	it('o corretor sem WhatsApp cadastrado: nulo', async () => {
		const id = await semearNegociacao(UNIDADE)
		expect((await new DrizzleLeituraDaNegociacaoNoApp().detalhes(id))?.corretorWhatsapp).toBeNull()
	})

	it('negociação que não existe: nulo', async () => {
		expect(await new DrizzleLeituraDaNegociacaoNoApp().detalhes('8d4f2a61-3c7e-4b95-8a02-000000000000')).toBeNull()
	})
})
```

Em `NegociacaoUsecases.test.ts`, as três chamadas `new ObterMinhaNegociacao(negociacoes, unidades, new
MockEmpreendimentoRepository())` ganham o quarto argumento `new MockLeituraDaNegociacaoNoApp()` (import de
`@negociacao/repositories`). Acrescentar, junto dos testes do app:

```ts
	it('o app lê o primeiro nome e o WhatsApp do corretor, e quando a negociação mudou (task 31)', async () => {
		const leituras = new MockLeituraDaNegociacaoNoApp()
		leituras.definir(negociacaoId, {
			atualizadaEm: new Date('2026-10-18T12:00:00Z'),
			corretorNome: '  Ana Paula Souza ',
			corretorWhatsapp: '83999124477',
		})
		const vista = await new ObterMinhaNegociacao(
			negociacoes,
			unidades,
			new MockEmpreendimentoRepository(),
			leituras,
		).execute({}, { clienteId: CLIENTE })

		expect(vista.corretor).toEqual({ primeiroNome: 'Ana', whatsapp: '83999124477' })
		expect(vista.atualizadoEm).toEqual(new Date('2026-10-18T12:00:00Z'))
		// nada além do combinado: campo novo na resposta quebra este teste (aceite da 31)
		expect(Object.keys(vista).sort()).toEqual([
			'atualizadoEm',
			'bloco',
			'corretor',
			'empreendimentoId',
			'etapa',
			'id',
			'numero',
			'preferenciaAndar',
			'unidadeId',
			'valor',
		])
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/negociacao` (com a trava)
Expected: FAIL — `DrizzleLeituraDaNegociacaoNoApp` e `MockLeituraDaNegociacaoNoApp` não existem.

- [ ] **Step 3: Implementar**

`LeituraDaNegociacaoNoApp.ts`:

```ts
import type { Transaction } from '@shared/types/UnitOfWork'

/** O que a Minha compra mostra da negociação além do agregado (task 31, decisão 2). */
export interface DetalhesDaNegociacaoNoApp {
	atualizadaEm: Date
	corretorNome: string
	/** Só dígitos, com DDD; nulo sem WhatsApp cadastrado. */
	corretorWhatsapp: string | null
}

/**
 * Leitura só do app (plano R2): o agregado `Negociacao` não carrega o `updated_at` nem o nome do corretor, e nenhuma
 * regra decide com eles.
 */
export abstract class LeituraDaNegociacaoNoApp {
	abstract detalhes(negociacaoId: string, tx?: Transaction): Promise<DetalhesDaNegociacaoNoApp | null>
}
```

`MockLeituraDaNegociacaoNoApp.ts`:

```ts
import { type DetalhesDaNegociacaoNoApp, LeituraDaNegociacaoNoApp } from './LeituraDaNegociacaoNoApp'

/** Sem `definir`, o corretor de teste sem WhatsApp: os testes que não falam do corretor não precisam montar nada. */
export class MockLeituraDaNegociacaoNoApp extends LeituraDaNegociacaoNoApp {
	private readonly definidos = new Map<string, DetalhesDaNegociacaoNoApp>()

	definir(negociacaoId: string, detalhes: DetalhesDaNegociacaoNoApp): void {
		this.definidos.set(negociacaoId, detalhes)
	}

	async detalhes(negociacaoId: string): Promise<DetalhesDaNegociacaoNoApp | null> {
		return (
			this.definidos.get(negociacaoId) ?? {
				atualizadaEm: new Date(0),
				corretorNome: 'Corretor de Teste',
				corretorWhatsapp: null,
			}
		)
	}
}
```

`DrizzleLeituraDaNegociacaoNoApp.ts`:

```ts
import { db } from '@shared/db/drizzle'
import { negociacao, usuario } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { eq } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type DetalhesDaNegociacaoNoApp, LeituraDaNegociacaoNoApp } from './LeituraDaNegociacaoNoApp'

@injectable()
export class DrizzleLeituraDaNegociacaoNoApp extends LeituraDaNegociacaoNoApp {
	async detalhes(negociacaoId: string, tx?: Transaction): Promise<DetalhesDaNegociacaoNoApp | null> {
		const [linha] = await (tx ?? db)
			.select({
				atualizadaEm: negociacao.updatedAt,
				corretorNome: usuario.nome,
				corretorWhatsapp: usuario.whatsapp,
			})
			.from(negociacao)
			.innerJoin(usuario, eq(usuario.id, negociacao.corretorId))
			.where(eq(negociacao.id, negociacaoId))
			.limit(1)
		return linha ?? null
	}
}
```

`repositories/index.ts`: exportar os três arquivos. `registry.ts`: `{ token: LeituraDaNegociacaoNoApp, instance:
MockLeituraDaNegociacaoNoApp }` no `mock` e `{ token: LeituraDaNegociacaoNoApp, instance:
DrizzleLeituraDaNegociacaoNoApp }` no `integration` e no `real`.

`ObterMinhaNegociacao.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeituraDaNegociacaoNoApp, NegociacaoRepository } from '@negociacao/repositories'

/** "Ana Paula Souza" → "Ana". O app mostra só o primeiro nome do corretor (task 31, decisão 2). */
export const primeiroNome = (nome: string): string => nome.trim().split(/\s+/)[0] ?? ''
```

No `ObterMinhaNegociacaoOutputSchema`, depois de `valor`:

```ts
	/** O corretor da negociação (task 31, decisão 2): o primeiro nome e o WhatsApp, e nada mais dele. */
	corretor: z.object({ primeiroNome: z.string(), whatsapp: z.string().nullable() }).nullable(),
	/** O `updated_at` da negociação: o "atualizado em" da Minha compra. */
	atualizadoEm: z.date().nullable(),
```

O docstring do schema troca "Sem correspondente, sem corretor, sem id de interesse" por "Sem correspondente e sem id
de interesse. Do corretor, só o primeiro nome e o WhatsApp (task 31, decisão 2)". O construtor ganha `private
readonly leituras: LeituraDaNegociacaoNoApp` como quarto parâmetro, e o `base` do `handle`:

```ts
		const detalhes = await this.leituras.detalhes(negociacao.id.value, ctx.tx)
		const base = {
			id: negociacao.id.value,
			etapa: negociacao.etapa,
			empreendimentoId: negociacao.empreendimentoId?.value ?? null,
			preferenciaAndar: negociacao.preferenciaAndar,
			corretor: detalhes
				? { primeiroNome: primeiroNome(detalhes.corretorNome), whatsapp: detalhes.corretorWhatsapp }
				: null,
			atualizadoEm: detalhes?.atualizadaEm ?? null,
		}
```

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/negociacao` (com a trava)
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/negociacao
git commit -m "feat(api): the client's negotiation read carries the broker's first name, WhatsApp and last update"
```

### Task 2: `GET /interesse`, o interesse aberto mais recente

**Files:**
- Create: `packages/api/src/interesse/repositories/{LeituraDoInteresseNoApp,MockLeituraDoInteresseNoApp,DrizzleLeituraDoInteresseNoApp}.ts`
- Create: `packages/api/src/interesse/repositories/LeituraDoInteresseNoApp.test.ts`
- Create: `packages/api/src/interesse/usecases/ObterMeuInteresse.ts`, `ObterMeuInteresse.test.ts`
- Modify: `packages/api/src/interesse/repositories/index.ts`, `usecases/index.ts`, `registry.ts`, `handlers/external.ts`

**Interfaces:**
- Produces: `GET /interesse` → `{ empreendimentoId: string; empreendimentoNome: string; bairro: string; enviadoEm:
  Date }`, ou 404 `INTERESSE_NAO_ENCONTRADO`.

- [ ] **Step 1: Testes que falham**

`LeituraDoInteresseNoApp.test.ts`:

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { criarCliente, criarEmpreendimento, criarInteresse, TABELAS, truncar } from '@test/support'
import { DrizzleLeituraDoInteresseNoApp } from './DrizzleLeituraDoInteresseNoApp'

const ENDERECO = { logradouro: 'Rua A', numero: '1', bairro: 'Mangabeira', cidade: 'João Pessoa', uf: 'PB', cep: '58055000' }

describe('DrizzleLeituraDoInteresseNoApp', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
	})

	it('o mais recente dos abertos, com o nome e o bairro do prédio', async () => {
		const cliente = await criarCliente()
		const velho = await criarEmpreendimento({ nome: 'Velho' })
		const novo = await criarEmpreendimento({ nome: 'Residencial Jardim Sul', endereco: ENDERECO })
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: null,
			empreendimentoId: velho.id,
			preferenciaAndar: 'TERREO',
			createdAt: new Date('2026-10-01T12:00:00Z'),
		})
		await criarInteresse({
			clienteId: cliente.id,
			unidadeId: null,
			empreendimentoId: novo.id,
			preferenciaAndar: 'ULTIMO',
			createdAt: new Date('2026-10-18T12:00:00Z'),
		})

		expect(await new DrizzleLeituraDoInteresseNoApp().ultimoAberto(cliente.id)).toEqual({
			empreendimentoId: novo.id,
			empreendimentoNome: 'Residencial Jardim Sul',
			bairro: 'Mangabeira',
			enviadoEm: new Date('2026-10-18T12:00:00Z'),
		})
	})

	it('o convertido e o não selecionado não contam (plano R3)', async () => {
		const cliente = await criarCliente()
		const predio = await criarEmpreendimento()
		for (const estado of ['CONVERTIDO', 'NAO_SELECIONADO'] as const)
			await criarInteresse({
				clienteId: cliente.id,
				unidadeId: null,
				empreendimentoId: predio.id,
				preferenciaAndar: 'TERREO',
				estado,
				encerradoEm: new Date(),
			})

		expect(await new DrizzleLeituraDoInteresseNoApp().ultimoAberto(cliente.id)).toBeNull()
	})
})
```

`ObterMeuInteresse.test.ts`:

```ts
import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { MockLeituraDoInteresseNoApp } from '@interesse/repositories'
import { erroDe } from '@test/support/erro'
import { ObterMeuInteresse } from './ObterMeuInteresse'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const INTERESSE = {
	empreendimentoId: '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20',
	empreendimentoNome: 'Residencial Jardim Sul',
	bairro: 'Mangabeira',
	enviadoEm: new Date('2026-10-18T12:00:00Z'),
}

describe('ObterMeuInteresse', () => {
	it('o interesse aberto do próprio cliente', async () => {
		const leitura = new MockLeituraDoInteresseNoApp()
		leitura.definir(CLIENTE, INTERESSE)
		expect(await new ObterMeuInteresse(leitura).execute({}, { clienteId: CLIENTE })).toEqual(INTERESSE)
	})

	it('sem interesse aberto: INTERESSE_NAO_ENCONTRADO', async () => {
		expect(
			await erroDe(new ObterMeuInteresse(new MockLeituraDoInteresseNoApp()).execute({}, { clienteId: CLIENTE })),
		).toMatchObject({ code: 'INTERESSE_NAO_ENCONTRADO' })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(await erroDe(new ObterMeuInteresse(new MockLeituraDoInteresseNoApp()).execute({}, {}))).toMatchObject({
			code: 'NAO_AUTENTICADO',
		})
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/interesse` (com a trava)
Expected: FAIL — os arquivos novos não existem.

- [ ] **Step 3: Implementar**

`LeituraDoInteresseNoApp.ts`:

```ts
import type { Transaction } from '@shared/types/UnitOfWork'

/** O "Interesse enviado em dd/mm" da Minha compra (task 31, decisão 7). */
export interface InteresseNoApp {
	empreendimentoId: string
	empreendimentoNome: string
	bairro: string
	enviadoEm: Date
}

export abstract class LeituraDoInteresseNoApp {
	/** O mais recente fora de `ESTADOS_TERMINAIS` (plano R3), ou nulo. */
	abstract ultimoAberto(clienteId: string, tx?: Transaction): Promise<InteresseNoApp | null>
}
```

`MockLeituraDoInteresseNoApp.ts`:

```ts
import { type InteresseNoApp, LeituraDoInteresseNoApp } from './LeituraDoInteresseNoApp'

export class MockLeituraDoInteresseNoApp extends LeituraDoInteresseNoApp {
	private readonly definidos = new Map<string, InteresseNoApp>()

	definir(clienteId: string, interesse: InteresseNoApp): void {
		this.definidos.set(clienteId, interesse)
	}

	async ultimoAberto(clienteId: string): Promise<InteresseNoApp | null> {
		return this.definidos.get(clienteId) ?? null
	}
}
```

`DrizzleLeituraDoInteresseNoApp.ts`:

```ts
import { ESTADOS_TERMINAIS } from '@interesse/enums'
import { db } from '@shared/db/drizzle'
import { empreendimento, interesse } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { and, desc, eq, notInArray } from 'drizzle-orm'
import { injectable } from 'tsyringe-neo'
import { type InteresseNoApp, LeituraDoInteresseNoApp } from './LeituraDoInteresseNoApp'

const TERMINAIS = [...ESTADOS_TERMINAIS]

@injectable()
export class DrizzleLeituraDoInteresseNoApp extends LeituraDoInteresseNoApp {
	async ultimoAberto(clienteId: string, tx?: Transaction): Promise<InteresseNoApp | null> {
		const [linha] = await (tx ?? db)
			.select({
				empreendimentoId: empreendimento.id,
				empreendimentoNome: empreendimento.nome,
				endereco: empreendimento.endereco,
				enviadoEm: interesse.createdAt,
			})
			.from(interesse)
			.innerJoin(empreendimento, eq(empreendimento.id, interesse.empreendimentoId))
			.where(and(eq(interesse.clienteId, clienteId), notInArray(interesse.estado, TERMINAIS)))
			.orderBy(desc(interesse.createdAt), desc(interesse.id))
			.limit(1)
		if (!linha) return null
		return {
			empreendimentoId: linha.empreendimentoId,
			empreendimentoNome: linha.empreendimentoNome,
			bairro: linha.endereco.bairro,
			enviadoEm: linha.enviadoEm,
		}
	}
}
```

`ObterMeuInteresse.ts`:

```ts
import type { ApplicationErrors } from '@interesse/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { LeituraDoInteresseNoApp } from '@interesse/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterMeuInteresseInputSchema = z.object({})
export const ObterMeuInteresseOutputSchema = z.object({
	empreendimentoId: z.string(),
	empreendimentoNome: z.string(),
	bairro: z.string(),
	enviadoEm: z.date(),
})

/**
 * A Minha compra do cliente sem negociação (task 31, decisão 7): o interesse aberto mais recente. O cliente não
 * aprovado registra interesse e a negociação não começa (regra da 29), então é aqui que ele se vê.
 */
@injectable()
export class ObterMeuInteresse extends Handler<
	typeof ObterMeuInteresseInputSchema,
	typeof ObterMeuInteresseOutputSchema
> {
	readonly name = 'obter_meu_interesse'
	readonly auditoria = 'somente-leitura'
	/** Público no sentido de não exigir conta: quem chega aqui traz o token curto do app. */
	override readonly publico = true
	readonly inputSchema = ObterMeuInteresseInputSchema
	readonly outputSchema = ObterMeuInteresseOutputSchema

	constructor(private readonly leitura: LeituraDoInteresseNoApp) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const interesse = await this.leitura.ultimoAberto(ctx.clienteId, ctx.tx)
		if (!interesse) throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ENCONTRADO')
		return interesse
	}
}
```

`repositories/index.ts` e `usecases/index.ts`: exportar os novos. `registry.ts`: `{ token: ObterMeuInteresse, instance:
ObterMeuInteresse }` na lista `usecases`; `{ token: LeituraDoInteresseNoApp, instance: MockLeituraDoInteresseNoApp }` no
`mock` e o Drizzle no `integration` e no `real`. `handlers/external.ts`:

```ts
	/** Singular, como `/negociacao`: o interesse aberto mais recente do cliente (task 31). Leitura, sem `portaDoApp`. */
	rota.get('/interesse', ObterMeuInteresse, { erros: { INTERESSE_NAO_ENCONTRADO: 404 } })
```

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/interesse` (com a trava)
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/interesse
git commit -m "feat(api): GET /interesse returns the client's latest open interest"
```

### Task 3: `GET /cliente`, os dados do Perfil

**Files:**
- Create: `packages/api/src/cliente/usecases/ObterMeusDados.ts`, `ObterMeusDados.test.ts`
- Create: `packages/api/src/cliente/handlers/external.ts`
- Modify: `packages/api/src/cliente/usecases/index.ts`, `cliente/handlers/index.ts`, `cliente/registry.ts`, `packages/api/src/index.ts`

**Interfaces:**
- Produces: `GET /cliente` → `{ nome: string | null; cpfMascarado: string; email: string | null; telefone: string |
  null; renda: { tipo: 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL'; valorMensalCentavos: number | null } | null }`,
  ou 404 `CLIENTE_NAO_ENCONTRADO`.

- [ ] **Step 1: Teste que falha**

`ObterMeusDados.test.ts`:

```ts
import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { erroDe } from '@test/support/erro'
import { ObterMeusDados } from './ObterMeusDados'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'

async function comCliente() {
	const clientes = new MockClienteRepository()
	await clientes.save(
		Cliente.restore({
			id: CLIENTE,
			cpf: '52998224725',
			nome: 'Maria de Souza',
			email: 'maria@exemplo.com',
			telefone: null,
			corretorId: null,
			renda: { tipo: TipoRenda.INFORMAL, valorMensalCentavos: 240000 },
		}),
	)
	return clientes
}

describe('ObterMeusDados', () => {
	it('os dados do próprio cliente, com o CPF mascarado', async () => {
		const saida = await new ObterMeusDados(await comCliente()).execute({}, { clienteId: CLIENTE })
		expect(saida).toEqual({
			nome: 'Maria de Souza',
			cpfMascarado: '***.982.247-**',
			email: 'maria@exemplo.com',
			telefone: null,
			renda: { tipo: TipoRenda.INFORMAL, valorMensalCentavos: 240000 },
		})
		// o CPF inteiro nunca volta, em campo nenhum
		expect(JSON.stringify(saida)).not.toContain('52998224725')
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(await erroDe(new ObterMeusDados(await comCliente()).execute({}, {}))).toMatchObject({
			code: 'NAO_AUTENTICADO',
		})
	})

	it('cliente que não existe: CLIENTE_NAO_ENCONTRADO', async () => {
		expect(
			await erroDe(new ObterMeusDados(new MockClienteRepository()).execute({}, { clienteId: CLIENTE })),
		).toMatchObject({ code: 'CLIENTE_NAO_ENCONTRADO' })
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/cliente/usecases/ObterMeusDados.test.ts`
Expected: FAIL — `ObterMeusDados` não existe.

- [ ] **Step 3: Implementar**

`ObterMeusDados.ts`:

```ts
import { TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterMeusDadosInputSchema = z.object({})
export const ObterMeusDadosOutputSchema = z.object({
	nome: z.string().nullable(),
	cpfMascarado: z.string(),
	email: z.string().nullable(),
	telefone: z.string().nullable(),
	renda: z.object({ tipo: z.enum(TipoRenda), valorMensalCentavos: z.number().nullable() }).nullable(),
})

/** "52998224725" → "***.982.247-**": o Perfil mostra o meio, como o Hub mascara para quem não opera o cliente. */
export const mascararCpf = (cpf: string): string => `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`

/**
 * O Perfil do app (task 31, decisão 6): o que o próprio cliente informou. O CPF sai mascarado; o completo nunca volta
 * (é o dado que identifica a pessoa, e o app não precisa dele depois da entrada).
 */
@injectable()
export class ObterMeusDados extends Handler<typeof ObterMeusDadosInputSchema, typeof ObterMeusDadosOutputSchema> {
	readonly name = 'obter_meus_dados'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ObterMeusDadosInputSchema
	readonly outputSchema = ObterMeusDadosOutputSchema

	constructor(private readonly clientes: ClienteRepository) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const cliente = await this.clientes.findById(ctx.clienteId, ctx.tx)
		if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
		const p = cliente.props()
		return {
			nome: p.nome,
			cpfMascarado: mascararCpf(p.cpf),
			email: p.email,
			telefone: p.telefone,
			renda: p.renda ? { tipo: p.renda.tipo, valorMensalCentavos: p.renda.valorMensalCentavos } : null,
		}
	}
}
```

`cliente/handlers/external.ts`:

```ts
import { ObterMeusDados } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/** A rota que o app do cliente chama (task 31): o Perfil. Singular, distinta do `/clientes` do Hub. */
export const rotasExternas: RouteRegistrar = rota => {
	rota.get('/cliente', ObterMeusDados, { erros: { CLIENTE_NAO_ENCONTRADO: 404 } })
}
```

`cliente/handlers/index.ts`: `export { rotasExternas } from './external'`. `usecases/index.ts`: exportar.
`registry.ts`: `{ token: ObterMeusDados, instance: ObterMeusDados }` na lista `usecases`. `src/index.ts`: importar
`rotasExternas as clienteExterno` de `@cliente/handlers` (junto do `rotasInternas` que já vem de lá) e pôr
`clienteExterno` na lista do `createApp`, ao lado de `clienteInterno`.

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/cliente` (com a trava) e `bun x tsc --noEmit -p .`
Expected: PASS e sem erro de tipo.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/cliente packages/api/src/index.ts
git commit -m "feat(api): GET /cliente returns the client's own profile with a masked CPF"
```

### Task 4: `POST /clientes/sessao/encerrar`

**Files:**
- Create: `packages/api/src/identificacao/usecases/EncerrarSessao.ts`, `EncerrarSessao.test.ts`
- Modify: `packages/api/src/identificacao/usecases/index.ts`, `registry.ts`, `handlers/external.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Test: `packages/api/src/shared/http/middlewares/PortaDoApp.http.test.ts`

**Interfaces:**
- Produces: `POST /clientes/sessao/encerrar { refreshToken }` → 200 `{ encerrada: true }`; refresh desconhecido,
  revogado ou substituído → 401 `SESSAO_INVALIDA` (R1). Atrás de `portaDoApp` e do limite da renovação.

- [ ] **Step 1: Testes que falham**

`EncerrarSessao.test.ts`, no molde do `RenovarSessao.test.ts`:

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { SessaoDoApp } from '@identificacao/entities'
import { INSTANCE_REGISTRY } from '@identificacao/registry'
import { SessaoRepository } from '@identificacao/repositories'
import { SHARED_REGISTRY } from '@shared/registry'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { CLIENTE_ID, eventosDe, semearCliente, TABELAS, TestBed } from '@test/support'
import { EncerrarSessao } from './EncerrarSessao'
import { RenovarSessao } from './RenovarSessao'

const codigoDo = async (p: Promise<unknown>) =>
	((await tryCatchAsync(() => p)).error as { code?: string } | null)?.code

describe('EncerrarSessao', () => {
	let bed: TestBed
	let encerrar: EncerrarSessao
	let renovar: RenovarSessao
	let sessoes: SessaoRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [SHARED_REGISTRY, INSTANCE_REGISTRY], tables: TABELAS })
		encerrar = bed.resolve(EncerrarSessao)
		renovar = bed.resolve(RenovarSessao)
		sessoes = bed.resolve(SessaoRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearCliente()
	})

	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	async function aberta() {
		const { sessao, refreshToken } = SessaoDoApp.abrir(CLIENTE_ID, new Date())
		await sessoes.save(sessao)
		return refreshToken
	}

	it('encerra a sessão daquele refresh, que não renova mais, e audita', async () => {
		const refresh = await aberta()
		expect(await encerrar.execute({ refreshToken: refresh }, {})).toEqual({ encerrada: true })
		expect(await codigoDo(renovar.execute({ refreshToken: refresh }, {}))).toBe('SESSAO_INVALIDA')
		const [evento] = await eventosDe('encerrar_sessao')
		expect(evento?.clienteId).toBe(CLIENTE_ID)
	})

	it('a outra sessão do mesmo cliente (outro aparelho) segue viva', async () => {
		const deste = await aberta()
		const doOutro = await aberta()
		await encerrar.execute({ refreshToken: deste }, {})
		expect((await renovar.execute({ refreshToken: doOutro }, {})).token).toBeString()
	})

	it('refresh desconhecido, ou já encerrado: SESSAO_INVALIDA, sem alarme (R1)', async () => {
		expect(await codigoDo(encerrar.execute({ refreshToken: 'x'.repeat(43) }, {}))).toBe('SESSAO_INVALIDA')
		const refresh = await aberta()
		await encerrar.execute({ refreshToken: refresh }, {})
		expect(await codigoDo(encerrar.execute({ refreshToken: refresh }, {}))).toBe('SESSAO_INVALIDA')
		expect(await eventosDe('renovar_sessao')).toHaveLength(0)
	})
})
```

Em `PortaDoApp.http.test.ts`, acrescentar a `ESCRITAS_DO_APP`:

```ts
	{ caminho: '/clientes/sessao/encerrar', corpo: { refreshToken: 'x'.repeat(43) } },
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao/usecases/EncerrarSessao.test.ts src/shared/http/middlewares/PortaDoApp.http.test.ts` (com a trava)
Expected: FAIL — `EncerrarSessao` não existe; na porta, `/clientes/sessao/encerrar` dá 404 também aberta.

- [ ] **Step 3: Implementar**

`EncerrarSessao.ts`:

```ts
import type { ApplicationErrors } from '@identificacao/errors'
import { hashDe } from '@identificacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoRepository } from '@identificacao/repositories'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const EncerrarSessaoInputSchema = z.object({ refreshToken: z.string().min(20).max(200) })
export const EncerrarSessaoOutputSchema = z.object({ encerrada: z.literal(true) })

/**
 * O "Sair" do Perfil (task 31, decisão 6): revoga **só** a sessão daquele refresh. A do outro aparelho segue.
 *
 * Refresh desconhecido, revogado ou já substituído é `SESSAO_INVALIDA` (plano R1), a mesma resposta do
 * `RenovarSessao` ao mesmo token, e sem o alarme do reuso: quem sai não está roubando nada.
 */
@injectable()
export class EncerrarSessao extends Handler<typeof EncerrarSessaoInputSchema, typeof EncerrarSessaoOutputSchema> {
	readonly name = 'encerrar_sessao'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = EncerrarSessaoInputSchema
	readonly outputSchema = EncerrarSessaoOutputSchema

	constructor(private readonly sessoes: SessaoRepository) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = new Date()
		const encerrou = await this.withTransaction(ctx, async tx => {
			const sessao = await this.sessoes.findByRefreshHashForUpdate(hashDe(input.refreshToken), tx)
			if (!sessao || sessao.foiSubstituida || !sessao.vigente(agora)) return false
			sessao.revogar(agora)
			await this.sessoes.save(sessao, tx)
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: sessao.clienteId,
				clienteId: sessao.clienteId,
				dados: { sessaoId: sessao.id.value },
			})
			return true
		})
		if (!encerrou) throw new BaseError<ApplicationErrors>('SESSAO_INVALIDA')
		return { encerrada: true }
	}
}
```

`acoes.ts`, ao lado de `renovar_sessao`:

```ts
	/** O "Sair" do app (task 31): a sessão daquele refresh foi revogada. */
	encerrar_sessao: z.object({ sessaoId: z.string() }),
```

`usecases/index.ts`: `export * from './EncerrarSessao'`. `registry.ts`: `{ token: EncerrarSessao, instance:
EncerrarSessao }` na lista `usecases`. `handlers/external.ts`, depois da renovação:

```ts
	rota.post('/clientes/sessao/encerrar', EncerrarSessao, {
		middlewares: [portaDoApp, limiteDaRenovacao],
		erros: { SESSAO_INVALIDA: 401 },
	})
```

- [ ] **Step 4: Rodar a bateria da PR**

Run: o comando da bateria da PR A (topo desta seção) e `bun x tsc --noEmit -p .`
Expected: PASS.

- [ ] **Step 5: Commit e PR**

```bash
git add packages/api/src
git commit -m "feat(api): POST /clientes/sessao/encerrar revokes the session of one refresh token"
```

Abrir a PR A depois do `revisar-pr`. Corpo: as quatro leituras/rotas, os rulings R1–R4 e "sem migration".

---

## PR B — `feat/task-31-b-meus-documentos`

Worktree `.worktrees/task-31-b`, branch a partir da `origin/main`. Anda já, em paralelo com a 29 e com a PR A.

Comando da bateria desta PR, de dentro de `packages/api`:

```bash
until mkdir /tmp/dw-aprova-5437.lock 2>/dev/null; do sleep 5; done; trap 'rmdir /tmp/dw-aprova-5437.lock' EXIT
bun test src/documento src/shared/http src/shared/auditoria src/shared/notificacao
```

### Task 5: O que o app mostra dos documentos

**Files:**
- Create: `packages/api/src/documento/objects/DocumentosNoApp.ts`, `DocumentosNoApp.test.ts`
- Modify: `packages/api/src/documento/objects/index.ts`

**Interfaces:**
- Consumes: `montarChecklist` (`objects/Checklist.ts`), `exigencias` (`objects/Exigencias.ts`).
- Produces: `enum SituacaoDoDocumentoNoApp { FALTA, EM_REVISAO, APROVADO, DEVOLVIDO }`; `interface ItemDoApp { tipo:
  TipoDocumento; situacao: SituacaoDoDocumentoNoApp; documentoId: string | null }`; `documentosNoApp({ renda,
  documentos, negociacaoId, abertas }): ItemDoApp[]`; `pendente(item): boolean`.

- [ ] **Step 1: Teste que falha**

`DocumentosNoApp.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { TipoRenda } from '@cliente/enums'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { documentosNoApp, pendente, SituacaoDoDocumentoNoApp } from './DocumentosNoApp'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const NEGOCIACAO = '8d4f2a61-3c7e-4b95-8a02-1e6d9f3c5b84'
const REVISOR = '4e8f1a53-7c2d-4b96-8a10-3f5e9c4d6b71'

const doc = (tipo: TipoDocumento, origem = OrigemDocumento.WHATSAPP, negociacaoId: string | null = NEGOCIACAO) =>
	Documento.criar({
		clienteId: CLIENTE,
		negociacaoId,
		tipo,
		origem,
		nomeArquivo: 'a.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 10,
		anexadoPor: origem === OrigemDocumento.APP ? null : REVISOR,
		tentativa: 1,
	})

describe('documentosNoApp', () => {
	it('renda informal: o extrato da segunda leva falta', () => {
		expect(
			documentosNoApp({ renda: TipoRenda.INFORMAL, documentos: [], negociacaoId: NEGOCIACAO, abertas: new Set() }),
		).toEqual([{ tipo: TipoDocumento.EXTRATO_BANCARIO, situacao: SituacaoDoDocumentoNoApp.FALTA, documentoId: null }])
	})

	it('renda formal, ou não declarada: a segunda leva é vazia, sem erro', () => {
		for (const renda of [TipoRenda.FORMAL, null])
			expect(documentosNoApp({ renda, documentos: [], negociacaoId: NEGOCIACAO, abertas: new Set() })).toEqual([])
	})

	it('o extrato enviado e confirmado fica em revisão; o aprovado, aprovado', () => {
		const extrato = doc(TipoDocumento.EXTRATO_BANCARIO, OrigemDocumento.APP)
		extrato.confirmarEnvio()
		const [item] = documentosNoApp({
			renda: TipoRenda.INFORMAL,
			documentos: [extrato],
			negociacaoId: NEGOCIACAO,
			abertas: new Set(),
		})
		expect(item).toEqual({
			tipo: TipoDocumento.EXTRATO_BANCARIO,
			situacao: SituacaoDoDocumentoNoApp.EM_REVISAO,
			documentoId: extrato.id.value,
		})
		extrato.aprovar(REVISOR)
		expect(
			documentosNoApp({ renda: TipoRenda.INFORMAL, documentos: [extrato], negociacaoId: NEGOCIACAO, abertas: new Set() })[0]
				?.situacao,
		).toBe(SituacaoDoDocumentoNoApp.APROVADO)
	})

	it('o envio começado e não confirmado ainda falta (o cliente tenta de novo)', () => {
		const preso = doc(TipoDocumento.EXTRATO_BANCARIO, OrigemDocumento.APP)
		expect(
			documentosNoApp({ renda: TipoRenda.INFORMAL, documentos: [preso], negociacaoId: NEGOCIACAO, abertas: new Set() }),
		).toEqual([{ tipo: TipoDocumento.EXTRATO_BANCARIO, situacao: SituacaoDoDocumentoNoApp.FALTA, documentoId: null }])
	})

	it('a devolução em aberto da primeira leva aparece; o resto da primeira leva, não', () => {
		const comprovante = doc(TipoDocumento.COMPROVANTE_RESIDENCIA)
		comprovante.confirmarEnvio()
		comprovante.devolver(REVISOR, 'ilegível')
		const rg = doc(TipoDocumento.RG_CPF)
		rg.confirmarEnvio()
		const itens = documentosNoApp({
			renda: TipoRenda.FORMAL,
			documentos: [comprovante, rg],
			negociacaoId: NEGOCIACAO,
			abertas: new Set([comprovante.id.value]),
		})
		expect(itens).toEqual([
			{
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				situacao: SituacaoDoDocumentoNoApp.DEVOLVIDO,
				documentoId: comprovante.id.value,
			},
		])
		expect(itens.every(pendente)).toBe(true)
	})

	it('o reenvio pelo app desta negociação continua na lista, em revisão', () => {
		const devolvido = doc(TipoDocumento.COMPROVANTE_RESIDENCIA)
		devolvido.confirmarEnvio()
		devolvido.devolver(REVISOR, 'vencido')
		const reenvio = doc(TipoDocumento.COMPROVANTE_RESIDENCIA, OrigemDocumento.APP)
		reenvio.confirmarEnvio()
		expect(
			documentosNoApp({
				renda: TipoRenda.FORMAL,
				documentos: [reenvio, devolvido],
				negociacaoId: NEGOCIACAO,
				abertas: new Set(),
			}),
		).toEqual([
			{
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				situacao: SituacaoDoDocumentoNoApp.EM_REVISAO,
				documentoId: reenvio.id.value,
			},
		])
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/documento/objects/DocumentosNoApp.test.ts`
Expected: FAIL — `./DocumentosNoApp` não existe.

- [ ] **Step 3: Implementar**

`DocumentosNoApp.ts`:

```ts
import type { TipoRenda } from '@cliente/enums'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, type TipoDocumento } from '@documento/enums'
import { type ItemDoChecklist, montarChecklist } from './Checklist'
import { exigencias } from './Exigencias'

/** O que o cliente lê de cada vaga no app (task 31). Sem revisor, sem motivo, sem quem anexou. */
export enum SituacaoDoDocumentoNoApp {
	FALTA = 'FALTA',
	EM_REVISAO = 'EM_REVISAO',
	APROVADO = 'APROVADO',
	DEVOLVIDO = 'DEVOLVIDO',
}

export interface ItemDoApp {
	tipo: TipoDocumento
	situacao: SituacaoDoDocumentoNoApp
	/** Nulo quando falta: o envio começado e não confirmado também falta (o cliente tenta de novo). */
	documentoId: string | null
}

const SITUACAO: Partial<Record<SituacaoDocumento, SituacaoDoDocumentoNoApp>> = {
	[SituacaoDocumento.AGUARDANDO_REVISAO]: SituacaoDoDocumentoNoApp.EM_REVISAO,
	[SituacaoDocumento.APROVADO]: SituacaoDoDocumentoNoApp.APROVADO,
	[SituacaoDocumento.DEVOLVIDO]: SituacaoDoDocumentoNoApp.DEVOLVIDO,
}

/**
 * A lista de Meus documentos (spec da 31, "Decididas nesta spec"): as vagas da segunda leva e, da primeira, só a
 * devolução em aberto e o que o próprio app reenviou nesta negociação. As vagas vazias da primeira leva ficam com a
 * entrada (29) e com o corretor. Monta pela mesma regra da B09 (`montarChecklist`), então a vaga que o Hub vê
 * preenchida o app também vê.
 */
export function documentosNoApp(dados: {
	renda: TipoRenda | null
	documentos: readonly Documento[]
	negociacaoId: string
	abertas: ReadonlySet<string>
}): ItemDoApp[] {
	const { renda, documentos, negociacaoId, abertas } = dados
	const vagas = (leva: 'PRIMEIRA' | 'SEGUNDA') => montarChecklist(exigencias(leva, renda), documentos, negociacaoId, abertas)
	const doAppNestaNegociacao = (d: Documento) =>
		d.origem === OrigemDocumento.APP && d.negociacaoId?.value === negociacaoId
	const primeira = vagas('PRIMEIRA').filter(
		v => v.documento && (v.documento.situacao === SituacaoDocumento.DEVOLVIDO || doAppNestaNegociacao(v.documento)),
	)
	return [...primeira, ...vagas('SEGUNDA')].map(paraOApp)
}

function paraOApp(vaga: ItemDoChecklist<Documento>): ItemDoApp {
	const situacao = (vaga.documento && SITUACAO[vaga.documento.situacao]) ?? SituacaoDoDocumentoNoApp.FALTA
	return {
		tipo: vaga.tipo,
		situacao,
		documentoId: vaga.documento && situacao !== SituacaoDoDocumentoNoApp.FALTA ? vaga.documento.id.value : null,
	}
}

/** O que o cliente ainda pode mandar: o que falta e o devolvido. */
export const pendente = (item: ItemDoApp): boolean =>
	item.situacao === SituacaoDoDocumentoNoApp.FALTA || item.situacao === SituacaoDoDocumentoNoApp.DEVOLVIDO
```

`objects/index.ts`: `export * from './DocumentosNoApp'`.

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/documento/objects`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento/objects
git commit -m "feat(api): what the app shows of a client's documents, by the same batch rule as the Hub"
```

### Task 6: `GET /meus-documentos`

**Files:**
- Create: `packages/api/src/documento/usecases/abertasDoCliente.ts`, `ListarMeusDocumentos.ts`, `MeusDocumentos.test.ts`
- Modify: `packages/api/src/documento/usecases/ListarDocumentosDoCliente.ts` (usa `abertasDoCliente`)
- Modify: `packages/api/src/documento/usecases/index.ts`, `registry.ts`, `handlers/external.ts`

**Interfaces:**
- Consumes: `documentosNoApp`, `ItemDoApp` (Task 5).
- Produces: `GET /meus-documentos` → `{ itens: ItemDoApp[] }`, ou 404 `NEGOCIACAO_NAO_ENCONTRADA`.
  `abertasDoCliente(documentos: DocumentoRepository, clienteId: string, doCliente: readonly Documento[], tx?):
  Promise<Set<string>>`.

- [ ] **Step 1: Teste que falha**

`MeusDocumentos.test.ts` (este arquivo cresce nas Tasks 7 e 8):

```ts
import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockDocumentoStorage } from '@shared/storage'
import { truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ListarMeusDocumentos } from './ListarMeusDocumentos'

export const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

export async function montar(renda: TipoRenda | null = TipoRenda.INFORMAL, comNegociacao = true) {
	await truncar(['evento_auditoria', 'notificacao'])
	const documentos = new MockDocumentoRepository()
	const negociacoes = new MockNegociacaoRepository()
	const clientes = new MockClienteRepository()
	const storage = new MockDocumentoStorage()
	await clientes.save(
		Cliente.restore({
			id: CLIENTE,
			cpf: '52998224725',
			nome: null,
			email: null,
			telefone: null,
			corretorId: CORRETOR,
			renda: renda ? { tipo: renda, valorMensalCentavos: null } : null,
		}),
	)
	const negociacao = Negociacao.criar({
		clienteId: CLIENTE,
		unidadeId: '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92',
		corretorId: CORRETOR,
		interesseId: '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d',
		correspondenteId: null,
	})
	if (comNegociacao) await negociacoes.save(negociacao)
	return { documentos, negociacoes, clientes, storage, negociacaoId: negociacao.id.value }
}

describe('GET /meus-documentos', () => {
	let m: Awaited<ReturnType<typeof montar>>
	beforeEach(async () => {
		m = await montar()
	})
	const listar = (ctx: { clienteId?: string } = { clienteId: CLIENTE }) =>
		new ListarMeusDocumentos(m.documentos, m.negociacoes, m.clientes).execute({}, ctx)

	it('a vaga do extrato da negociação ativa', async () => {
		expect(await listar()).toEqual({ itens: [{ tipo: 'EXTRATO_BANCARIO', situacao: 'FALTA', documentoId: null }] })
	})

	it('sem negociação ativa: NEGOCIACAO_NAO_ENCONTRADA', async () => {
		m = await montar(TipoRenda.INFORMAL, false)
		expect(await erroDe(listar())).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
	})

	it('sem token de cliente: NAO_AUTENTICADO', async () => {
		expect(await erroDe(listar({}))).toMatchObject({ code: 'NAO_AUTENTICADO' })
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/documento/usecases/MeusDocumentos.test.ts` (com a trava)
Expected: FAIL — `./ListarMeusDocumentos` não existe.

- [ ] **Step 3: Implementar**

`abertasDoCliente.ts`:

```ts
import type { Documento } from '@documento/entities'
import type { DocumentoRepository } from '@documento/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * As devoluções do cliente que nenhum reenvio fechou, com o recorte do cliente inteiro (as negociações que aparecem
 * nos documentos dele e o onboarding): o mesmo pareamento da fila de correções. Usado pela B09 e pelo app.
 */
export async function abertasDoCliente(
	documentos: DocumentoRepository,
	clienteId: string,
	doCliente: readonly Documento[],
	tx?: Transaction,
): Promise<Set<string>> {
	const negociacaoIds = [...new Set(doCliente.flatMap(d => (d.negociacaoId ? [d.negociacaoId.value] : [])))]
	const abertas = await documentos.findDevolvidosEmAberto(
		{ negociacaoIds, clienteIdsDoOnboarding: [clienteId] },
		{ limite: doCliente.length || 1, offset: 0 },
		tx,
	)
	return new Set(abertas.map(d => d.id.value))
}
```

Em `ListarDocumentosDoCliente.ts`, o bloco `const abertas = new Set((await this.documentos.findDevolvidosEmAberto(...)).map(...))`
vira `const abertas = await abertasDoCliente(this.documentos, cliente.id.value, documentosDoCliente, ctx.tx)`, com o
comentário de cima mantido.

`ListarMeusDocumentos.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { documentosNoApp, SituacaoDoDocumentoNoApp } from '@documento/objects'
import { TipoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { ApplicationErrors as NegociacaoErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { abertasDoCliente } from './abertasDoCliente'

export const ListarMeusDocumentosInputSchema = z.object({})
export const ListarMeusDocumentosOutputSchema = z.object({
	itens: z.array(
		z.object({
			tipo: z.enum(TipoDocumento),
			situacao: z.enum(SituacaoDoDocumentoNoApp),
			documentoId: z.string().nullable(),
		}),
	),
})

/** Meus documentos (task 31, decisão 1): o que o cliente pode fazer na negociação ativa, pela regra de `documentosNoApp`. */
@injectable()
export class ListarMeusDocumentos extends Handler<
	typeof ListarMeusDocumentosInputSchema,
	typeof ListarMeusDocumentosOutputSchema
> {
	readonly name = 'listar_meus_documentos'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = ListarMeusDocumentosInputSchema
	readonly outputSchema = ListarMeusDocumentosOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const clienteId = ctx.clienteId
		const ativa = await this.negociacoes.findAtivaDoCliente(clienteId, ctx.tx)
		if (!ativa) throw new BaseError<NegociacaoErrors>('NEGOCIACAO_NAO_ENCONTRADA')
		const renda = (await this.clientes.findById(clienteId, ctx.tx))?.renda?.tipo ?? null
		const documentos = await this.documentos.findDoCliente(clienteId, ctx.tx)
		const abertas = await abertasDoCliente(this.documentos, clienteId, documentos, ctx.tx)
		return { itens: documentosNoApp({ renda, documentos, negociacaoId: ativa.id.value, abertas }) }
	}
}
```

`usecases/index.ts` e `registry.ts`: o usecase novo. `handlers/external.ts`:

```ts
	/**
	 * `/meus-documentos`, e não `/documentos/meus`: o Hub tem `GET /documentos/:id`, e os dois disputariam o caminho
	 * (o comentário de cima explica por que isso quebra em silêncio). Leitura, sem `portaDoApp`, como `/negociacao`.
	 */
	rota.get('/meus-documentos', ListarMeusDocumentos, { erros: { NEGOCIACAO_NAO_ENCONTRADA: 404 } })
```

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/documento` (com a trava)
Expected: PASS, inclusive os testes da B09 (`Leituras.test.ts`), que agora passam por `abertasDoCliente`.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/documento
git commit -m "feat(api): GET /meus-documentos lists what the client can still send in the active negotiation"
```

### Task 7: `POST /meus-documentos`, o início do envio

**Files:**
- Create: `packages/api/src/documento/usecases/IniciarEnvioDaLeva.ts`, `IniciarEnvioDaLeva.corrida.test.ts`
- Modify: `packages/api/src/documento/usecases/index.ts`, `registry.ts`, `handlers/external.ts`, `shared/auditoria/acoes.ts`
- Test: `packages/api/src/documento/usecases/MeusDocumentos.test.ts`

**Interfaces:**
- Consumes: `documentosNoApp`, `pendente` (Task 5), `abertasDoCliente` (Task 6).
- Produces: `POST /meus-documentos { tipo, nomeArquivo, contentType, tamanhoBytes }` → 201 `{ documentoId, uploadUrl,
  expiresAt }`; 404 `NEGOCIACAO_NAO_ENCONTRADA`, 409 `TIPO_NAO_EXIGIDO`, 409 `DOCUMENTO_JA_ANEXADO` (R7), 422
  `ARQUIVO_ACIMA_DO_LIMITE`.

- [ ] **Step 1: Testes que falham**

Em `MeusDocumentos.test.ts`, um `describe` novo:

```ts
import { TipoDocumento } from '@documento/enums'
import { eventosDe } from '@test/support'
import { IniciarEnvioDaLeva } from './IniciarEnvioDaLeva'

const EXTRATO = {
	tipo: TipoDocumento.EXTRATO_BANCARIO,
	nomeArquivo: 'extrato.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 120_000,
}

describe('POST /meus-documentos', () => {
	let m: Awaited<ReturnType<typeof montar>>
	beforeEach(async () => {
		m = await montar()
	})
	const iniciar = (entrada = EXTRATO) =>
		new IniciarEnvioDaLeva(m.documentos, m.negociacoes, m.clientes, m.storage).execute(entrada, {
			clienteId: CLIENTE,
		})

	it('o extrato pedido: a intenção nasce do app, na negociação, sem quem anexou', async () => {
		const { documentoId, uploadUrl } = await iniciar()
		const doc = await m.documentos.findById(documentoId)
		expect(uploadUrl).toBeString()
		expect(doc?.origem).toBe('APP')
		expect(doc?.anexadoPor).toBeNull()
		expect(doc?.negociacaoId?.value).toBe(m.negociacaoId)
		expect((await eventosDe('iniciar_envio_da_leva'))[0]?.dados).toEqual({
			tipo: 'EXTRATO_BANCARIO',
			situacao: 'ENVIANDO',
			retomada: false,
		})
	})

	it('o mesmo arquivo de novo retoma a mesma intenção; outro arquivo abandona a presa', async () => {
		const primeiro = await iniciar()
		expect((await iniciar()).documentoId).toBe(primeiro.documentoId)
		const outro = await iniciar({ ...EXTRATO, nomeArquivo: 'outro.pdf' })
		expect(outro.documentoId).not.toBe(primeiro.documentoId)
		expect((await m.documentos.findById(primeiro.documentoId))?.situacao).toBe('ABANDONADO')
	})

	it('tipo que a leva não pede: TIPO_NAO_EXIGIDO', async () => {
		m = await montar(TipoRenda.FORMAL)
		expect(await erroDe(iniciar())).toMatchObject({ code: 'TIPO_NAO_EXIGIDO' })
	})

	it('a vaga já preenchida: TIPO_NAO_EXIGIDO', async () => {
		const { documentoId } = await iniciar()
		const doc = await m.documentos.findById(documentoId)
		doc?.confirmarEnvio()
		if (doc) await m.documentos.save(doc)
		expect(await erroDe(iniciar({ ...EXTRATO, nomeArquivo: 'segundo.pdf' }))).toMatchObject({
			code: 'TIPO_NAO_EXIGIDO',
		})
	})

	it('o envio preso do corretor na mesma vaga não é abandonado: DOCUMENTO_JA_ANEXADO (R7)', async () => {
		await m.documentos.save(
			Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: m.negociacaoId,
				tipo: TipoDocumento.EXTRATO_BANCARIO,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'do-corretor.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 10,
				anexadoPor: CORRETOR,
				tentativa: 1,
			}),
		)
		expect(await erroDe(iniciar())).toMatchObject({ code: 'DOCUMENTO_JA_ANEXADO' })
	})

	it('sem negociação ativa: NEGOCIACAO_NAO_ENCONTRADA', async () => {
		m = await montar(TipoRenda.INFORMAL, false)
		expect(await erroDe(iniciar())).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
	})
})
```

(com `Documento` e `OrigemDocumento` importados de `@documento/entities` e `@documento/enums` no topo do arquivo).

`IniciarEnvioDaLeva.corrida.test.ts`, contra o Postgres (Review Focus 1):

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { TipoDocumento } from '@documento/enums'
import { INSTANCE_REGISTRY as DOCUMENTO_REGISTRY } from '@documento/registry'
import { INSTANCE_REGISTRY as NEGOCIACAO_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { cliente, documento } from '@shared/db/drizzle/schema'
import { SHARED_REGISTRY } from '@shared/registry'
import { DocumentoStorage, MockDocumentoStorage } from '@shared/storage'
import {
	CLIENTE_ID,
	semearCliente,
	semearEquipeCompleta,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import type { InjectionToken } from 'tsyringe-neo'
import { IniciarEnvioDaLeva } from './IniciarEnvioDaLeva'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const EXTRATO = {
	tipo: TipoDocumento.EXTRATO_BANCARIO,
	nomeArquivo: 'extrato.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 120_000,
}

/** O Mock não arbitra corrida; quem arbitra é a trava da negociação e o índice único do Postgres. */
describe('IniciarEnvioDaLeva · corrida', () => {
	let testBed: TestBed
	let usecase: IniciarEnvioDaLeva

	beforeAll(async () => {
		testBed = await TestBed.create('integration', {
			registries: [DOCUMENTO_REGISTRY, NEGOCIACAO_REGISTRY, CLIENTE_REGISTRY, SHARED_REGISTRY],
			tables: TABELAS,
		})
		testBed.container.register(DocumentoStorage as unknown as InjectionToken<DocumentoStorage>, {
			useValue: new MockDocumentoStorage(),
		})
		usecase = testBed.resolve(IniciarEnvioDaLeva)
	})

	beforeEach(async () => {
		await testBed.reset()
		await semearEquipeCompleta()
		await semearCliente()
		await db.update(cliente).set({ rendaTipo: 'INFORMAL' }).where(eq(cliente.id, CLIENTE_ID))
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
	})

	afterAll(async () => {
		await testBed.destroy()
	})

	it('dois toques ao mesmo tempo: uma intenção só, e a mesma volta aos dois', async () => {
		const [a, b] = await Promise.all([
			usecase.execute(EXTRATO, { clienteId: CLIENTE_ID }),
			usecase.execute(EXTRATO, { clienteId: CLIENTE_ID }),
		])
		expect(a.documentoId).toBe(b.documentoId)
		expect(await db.select().from(documento).where(eq(documento.clienteId, CLIENTE_ID))).toHaveLength(1)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/documento/usecases/MeusDocumentos.test.ts src/documento/usecases/IniciarEnvioDaLeva.corrida.test.ts` (com a trava)
Expected: FAIL — `./IniciarEnvioDaLeva` não existe.

- [ ] **Step 3: Implementar**

`IniciarEnvioDaLeva.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
import { documentosNoApp, pendente } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { ApplicationErrors as NegociacaoErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { ArquivoDocumentoSchema } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { abertasDoCliente } from './abertasDoCliente'
import { exigirDentroDoLimite } from './exigirDentroDoLimite'

export const IniciarEnvioDaLevaInputSchema = ArquivoDocumentoSchema.extend({ tipo: z.enum(TipoDocumento) })
export const IniciarEnvioDaLevaOutputSchema = z.object({
	documentoId: z.string(),
	uploadUrl: z.string(),
	expiresAt: z.date(),
})

type Entrada = z.infer<typeof IniciarEnvioDaLevaInputSchema>
const mesmoArquivo = (d: Documento, e: Entrada) =>
	d.nomeArquivo === e.nomeArquivo && d.contentType === e.contentType && d.tamanhoBytes === e.tamanhoBytes

/**
 * Primeiro passo do envio da segunda leva, ou do reenvio do devolvido, pelo app (task 31, decisão 1). O mesmo molde
 * do `IniciarAnexo`: a linha nasce em `ENVIANDO` e a URL assinada sai fora da transação.
 *
 * A negociação é travada antes de ler as vagas: dois toques ao mesmo tempo esperam um pelo outro, e o segundo
 * encontra a intenção do primeiro (Review Focus 1). A ordem negociação → documento é a do `IniciarAnexo`.
 */
@injectable()
export class IniciarEnvioDaLeva extends Handler<
	typeof IniciarEnvioDaLevaInputSchema,
	typeof IniciarEnvioDaLevaOutputSchema
> {
	readonly name = 'iniciar_envio_da_leva'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = IniciarEnvioDaLevaInputSchema
	readonly outputSchema = IniciarEnvioDaLevaOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const clienteId = ctx.clienteId
		const documento = await this.withTransaction(ctx, async tx => {
			await exigirDentroDoLimite(input.tamanhoBytes, tx)
			const ativa = await this.negociacoes.findAtivaDoCliente(clienteId, tx)
			const travada = ativa ? await this.negociacoes.findByIdTravada(ativa.id.value, tx) : null
			if (!travada?.estaAtiva) throw new BaseError<NegociacaoErrors>('NEGOCIACAO_NAO_ENCONTRADA')
			const negociacaoId = travada.id.value

			const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo ?? null
			const doCliente = await this.documentos.findDoCliente(clienteId, tx)
			const abertas = await abertasDoCliente(this.documentos, clienteId, doCliente, tx)
			const itens = documentosNoApp({ renda, documentos: doCliente, negociacaoId, abertas })
			if (!itens.some(i => i.tipo === input.tipo && pendente(i)))
				throw new BaseError<ApplicationErrors>('TIPO_NAO_EXIGIDO', { tipo: input.tipo })

			const preso = doCliente.find(
				d =>
					d.tipo === input.tipo &&
					d.situacao === SituacaoDocumento.ENVIANDO &&
					d.negociacaoId?.value === negociacaoId,
			)
			if (preso && preso.origem !== OrigemDocumento.APP)
				// o envio que o corretor começou não é do app abandonar (plano R7)
				throw new BaseError<ApplicationErrors>('DOCUMENTO_JA_ANEXADO', { tipo: input.tipo })
			if (preso && mesmoArquivo(preso, input)) {
				await this.registrar(tx, ctx, preso, true)
				return preso
			}
			if (preso) {
				preso.abandonar()
				await this.documentos.save(preso, tx)
				await this.registrar(tx, ctx, preso, false)
			}

			const tentativa = (await this.documentos.ultimaTentativa(clienteId, input.tipo, negociacaoId, tx)) + 1
			const novo = Documento.criar({
				clienteId,
				negociacaoId,
				tipo: input.tipo,
				origem: OrigemDocumento.APP,
				nomeArquivo: input.nomeArquivo,
				contentType: input.contentType,
				tamanhoBytes: input.tamanhoBytes,
				anexadoPor: null,
				tentativa,
			})
			await this.documentos.save(novo, tx)
			await this.registrar(tx, ctx, novo, false)
			return novo
		})

		// fora da transação, como no `IniciarAnexo`: assinar a URL é rede, e não prende conexão do Postgres
		const { url, expiresAt } = await this.storage.signedUploadUrl(documento.chave)
		return { documentoId: documento.id.value, uploadUrl: url, expiresAt }
	}

	private registrar(tx: Transaction, ctx: ExecutionContext, documento: Documento, retomada: boolean) {
		return this.auditar(tx, ctx, {
			entidade: 'documento',
			entidadeId: documento.id.value,
			clienteId: documento.clienteId.value,
			dados: { tipo: documento.tipo, situacao: documento.situacao, retomada },
		})
	}
}
```

`acoes.ts`, ao lado de `confirmar_documento_do_onboarding`:

```ts
	/** O envio da segunda leva, ou do devolvido, pelo app (task 31). `retomada`: o mesmo arquivo pedido de novo. */
	iniciar_envio_da_leva: z.object({ tipo: z.string(), situacao: z.string(), retomada: z.boolean() }),
```

`usecases/index.ts`, `registry.ts` e `handlers/external.ts`:

```ts
	rota.post('/meus-documentos', IniciarEnvioDaLeva, {
		status: 201,
		middlewares: [portaDoApp],
		erros: {
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			TIPO_NAO_EXIGIDO: 409,
			DOCUMENTO_JA_ANEXADO: 409,
			ARQUIVO_ACIMA_DO_LIMITE: 422,
		},
	})
```

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/documento` (com a trava)
Expected: PASS.

- [ ] **Step 5: Prova do vermelho**

Comentar a linha `const travada = ...findByIdTravada...` (usar `ativa` no lugar) e rodar
`bun test src/documento/usecases/IniciarEnvioDaLeva.corrida.test.ts`. Expected: FAIL (o segundo pedido bate no
índice único `documento_tipo_vivo_unico`, ou nascem duas linhas). Desfazer e rodar de novo: PASS. Registrar a saída
na PR.

- [ ] **Step 6: Commit**

```bash
git add packages/api/src
git commit -m "feat(api): POST /meus-documentos starts the client's second-batch upload under the negotiation lock"
```

### Task 8: `POST /meus-documentos/:id/confirmar` e o aviso ao revisor

**Files:**
- Create: `packages/api/src/documento/usecases/ConfirmarEnvioDaLeva.ts`
- Modify: `packages/api/src/documento/usecases/index.ts`, `registry.ts`, `handlers/external.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`, `packages/api/src/shared/notificacao/regras.ts`
- Modify: `packages/api/src/documento/objects/HistoricoDoDocumento.ts` (o envio do app na linha do tempo da B09)
- Test: `packages/api/src/documento/usecases/MeusDocumentos.test.ts`, `packages/api/src/shared/http/middlewares/PortaDoApp.http.test.ts`, `packages/api/src/shared/notificacao/derivar.test.ts`, `packages/api/src/documento/objects/HistoricoDoDocumento.test.ts`

**Interfaces:**
- Consumes: `IniciarEnvioDaLeva` (Task 7).
- Produces: `POST /meus-documentos/:id/confirmar` → `{ situacao }`; 404 `DOCUMENTO_NAO_ENCONTRADO`, 404
  `NEGOCIACAO_NAO_ENCONTRADA`, 409 `DOCUMENTO_NAO_ENVIADO`, 422 `ARQUIVO_DO_DOCUMENTO_INVALIDO`. Ação auditada
  `confirmar_documento_da_leva`, que avisa o revisor pela regra `documentoParaRevisar`.

- [ ] **Step 1: Testes que falham**

Em `MeusDocumentos.test.ts`:

```ts
import { ConfirmarEnvioDaLeva } from './ConfirmarEnvioDaLeva'

describe('POST /meus-documentos/:id/confirmar', () => {
	let m: Awaited<ReturnType<typeof montar>>
	let id: string
	beforeEach(async () => {
		m = await montar()
		id = (
			await new IniciarEnvioDaLeva(m.documentos, m.negociacoes, m.clientes, m.storage).execute(EXTRATO, {
				clienteId: CLIENTE,
			})
		).documentoId
	})
	const confirmar = (clienteId = CLIENTE) =>
		new ConfirmarEnvioDaLeva(m.documentos, m.negociacoes, m.storage).execute({ id }, { clienteId })
	const enviarArquivo = () =>
		m.storage.enviados.set(`documento/${id}`, { bytes: new Uint8Array(120_000), contentType: 'application/pdf' })

	it('sem o arquivo no storage: DOCUMENTO_NAO_ENVIADO', async () => {
		expect(await erroDe(confirmar())).toMatchObject({ code: 'DOCUMENTO_NAO_ENVIADO' })
	})

	it('confirma uma vez; a repetição não muda nada e fica marcada', async () => {
		enviarArquivo()
		expect(await confirmar()).toEqual({ situacao: 'AGUARDANDO_REVISAO' })
		expect(await confirmar()).toEqual({ situacao: 'AGUARDANDO_REVISAO' })
		expect((await eventosDe('confirmar_documento_da_leva')).map(e => e.dados.retomada)).toEqual([false, true])
	})

	it('a negociação encerrou no meio: NEGOCIACAO_NAO_ENCONTRADA, e o documento não entra em revisão', async () => {
		enviarArquivo()
		const negociacao = await m.negociacoes.findAtivaDoCliente(CLIENTE)
		negociacao?.cancelar('desistiu', 30)
		if (negociacao) await m.negociacoes.save(negociacao)
		expect(await erroDe(confirmar())).toMatchObject({ code: 'NEGOCIACAO_NAO_ENCONTRADA' })
		expect((await m.documentos.findById(id))?.situacao).toBe('ENVIANDO')
	})

	it('o documento de outro cliente: DOCUMENTO_NAO_ENCONTRADO', async () => {
		enviarArquivo()
		expect(await erroDe(confirmar('1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'))).toMatchObject({
			code: 'DOCUMENTO_NAO_ENCONTRADO',
		})
	})
})
```

(`Negociacao.cancelar(motivo, prazoDeAcessoDias)` é o encerramento que o `AprovarSolicitacao` chama: deixa
`estaAtiva` falso.)

Em `PortaDoApp.http.test.ts`, acrescentar a `ESCRITAS_DO_APP`:

```ts
	{
		caminho: '/meus-documentos',
		corpo: { tipo: 'EXTRATO_BANCARIO', nomeArquivo: 'extrato.pdf', contentType: 'application/pdf', tamanhoBytes: 10 },
	},
	{ caminho: `/meus-documentos/${DOCUMENTO}/confirmar`, corpo: {} },
```

Em `src/shared/notificacao/derivar.test.ts`, no `describe` que usa `const dados = { tipo: 'COMPROVANTE_RESIDENCIA',
situacao: 'AGUARDANDO_REVISAO' }` (onde estão os casos de `confirmar_documento_do_onboarding`):

```ts
		it('o envio do app na negociação (task 31) avisa o correspondente, como o anexo do Hub', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('confirmar_documento_da_leva', 'documento', doc, { ...dados, retomada: false }, { clienteId: CLIENTE_ID }, true)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR']])
		})

		it('a confirmação repetida do app não avisa de novo', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('confirmar_documento_da_leva', 'documento', doc, { ...dados, retomada: true }, { clienteId: CLIENTE_ID }, true)

			expect(await notificacoes()).toEqual([])
		})
```

Em `src/documento/objects/HistoricoDoDocumento.test.ts`, os eventos da linha do tempo da B09 para as duas ações
novas (sem isso, o envio do app some do histórico do Hub):

```ts
	it('o envio da leva pelo app (task 31)', () => {
		expect(eventoDoHistorico({ acao: 'confirmar_documento_da_leva', situacao: 'AGUARDANDO_REVISAO', retomada: false })).toBe(
			EventoDoHistorico.ENVIADO_NO_APP,
		)
		expect(eventoDoHistorico({ acao: 'confirmar_documento_da_leva', situacao: 'AGUARDANDO_REVISAO', retomada: true })).toBeNull()
		expect(eventoDoHistorico({ acao: 'iniciar_envio_da_leva', situacao: 'ABANDONADO', retomada: false })).toBe(
			EventoDoHistorico.ABANDONADO,
		)
		expect(eventoDoHistorico({ acao: 'iniciar_envio_da_leva', situacao: 'ENVIANDO', retomada: false })).toBeNull()
		expect(ACOES_DO_HISTORICO).toContain('confirmar_documento_da_leva')
		expect(ACOES_DO_HISTORICO).toContain('iniciar_envio_da_leva')
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/documento src/shared/http src/shared/notificacao` (com a trava)
Expected: FAIL — `ConfirmarEnvioDaLeva` não existe; as duas rotas novas dão 404 também abertas; o histórico e a
notificação não conhecem as ações novas.

- [ ] **Step 3: Implementar**

`ConfirmarEnvioDaLeva.ts`:

```ts
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import type { ApplicationErrors as NegociacaoErrors } from '@negociacao/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { verificarArquivoEnviado } from './verificarArquivoEnviado'

const InputSchema = z.object({ id: z.uuid() })
const OutputSchema = z.object({ situacao: z.enum(SituacaoDocumento) })

/** Só o documento que o próprio cliente começou pelo app, numa negociação. O resto responde como inexistente. */
function daLevaDoCliente(documento: Documento | null, clienteId: string): { documento: Documento; negociacaoId: string } {
	if (
		!documento ||
		documento.clienteId.value !== clienteId ||
		documento.origem !== OrigemDocumento.APP ||
		documento.negociacaoId === null
	)
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO')
	return { documento, negociacaoId: documento.negociacaoId.value }
}

/**
 * Segundo passo do envio do app (task 31): confere o arquivo no storage, como o `ConfirmarAnexo`, e abre o documento
 * para revisão. A negociação é travada antes do documento e precisa estar viva (Review Focus 2): o encerramento trava
 * a mesma linha. O aviso ao revisor sai da regra `documentoParaRevisar`, pela ação auditada.
 */
@injectable()
export class ConfirmarEnvioDaLeva extends Handler<typeof InputSchema, typeof OutputSchema> {
	readonly name = 'confirmar_documento_da_leva'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = InputSchema
	readonly outputSchema = OutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const clienteId = ctx.clienteId
		const { documento, negociacaoId } = daLevaDoCliente(await this.documentos.findById(input.id, ctx.tx), clienteId)
		await verificarArquivoEnviado(this.storage, documento)

		return this.withTransaction(ctx, async tx => {
			const negociacao = await this.negociacoes.findByIdTravada(negociacaoId, tx)
			if (!negociacao?.estaAtiva) throw new BaseError<NegociacaoErrors>('NEGOCIACAO_NAO_ENCONTRADA')
			const { documento: atual } = daLevaDoCliente(await this.documentos.findByIdForUpdate(input.id, tx), clienteId)
			const confirmaAgora = atual.situacao === SituacaoDocumento.ENVIANDO
			if (confirmaAgora) {
				atual.confirmarEnvio()
				await this.documentos.save(atual, tx)
			}
			await this.auditar(tx, ctx, {
				entidade: 'documento',
				entidadeId: atual.id.value,
				clienteId,
				dados: { tipo: atual.tipo, situacao: atual.situacao, retomada: !confirmaAgora },
			})
			return { situacao: atual.situacao }
		})
	}
}
```

`acoes.ts`:

```ts
	confirmar_documento_da_leva: z.object({ tipo: z.string(), situacao: z.string(), retomada: z.boolean() }),
```

`regras.ts`, no `REGRAS_POR_ACAO`, ao lado de `confirmar_documento_do_onboarding`:

```ts
	confirmar_documento_da_leva: documentoParaRevisar,
```

`documento/objects/HistoricoDoDocumento.ts`, no `switch` de `eventoDoHistorico`:

```ts
		case 'confirmar_documento_do_onboarding':
		case 'confirmar_documento_da_leva':
			return linha.retomada ? null : EventoDoHistorico.ENVIADO_NO_APP
```

e o `iniciar_envio_da_leva` junto de `iniciar_anexo` (o abandono do envio preso do próprio app):

```ts
		case 'iniciar_anexo':
		case 'iniciar_anexo_personalizado':
		case 'iniciar_envio_da_leva':
			return linha.situacao === 'ABANDONADO' ? EventoDoHistorico.ABANDONADO : null
```

e as duas em `ACOES_DO_HISTORICO`.

`usecases/index.ts`, `registry.ts` e `handlers/external.ts`:

```ts
	rota.post('/meus-documentos/:id/confirmar', ConfirmarEnvioDaLeva, {
		middlewares: [portaDoApp],
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			NEGOCIACAO_NAO_ENCONTRADA: 404,
			DOCUMENTO_NAO_ENVIADO: 409,
			ARQUIVO_DO_DOCUMENTO_INVALIDO: 422,
		},
	})
```

- [ ] **Step 4: Rodar a bateria da PR**

Run: o comando da bateria da PR B (topo desta seção) e `bun x tsc --noEmit -p .`
Expected: PASS.

- [ ] **Step 5: Commit e PR**

```bash
git add packages/api/src
git commit -m "feat(api): the client confirms a second-batch upload and the reviewer is notified"
```

Abrir a PR B depois do `revisar-pr`. Corpo: as três rotas, o R7, a prova do vermelho da Task 7 e "sem migration".

---

## PR C — `design/task-31-c-telas`

Worktree `.worktrees/task-31-c`. Só `design/`. **Começa só depois de mesclada a PR A da 29** (o pen dela); a branch
nasce da `origin/main` com ela dentro. Precisa do app Pen aberto no `.pen` e de alguém para gravar.

### Task 9: As telas da compra, do Perfil e dos documentos no pen

**Files:**
- Modify: `design/dw-aprova-e-hub.pen`
- Create: `design/telas-app/<id>.png` (um por nó do grupo `app-compra`)

**Interfaces:**
- Produces: os nós do grupo `app-compra`, com ids fixos para os novos: `UVzIJ` (19), `t31Int` (19.1), `bN0jI` (20),
  `t31Doc` (20.1), `zi0KG` (22), `t31Avs` (17 com o pedido do aviso) e `zr7Nu` (C2 · Tab Bar).

- [ ] **Step 1: Abrir e conferir o documento**

`open -a Pen design/dw-aprova-e-hub.pen` com o `dw-hub.pen` **fechado**. Conferir pelo MCP `pencil` que as raízes
batem com o JSON (`python3 -I -c "import json; [print(c['id'], c['name']) for c in json.load(open('design/dw-aprova-e-hub.pen'))['children']]"`).

- [ ] **Step 2: Telas novas**, 390 × 844, `fill: $bg-warm`, no padrão das 19 e 20 (título "Minha compra" no topo,
`C2 · Tab Bar` embaixo). Os ids vão fixos no JSON (como o `hub01`), para as stories os acharem sem consulta:

| Id | Nome no pen | Conteúdo |
|---|---|---|
| `t31Int` | `19.1 · Minha compra — interesse enviado` | Cartão do imóvel ("Residencial Jardim Sul", "Mangabeira"); "Interesse enviado em 18/10"; "A equipe da DW vai entrar em contato com você."; aba Minha compra ativa. |
| `t31Doc` | `20.1 · Meus documentos` | `C2 · App Bar` com voltar; título "Meus documentos"; lista com `C2 · Item Documento`: "Extrato bancário — Falta enviar" com o botão "Enviar" (o componente de envio da 29), "Comprovante de residência — Precisa enviar de novo" com "Enviar de novo" e a linha "Seu corretor explica o motivo pelo WhatsApp", "Contracheque — Em revisão" e "Aprovado". |
| `t31Avs` | `17 · Confirmar interesse — pedido do aviso` | O "Interesse enviado" da 17 com o bloco: "Quer aviso das suas visitas?", "Avisamos um dia antes e duas horas antes.", botões "Quero" e "Agora não". |

- [ ] **Step 3: Ajustes nas que existem**

| Tela | Ajuste |
|---|---|
| `20 · Minha compra — negociação ativa` (`bN0jI`) | O `C2 · Corretor` com "Corretor" no lugar de "Ana Paula" e o botão de WhatsApp; "Para trocar de imóvel, fale com seu corretor."; o bloco dos números ("Valor do imóvel", "Entrada", "Parcela estimada") abaixo do imóvel; a linha do tempo "Interesse enviado → Documentos → Análise do financiamento → Assinatura → Contrato assinado → Imóvel entregue", **sem "Aprovado"**; "Documentos" com "Falta 1" e a seta para a 20.1; tira "R$ 620/mês" do cartão. |
| `22 · Perfil` (`zi0KG`) | Tira "Nível Prata" e "Análise de crédito"; fica nome, CPF mascarado ("***.456.789-**"), telefone, e-mail, renda informada; acrescenta o botão secundário "Sair" no pé. |
| `C2 · Tab Bar` (`zr7Nu`) | As três abas ativas (sem "em breve"), com o estado ativo do Explorar como hoje. |
| `13 · Explorar` (`m4I76`) e `13 · Explorar — com aviso` (`b5q7L`) | A barra de baixo passa a ser instância da `zr7Nu`. |
| `25 · Regras` (`UZS2i`) | "A segunda leva e o reenvio de documento devolvido vão pelo app ou pelo corretor." |

- [ ] **Step 4: Gravar e conferir**

O Pen não autossalva: gravar pelo menu (`osascript ... click menu item "Save"`) ou, sem acessibilidade, pelo
`~/.pencil/backup/<hash>` / ponte stdio (`[[pencil-so-grava-em-save-manual]]`). Conferir que `t31Int`, `t31Doc` e
`t31Avs` aparecem no JSON e que `git diff --stat design/dw-aprova-e-hub.pen` cresce.

- [ ] **Step 5: Exportar os alvos**

Pela ponte: `Export(['UVzIJ','t31Int','bN0jI','t31Doc','zi0KG','t31Avs','zr7Nu','m4I76','b5q7L'],'png','design/telas-app',{scale:1})`.

- [ ] **Step 6: Commit e aprovação**

```bash
git add design/dw-aprova-e-hub.pen design/telas-app
git commit -m "design: purchase tracking, profile, documents and the visit-notice ask in the app"
```

A PR leva a captura de cada tela nova e de cada ajuste. **Só mescla com o ok do Gabriel no desenho.**

---

## PR D — `feat/task-31-d-minha-compra`

Worktree `.worktrees/task-31-d`. Depende das PRs A, B (R8) e C. Comandos, de dentro de `packages/app`:
`bun test`, `bun x tsc --noEmit`, `bun run lint`, `bun fidelity --group app-compra`, `bun fidelity --group
app-explorar` e `APP_E2E_PORTA_BASE=3350 bun run test:e2e`.

### Task 10: O contrato das rotas novas no app

**Files:**
- Modify: `packages/app/src/api/tipos.ts`, `rotasDaApi.ts`, `rotasDaApi.test.ts`, `erros.ts`, `erros.test.ts`, `sessao.ts`, `sessao.test.ts`, `packages/app/src/contexto.ts`

**Interfaces:**
- Produces (em `tipos.ts`): `MinhaNegociacao`, `MeuFinanciamento`, `MeuInteresse`, `MeusDados`, `ItemDosMeusDocumentos`.
  Em `criarApi`: `obterNegociacao()`, `obterFinanciamento()`, `obterInteresse()`, `obterMeusDados()`,
  `encerrarSessao(refreshToken)`, `listarMeusDocumentos()`, `iniciarEnvioDaLeva(p)`, `confirmarEnvioDaLeva(id)`.
  Em `Sessao`: `refreshGuardado(): Promise<string | null>`. Em `CHAVES`: `minhaCompra`, `meusDados`,
  `meusDocumentos`.

- [ ] **Step 1: Testes que falham**

`rotasDaApi.test.ts`:

```ts
	it('o encerramento vai sem token curto, com o refresh no corpo', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.encerrarSessao('r-velho')
		expect(pedidos[0]).toEqual({
			url: 'http://api/clientes/sessao/encerrar',
			metodo: 'POST',
			corpo: { refreshToken: 'r-velho' },
		})
	})

	it('as leituras da compra e o envio da leva', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.obterNegociacao()
		await api.obterFinanciamento()
		await api.obterInteresse()
		await api.obterMeusDados()
		await api.listarMeusDocumentos()
		await api.iniciarEnvioDaLeva({
			tipo: 'EXTRATO_BANCARIO',
			nomeArquivo: 'e.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1,
		})
		await api.confirmarEnvioDaLeva('d 1')
		expect(pedidos.map(p => `${p.metodo} ${p.url}`)).toEqual([
			'GET http://api/negociacao',
			'GET http://api/financiamento',
			'GET http://api/interesse',
			'GET http://api/cliente',
			'GET http://api/meus-documentos',
			'POST http://api/meus-documentos',
			'POST http://api/meus-documentos/d%201/confirmar',
		])
	})
```

`sessao.test.ts`:

```ts
	it('refreshGuardado lê o cofre na hora', async () => {
		let guardado: string | null = 'r1'
		const sessao = new Sessao(
			{ ler: async () => guardado, gravar: async v => void (guardado = v), apagar: async () => void (guardado = null) },
			async () => ({ token: 't', refreshToken: 'r2' }),
		)
		expect(await sessao.refreshGuardado()).toBe('r1')
		guardado = 'r9'
		expect(await sessao.refreshGuardado()).toBe('r9')
	})
```

`erros.test.ts`: acrescentar a `DAS_ROTAS_DO_APP` os códigos das rotas novas que ainda não estão lá:
`'NEGOCIACAO_NAO_ENCONTRADA'`, `'INTERESSE_NAO_ENCONTRADO'`, `'PROCESSO_NAO_ENCONTRADO'`, `'CLIENTE_NAO_ENCONTRADO'`,
`'TIPO_NAO_EXIGIDO'`, `'DOCUMENTO_JA_ANEXADO'`, `'ARQUIVO_ACIMA_DO_LIMITE'`, `'DOCUMENTO_NAO_ENVIADO'`,
`'ARQUIVO_DO_DOCUMENTO_INVALIDO'`, `'DOCUMENTO_NAO_ENCONTRADO'`. **Se a 29 já trouxe algum deles** (ela traz
`TIPO_NAO_EXIGIDO`), não repetir: a lista e o mapa ficam com uma entrada só.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/api`
Expected: FAIL — os métodos novos não existem.

- [ ] **Step 3: Implementar**

`tipos.ts`, no fim:

```ts
/** `ObterMinhaNegociacaoOutputSchema` (`negociacao/usecases/ObterMinhaNegociacao.ts`). */
export type MinhaNegociacao = {
	id: string
	etapa: 'INICIADA' | 'FINANCIAMENTO_EM_ANDAMENTO' | 'CONTRATO_ASSINADO' | 'IMOVEL_ENTREGUE' | 'CANCELADA'
	empreendimentoId: string | null
	preferenciaAndar: PreferenciaAndar | null
	unidadeId: string | null
	bloco: string | null
	numero: string | null
	valor: string | null
	corretor: { primeiroNome: string; whatsapp: string | null } | null
	atualizadoEm: string | null
}

/** `ObterMeuFinanciamento` (`financiamento/usecases/ObterMeuFinanciamento.ts`). A situação, o app só lê. */
export type MeuFinanciamento = {
	situacao: string
	valorUnidade: string | null
	entrada: string | null
	parcelaEstimada: string | null
	atualizadoEm: string
}

/** `ObterMeuInteresseOutputSchema` (`interesse/usecases/ObterMeuInteresse.ts`). */
export type MeuInteresse = { empreendimentoId: string; empreendimentoNome: string; bairro: string; enviadoEm: string }

/** `ObterMeusDadosOutputSchema` (`cliente/usecases/ObterMeusDados.ts`). */
export type MeusDados = {
	nome: string | null
	cpfMascarado: string
	email: string | null
	telefone: string | null
	renda: { tipo: 'FORMAL' | 'INFORMAL' | 'FORMAL_E_INFORMAL'; valorMensalCentavos: number | null } | null
}

/** Um item de `ListarMeusDocumentosOutputSchema` (`documento/usecases/ListarMeusDocumentos.ts`). */
export type ItemDosMeusDocumentos = {
	tipo: string
	situacao: 'FALTA' | 'EM_REVISAO' | 'APROVADO' | 'DEVOLVIDO'
	documentoId: string | null
}
```

`rotasDaApi.ts`, dentro do objeto de `criarApi`:

```ts
		obterNegociacao: () => c.pedir<MinhaNegociacao>('/negociacao'),
		obterFinanciamento: () => c.pedir<MeuFinanciamento>('/financiamento'),
		obterInteresse: () => c.pedir<MeuInteresse>('/interesse'),
		obterMeusDados: () => c.pedir<MeusDados>('/cliente'),
		/** Sem token curto: quem sai pode estar com ele vencido, e o refresh é o que identifica a sessão (R1). */
		encerrarSessao: (refreshToken: string) =>
			c.pedir<{ encerrada: true }>('/clientes/sessao/encerrar', post({ refreshToken }), publico),
		listarMeusDocumentos: () => c.pedir<{ itens: ItemDosMeusDocumentos[] }>('/meus-documentos'),
		iniciarEnvioDaLeva: (p: { tipo: string; nomeArquivo: string; contentType: string; tamanhoBytes: number }) =>
			c.pedir<{ documentoId: string; uploadUrl: string; expiresAt: string }>('/meus-documentos', post(p)),
		confirmarEnvioDaLeva: (id: string) =>
			c.pedir<{ situacao: string }>(`/meus-documentos/${encodeURIComponent(id)}/confirmar`, post({})),
```

`sessao.ts`, na classe `Sessao`:

```ts
	/** O refresh do cofre, lido agora (outra aba pode ter girado): é o que o "Sair" encerra na API. */
	refreshGuardado(): Promise<string | null> {
		return this.cofre.ler()
	}
```

`erros.ts`, no `MENSAGENS` (só os que a 29 ainda não trouxe):

```ts
	NEGOCIACAO_NAO_ENCONTRADA: 'Sua compra ainda não começou.',
	INTERESSE_NAO_ENCONTRADO: 'Você ainda não mandou interesse em nenhum imóvel.',
	PROCESSO_NAO_ENCONTRADO: 'A análise do financiamento ainda não começou.',
	CLIENTE_NAO_ENCONTRADO: 'Não achamos o seu cadastro. Entre de novo com o seu CPF.',
	TIPO_NAO_EXIGIDO: 'Esse documento não é mais pedido.',
	DOCUMENTO_JA_ANEXADO: 'Seu corretor já está enviando esse documento.',
	ARQUIVO_ACIMA_DO_LIMITE: 'Arquivo grande demais. Envie um de até 50 MB.',
	DOCUMENTO_NAO_ENVIADO: 'O arquivo não chegou. Tente de novo.',
	ARQUIVO_DO_DOCUMENTO_INVALIDO: 'Esse arquivo não abriu. Envie outro.',
	DOCUMENTO_NAO_ENCONTRADO: 'Não achamos esse documento. Volte e tente de novo.',
```

(Os 50 MB são o `TETO_DE_ARQUIVO_MB` de `packages/api/src/shared/storage/LimitesDocumento.ts`, em 19/10. Se o teto
mudar lá antes desta PR, o texto acompanha.)

`contexto.ts`, no `CHAVES`:

```ts
	minhaCompra: ['minha-compra'] as const,
	meusDados: ['meus-dados'] as const,
	meusDocumentos: ['meus-documentos'] as const,
```

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun test src/api && bun x tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/app/src
git commit -m "feat(app): API contract for purchase tracking, profile, sign-out and the second batch"
```

### Task 11: A linha do tempo e o WhatsApp do corretor

**Files:**
- Create: `packages/app/src/lib/compra.ts`, `compra.test.ts`, `corretor.ts`, `corretor.test.ts`

**Interfaces:**
- Consumes: os tipos e a `Api` da Task 10; `ErroDaApi` (`api/erros.ts`); `WHATSAPP_DA_DW` (`lib/contato.ts`).
- Produces: `type EtapaDaLinha = { titulo: string; detalhe: string | null; estado: 'feito' | 'atual' | 'futuro' }`;
  `linhaDoTempo(c): EtapaDaLinha[]`; `type MinhaCompra = { tipo: 'vazia' } | { tipo: 'interesse'; interesse } | {
  tipo: 'negociacao'; negociacao; empreendimento; financiamento; documentos; interesse }`; `lerMinhaCompra(api):
  Promise<MinhaCompra>`; `ouNulo(p, codigo)`; `diaEMes(iso)`; `linkDoCorretor(whatsapp: string | null): string`.

- [ ] **Step 1: Testes que falham**

`compra.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { SituacaoNoApp } from '../../../api/src/financiamento/enums'
import { EtapaNegociacao } from '../../../api/src/negociacao/enums/EtapaNegociacao'
import { ErroDaApi } from '../api/erros'
import type { MeuFinanciamento, MinhaNegociacao } from '../api/tipos'
import { diaEMes, lerMinhaCompra, linhaDoTempo } from './compra'

const negociacao = (etapa: MinhaNegociacao['etapa']): MinhaNegociacao => ({
	id: 'n1',
	etapa,
	empreendimentoId: 'e1',
	preferenciaAndar: 'TERREO',
	unidadeId: null,
	bloco: null,
	numero: null,
	valor: '189000.00',
	corretor: { primeiroNome: 'Ana', whatsapp: '83999124477' },
	atualizadoEm: '2026-10-18T12:00:00.000Z',
})
const financiamento = (situacao: string): MeuFinanciamento => ({
	situacao,
	valorUnidade: null,
	entrada: null,
	parcelaEstimada: null,
	atualizadoEm: '2026-10-18T12:00:00.000Z',
})
const linha = (etapa: MinhaNegociacao['etapa'], situacao: string | null, faltam = 0) =>
	linhaDoTempo({
		negociacao: negociacao(etapa),
		financiamento: situacao ? financiamento(situacao) : null,
		interesse: null,
		documentos: Array.from({ length: faltam }, () => ({ tipo: 'EXTRATO_BANCARIO', situacao: 'FALTA' as const, documentoId: null })),
	})

describe('linhaDoTempo', () => {
	it('cobre toda situação do financiamento e toda etapa da negociação, sem nunca dizer "aprovado"', () => {
		const situacoes = [null, ...Object.values(SituacaoNoApp)]
		const etapas = Object.values(EtapaNegociacao).filter(e => e !== EtapaNegociacao.CANCELADA)
		for (const s of situacoes)
			for (const e of etapas) {
				const etapasDaLinha = linha(e, s)
				expect(etapasDaLinha.map(x => x.titulo)).toEqual([
					'Interesse enviado',
					'Documentos',
					'Análise do financiamento',
					'Assinatura',
					'Contrato assinado',
					'Imóvel entregue',
				])
				expect(JSON.stringify(etapasDaLinha)).not.toMatch(/aprovad/i)
			}
	})

	it('inconformidade é "Em análise"; conformidade, "Análise concluída, falta assinar" (decisão 3)', () => {
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'INCONFORME')[2]).toEqual({
			titulo: 'Análise do financiamento',
			detalhe: 'Em análise',
			estado: 'atual',
		})
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'CONFORME')[3]).toEqual({
			titulo: 'Assinatura',
			detalhe: 'Análise concluída, falta assinar',
			estado: 'atual',
		})
	})

	it('situação que o app não conhece (API à frente): "Em análise", nunca em branco', () => {
		expect(linha('FINANCIAMENTO_EM_ANDAMENTO', 'ALGO_NOVO')[2]?.detalhe).toBe('Em análise')
	})

	it('os documentos que faltam', () => {
		expect(linha('INICIADA', null, 1)[1]).toEqual({ titulo: 'Documentos', detalhe: 'Falta 1', estado: 'atual' })
		expect(linha('INICIADA', null, 2)[1]?.detalhe).toBe('Faltam 2')
		expect(linha('INICIADA', null, 0)[1]).toEqual({ titulo: 'Documentos', detalhe: 'Em dia', estado: 'feito' })
	})

	it('contrato assinado e imóvel entregue', () => {
		expect(linha('CONTRATO_ASSINADO', 'CONFORME').slice(3).map(e => e.estado)).toEqual(['feito', 'feito', 'atual'])
		expect(linha('IMOVEL_ENTREGUE', 'CONFORME').slice(3).map(e => e.estado)).toEqual(['feito', 'feito', 'feito'])
	})
})

describe('lerMinhaCompra', () => {
	const naoAchou = (codigo: string) => () => Promise.reject(new ErroDaApi(404, codigo))
	const interesse = {
		empreendimentoId: 'e1',
		empreendimentoNome: 'Residencial Jardim Sul',
		bairro: 'Mangabeira',
		enviadoEm: '2026-10-18T12:00:00.000Z',
	}

	it('sem negociação e sem interesse: vazia', async () => {
		const api = { obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'), obterInteresse: naoAchou('INTERESSE_NAO_ENCONTRADO') }
		expect(await lerMinhaCompra(api as never)).toEqual({ tipo: 'vazia' })
	})

	it('sem negociação, com interesse: interesse', async () => {
		const api = { obterNegociacao: naoAchou('NEGOCIACAO_NAO_ENCONTRADA'), obterInteresse: async () => interesse }
		expect(await lerMinhaCompra(api as never)).toEqual({ tipo: 'interesse', interesse })
	})

	it('com negociação: o financiamento que não começou e os documentos de uma negociação sem leva viram nulo e vazio', async () => {
		const api = {
			obterNegociacao: async () => negociacao('INICIADA'),
			obterFinanciamento: naoAchou('PROCESSO_NAO_ENCONTRADO'),
			listarMeusDocumentos: async () => ({ itens: [] }),
			obterInteresse: naoAchou('INTERESSE_NAO_ENCONTRADO'),
			obterEmpreendimento: async () => ({ empreendimento: { nome: 'Residencial Jardim Sul', endereco: { bairro: 'Mangabeira' } } }),
		}
		expect(await lerMinhaCompra(api as never)).toMatchObject({
			tipo: 'negociacao',
			financiamento: null,
			documentos: [],
			empreendimento: { nome: 'Residencial Jardim Sul', bairro: 'Mangabeira' },
		})
	})

	it('outro erro sobe (a tela de erro da rota decide)', async () => {
		const api = { obterNegociacao: () => Promise.reject(new ErroDaApi(500, 'X')) }
		await expect(lerMinhaCompra(api as never)).rejects.toThrow('X')
	})
})

describe('diaEMes', () => {
	it('no fuso de João Pessoa', () => {
		expect(diaEMes('2026-10-19T02:00:00.000Z')).toBe('18/10')
	})
})
```

`corretor.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { WHATSAPP_DA_DW } from './contato'
import { linkDoCorretor } from './corretor'

describe('linkDoCorretor', () => {
	it('o WhatsApp do corretor, com o 55 do Brasil', () => {
		expect(linkDoCorretor('83999124477')).toBe('https://wa.me/5583999124477')
	})
	it('sem WhatsApp cadastrado: o geral da DW', () => {
		expect(linkDoCorretor(null)).toBe(WHATSAPP_DA_DW)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/lib/compra.test.ts src/lib/corretor.test.ts`
Expected: FAIL — os módulos não existem.

- [ ] **Step 3: Implementar**

`corretor.ts`:

```ts
import { WHATSAPP_DA_DW } from './contato'

/** O botão do corretor na Minha compra (task 31, decisão 2). Sem WhatsApp cadastrado, o geral da DW. */
export const linkDoCorretor = (whatsapp: string | null): string =>
	whatsapp ? `https://wa.me/55${whatsapp}` : WHATSAPP_DA_DW
```

`compra.ts`:

```ts
import { ErroDaApi } from '../api/erros'
import type { Api } from '../api/rotasDaApi'
import type { ItemDosMeusDocumentos, MeuFinanciamento, MeuInteresse, MinhaNegociacao } from '../api/tipos'

export type EtapaDaLinha = { titulo: string; detalhe: string | null; estado: 'feito' | 'atual' | 'futuro' }

export type MinhaCompra =
	| { tipo: 'vazia' }
	| { tipo: 'interesse'; interesse: MeuInteresse }
	| {
			tipo: 'negociacao'
			negociacao: MinhaNegociacao
			empreendimento: { nome: string; bairro: string } | null
			financiamento: MeuFinanciamento | null
			documentos: ItemDosMeusDocumentos[]
			interesse: MeuInteresse | null
	  }

const FUSO = 'America/Fortaleza'
export const diaEMes = (iso: string): string =>
	new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO }).format(new Date(iso))

/** A leitura que dá 404 com aquele código vira nulo; outro erro sobe para a tela de erro da rota. */
export async function ouNulo<T>(pedido: Promise<T>, codigo: string): Promise<T | null> {
	try {
		return await pedido
	} catch (erro) {
		if (erro instanceof ErroDaApi && erro.codigo === codigo) return null
		throw erro
	}
}

type ApiDaCompra = Pick<
	Api,
	'obterNegociacao' | 'obterInteresse' | 'obterFinanciamento' | 'listarMeusDocumentos' | 'obterEmpreendimento'
>

/**
 * O que a aba Minha compra mostra (spec da 31, "Rotas"): com negociação, a 20; sem, o interesse aberto (19.1) ou a
 * vazia (19). A negociação cancelada não chega (o `/negociacao` só devolve a ativa); se chegar, é como não ter.
 */
export async function lerMinhaCompra(api: ApiDaCompra): Promise<MinhaCompra> {
	const negociacao = await ouNulo(api.obterNegociacao(), 'NEGOCIACAO_NAO_ENCONTRADA')
	if (!negociacao || negociacao.etapa === 'CANCELADA') {
		const interesse = await ouNulo(api.obterInteresse(), 'INTERESSE_NAO_ENCONTRADO')
		return interesse ? { tipo: 'interesse', interesse } : { tipo: 'vazia' }
	}
	const [financiamento, documentos, interesse, predio] = await Promise.all([
		ouNulo(api.obterFinanciamento(), 'PROCESSO_NAO_ENCONTRADO'),
		ouNulo(api.listarMeusDocumentos(), 'NEGOCIACAO_NAO_ENCONTRADA'),
		ouNulo(api.obterInteresse(), 'INTERESSE_NAO_ENCONTRADO'),
		negociacao.empreendimentoId
			? ouNulo(api.obterEmpreendimento(negociacao.empreendimentoId), 'EMPREENDIMENTO_NAO_ENCONTRADO')
			: Promise.resolve(null),
	])
	return {
		tipo: 'negociacao',
		negociacao,
		financiamento,
		documentos: documentos?.itens ?? [],
		interesse,
		empreendimento: predio
			? { nome: predio.empreendimento.nome, bairro: predio.empreendimento.endereco.bairro }
			: null,
	}
}

const DEPOIS_DO_CONTRATO = new Set(['CONTRATO_ASSINADO', 'IMOVEL_ENTREGUE'])

/** "Análise do financiamento": a situação que o app não conhece cai em "Em análise" (Review Focus 4). */
function analise(f: MeuFinanciamento | null): EtapaDaLinha {
	const titulo = 'Análise do financiamento'
	if (!f) return { titulo, detalhe: 'Ainda não começou', estado: 'futuro' }
	if (f.situacao === 'CONFORME') return { titulo, detalhe: 'Análise concluída', estado: 'feito' }
	return { titulo, detalhe: 'Em análise', estado: 'atual' }
}

function assinatura(f: MeuFinanciamento | null, etapa: MinhaNegociacao['etapa']): EtapaDaLinha {
	const titulo = 'Assinatura'
	if (DEPOIS_DO_CONTRATO.has(etapa)) return { titulo, detalhe: null, estado: 'feito' }
	if (f?.situacao === 'AGUARDANDO_ASSINATURA')
		return { titulo, detalhe: 'O formulário está com você para assinar', estado: 'atual' }
	if (f?.situacao === 'CONFORME') return { titulo, detalhe: 'Análise concluída, falta assinar', estado: 'atual' }
	return { titulo, detalhe: null, estado: 'futuro' }
}

/**
 * A linha do tempo da 20 (spec da 31, tabela "Linha do tempo"). A API decide o que o cliente vê (`SituacaoNoApp`); o
 * app escolhe a palavra, e nenhuma palavra é "aprovado" (decisão 3).
 */
export function linhaDoTempo(c: {
	negociacao: MinhaNegociacao
	financiamento: MeuFinanciamento | null
	interesse: MeuInteresse | null
	documentos: ItemDosMeusDocumentos[]
}): EtapaDaLinha[] {
	const { etapa } = c.negociacao
	const faltam = c.documentos.filter(d => d.situacao === 'FALTA' || d.situacao === 'DEVOLVIDO').length
	return [
		{
			titulo: 'Interesse enviado',
			detalhe: c.interesse ? `Em ${diaEMes(c.interesse.enviadoEm)}` : null,
			estado: 'feito',
		},
		faltam > 0
			? { titulo: 'Documentos', detalhe: faltam === 1 ? 'Falta 1' : `Faltam ${faltam}`, estado: 'atual' }
			: { titulo: 'Documentos', detalhe: 'Em dia', estado: 'feito' },
		analise(c.financiamento),
		assinatura(c.financiamento, etapa),
		{ titulo: 'Contrato assinado', detalhe: null, estado: DEPOIS_DO_CONTRATO.has(etapa) ? 'feito' : 'futuro' },
		{
			titulo: 'Imóvel entregue',
			detalhe: etapa === 'CONTRATO_ASSINADO' ? 'Aguardando a entrega' : null,
			estado: etapa === 'IMOVEL_ENTREGUE' ? 'feito' : etapa === 'CONTRATO_ASSINADO' ? 'atual' : 'futuro',
		},
	]
}
```

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun test src/lib`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/lib
git commit -m "feat(app): purchase timeline words and the broker's WhatsApp link"
```

### Task 12: O "Sair"

**Files:**
- Create: `packages/app/src/lib/sair.ts`, `sair.test.ts`

**Interfaces:**
- Produces: `sair(d: { removerAparelho: () => Promise<unknown>; refresh: () => Promise<string | null>;
  encerrarNaApi: (refresh: string) => Promise<unknown>; apagar: () => Promise<void> }): Promise<void>`.

- [ ] **Step 1: Teste que falha**

`sair.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { sair } from './sair'

describe('sair', () => {
	it('na ordem: aparelho, sessão na API, cofre', async () => {
		const passos: string[] = []
		await sair({
			removerAparelho: async () => void passos.push('aparelho'),
			refresh: async () => 'r1',
			encerrarNaApi: async r => void passos.push(`encerrar ${r}`),
			apagar: async () => void passos.push('apagar'),
		})
		expect(passos).toEqual(['aparelho', 'encerrar r1', 'apagar'])
	})

	it('sem rede, ou com a API recusando cada passo, a sessão local some do mesmo jeito (Review Focus 3)', async () => {
		let apagou = false
		await sair({
			removerAparelho: () => Promise.reject(new Error('rede')),
			refresh: () => Promise.reject(new Error('cofre')),
			encerrarNaApi: () => Promise.reject(new Error('401')),
			apagar: async () => void (apagou = true),
		})
		expect(apagou).toBe(true)
	})

	it('sem refresh guardado, não chama a API', async () => {
		let chamou = false
		await sair({
			removerAparelho: async () => {},
			refresh: async () => null,
			encerrarNaApi: async () => void (chamou = true),
			apagar: async () => {},
		})
		expect(chamou).toBe(false)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/lib/sair.test.ts`
Expected: FAIL — `./sair` não existe.

- [ ] **Step 3: Implementar**

`sair.ts`:

```ts
/**
 * O "Sair" do Perfil (task 31, decisão 6). Cada passo sem travar o seguinte: tira o aparelho do push (enquanto o token
 * curto vale), encerra a sessão na API pelo refresh e apaga o cofre. Sem rede, a sessão local some mesmo assim
 * (Review Focus 3); a da API vence sozinha em 30 dias.
 */
export async function sair(d: {
	removerAparelho: () => Promise<unknown>
	refresh: () => Promise<string | null>
	encerrarNaApi: (refresh: string) => Promise<unknown>
	apagar: () => Promise<void>
}): Promise<void> {
	await d.removerAparelho().catch(() => undefined)
	const refresh = await d.refresh().catch(() => null)
	if (refresh) await d.encerrarNaApi(refresh).catch(() => undefined)
	await d.apagar()
}
```

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun test src/lib/sair.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/lib/sair.ts packages/app/src/lib/sair.test.ts
git commit -m "feat(app): sign-out removes the device, ends the API session and clears the vault"
```

### Task 13: As telas, a barra de baixo, as rotas, a régua e o e2e

**Files:**
- Create: `packages/app/src/ui/TelaDeAba.tsx`
- Modify: `packages/app/src/ui/BarraDeBaixo.tsx`, `BarraDeBaixo.stories.tsx`
- Create: `packages/app/src/telas/MinhaCompra.tsx`, `MinhaCompra.stories.tsx`, `Perfil.tsx`, `Perfil.stories.tsx`
- Modify: `packages/app/src/telas/Explorar.tsx`, `Explorar.stories.tsx`
- Create: `packages/app/src/rotas/compra.tsx`
- Modify: `packages/app/src/rotas/arvore.tsx`, `rotas/explorar.tsx`, `lib/navegacao.ts`, `rotas/montadas.test.tsx`
- Modify: `packages/app/fidelity.config.json`
- Create: `packages/app/e2e/compra.spec.ts`
- Modify: `packages/api/scripts/app-e2e/dados.ts`, `packages/api/scripts/seed-app.ts`

**Interfaces:**
- Consumes: `lerMinhaCompra`, `linhaDoTempo`, `diaEMes` (Task 11), `linkDoCorretor` (Task 11), `sair` (Task 12),
  `Sessao.refreshGuardado`, `CHAVES` (Task 10).
- Produces: as rotas `/minha-compra` e `/perfil` (`rotas.minhaCompra`, `rotas.perfil`); `BarraDeBaixo({ ativa, aoIr
  })` com `type Aba = 'explorar' | 'compra' | 'perfil'`; `irParaAba(router, caminho)` em `lib/navegacao.ts`;
  `TelaDeAba({ titulo, aba, aoIr, children })`.

- [ ] **Step 1: Teste montado que falha**

Em `montadas.test.tsx` (o único arquivo que monta rotas no DOM), um teste novo:

```ts
it('a Minha compra sem negociação mostra o interesse enviado', async () => {
	const api = {
		obterNegociacao: () => Promise.reject(new ErroDaApi(404, 'NEGOCIACAO_NAO_ENCONTRADA')),
		obterInteresse: async () => ({
			empreendimentoId: 'e1',
			empreendimentoNome: 'Residencial Jardim Sul',
			bairro: 'Mangabeira',
			enviadoEm: '2026-10-18T12:00:00.000Z',
		}),
	} as unknown as Api
	const queryClient = new QueryClient()
	const router = criarRouterDoApp(
		{ queryClient, sessao: new Sessao(comSessao, async () => ({ token: 't', refreshToken: 'r' })), api },
		{ history: createMemoryHistory({ initialEntries: ['/minha-compra'] }) },
	)
	const { createRoot } = await import('react-dom/client')
	const raiz = document.createElement('div')
	document.body.appendChild(raiz)
	createRoot(raiz).render(
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>,
	)
	await esperarAte(() => raiz.textContent?.includes('Interesse enviado em 18/10'))
	expect(raiz.querySelector('[aria-current="page"]')?.textContent).toContain('Minha compra')
})
```

(com `ErroDaApi` importado de `../api/erros`).

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/rotas/montadas.test.tsx`
Expected: FAIL — a rota `/minha-compra` não existe (cai no "Página não encontrada").

- [ ] **Step 3: A barra de baixo e o esqueleto da aba**

`BarraDeBaixo.tsx`:

```tsx
import { ClipboardList, type LucideIcon, Search, User } from 'lucide-react'
import { cliqueSimples } from '../lib/clique'

export type Aba = 'explorar' | 'compra' | 'perfil'

const ABAS: { aba: Aba; rotulo: string; caminho: string; icone: LucideIcon }[] = [
	{ aba: 'explorar', rotulo: 'Explorar', caminho: '/explorar', icone: Search },
	{ aba: 'compra', rotulo: 'Minha compra', caminho: '/minha-compra', icone: ClipboardList },
	{ aba: 'perfil', rotulo: 'Perfil', caminho: '/perfil', icone: User },
]

/**
 * `C2 · Tab Bar` (`zr7Nu`), as três abas ativas (task 31). São links: com Ctrl ou o botão do meio abrem noutra aba,
 * como qualquer link; o clique simples troca a rota sem empilhar (`irParaAba`). A aba da rota leva `aria-current`.
 */
export function BarraDeBaixo({ ativa, aoIr }: { ativa: Aba; aoIr: (caminho: string) => void }) {
	return (
		<nav
			aria-label="Menu do aplicativo"
			className="pe-da-barra-de-baixo flex w-full shrink-0 items-start rounded-t-3xl border-divider border-t bg-surface px-2 pt-3"
		>
			{ABAS.map(({ aba, rotulo, caminho, icone: Icone }) => {
				const atual = aba === ativa
				return (
					<a
						key={aba}
						href={caminho}
						aria-current={atual ? 'page' : undefined}
						onClick={e => {
							if (!cliqueSimples(e)) return
							e.preventDefault()
							if (!atual) aoIr(caminho)
						}}
						className={`flex flex-1 flex-col items-center gap-1.25 rounded-campo px-2 py-1.75 ${atual ? 'bg-green-soft text-green-dark' : 'text-ink-mute'}`}
					>
						<Icone size={20} aria-hidden="true" />
						<span className={`text-aba ${atual ? 'font-extrabold' : 'font-medium'}`}>{rotulo}</span>
					</a>
				)
			})}
		</nav>
	)
}
```

`BarraDeBaixo.stories.tsx`: título `'Compra/C2 · Tab Bar'`, `fidelity: { pen: 'zr7Nu' }`, e o `render` com
`<BarraDeBaixo ativa="explorar" aoIr={() => {}} />`.

`TelaDeAba.tsx`:

```tsx
import type { ReactNode } from 'react'
import { type Aba, BarraDeBaixo } from './BarraDeBaixo'

/** O esqueleto das telas com a barra de baixo (19, 20, 22): o título 32/700, o conteúdo que rola e a barra no pé. */
export function TelaDeAba({
	titulo,
	aba,
	aoIr,
	children,
}: {
	titulo: string
	aba: Aba
	aoIr: (caminho: string) => void
	children: ReactNode
}) {
	return (
		<main className="topo-seguro flex h-full flex-col bg-bg-warm">
			<div className="px-6 pt-1">
				<h1 className="font-bold text-ink text-titulo">{titulo}</h1>
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 pt-4 pb-6">{children}</div>
			<BarraDeBaixo ativa={aba} aoIr={aoIr} />
		</main>
	)
}
```

`Explorar.tsx`: a prop `aoIrPara: (caminho: string) => void` e `<BarraDeBaixo ativa="explorar" aoIr={aoIrPara} />`
no lugar de `<BarraDeBaixo />`. `Explorar.stories.tsx`: `aoIrPara: () => {}` nos `args`. `rotas/explorar.tsx`, no
`RotaDoExplorar`: `aoIrPara={c => void irParaAba(router, c)}`.

`lib/navegacao.ts`:

```ts
/** Trocar de aba troca a entrada (`replace`): o Voltar do aparelho não passeia entre as abas (lição da #284). */
export const irParaAba = (router: Router, caminho: string) => router.navigate({ to: caminho, replace: true })
```

- [ ] **Step 4: As telas**

`MinhaCompra.tsx`:

```tsx
import { ChevronRight, MessageCircle } from 'lucide-react'
import type { MeuFinanciamento, MeuInteresse, MinhaNegociacao } from '../api/tipos'
import type { EtapaDaLinha } from '../lib/compra'
import { diaEMes } from '../lib/compra'
import { formatarReais } from '../lib/dinheiro'
import { Botao } from '../ui/Botao'
import { TelaDeAba } from '../ui/TelaDeAba'

type Comum = { aoIr: (caminho: string) => void }

/** 19 · Minha compra — vazia (`UVzIJ`). */
export function MinhaCompraVazia({ aoIr, carregando = false }: Comum & { carregando?: boolean }) {
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={aoIr}>
			{carregando ? (
				<p aria-busy="true" className="text-apoio text-ink-mute">
					Carregando sua compra…
				</p>
			) : (
				<>
					<h2 className="font-bold text-ink text-secao">Sua jornada começa quando você encontrar um apartamento</h2>
					<p className="text-apoio text-ink-soft">
						Quando você tocar em “Tenho interesse”, a gente passa a acompanhar cada etapa por aqui.
					</p>
					<Botao onClick={() => aoIr('/explorar')}>Ver apartamentos</Botao>
				</>
			)}
		</TelaDeAba>
	)
}

/** 19.1 · Minha compra — interesse enviado (`t31Int`): sem negociação (task 31, decisão 7). */
export function MinhaCompraInteresse({ aoIr, interesse }: Comum & { interesse: MeuInteresse }) {
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={aoIr}>
			<section className="flex flex-col gap-1 rounded-campo bg-surface p-4">
				<h2 className="font-bold text-ink text-secao">{interesse.empreendimentoNome}</h2>
				<p className="text-ink-soft text-nota">{interesse.bairro}</p>
			</section>
			<p className="font-bold text-apoio text-ink">Interesse enviado em {diaEMes(interesse.enviadoEm)}</p>
			<p className="text-apoio text-ink-soft">A equipe da DW vai entrar em contato com você.</p>
		</TelaDeAba>
	)
}

type PropsDaNegociacao = Comum & {
	negociacao: MinhaNegociacao
	empreendimento: { nome: string; bairro: string } | null
	financiamento: MeuFinanciamento | null
	etapas: EtapaDaLinha[]
	linkDoCorretor: string
	/** Opcional só na PR D (a rota dos documentos nasce na PR E); sem ele, "Documentos" é um item como os outros. */
	aoAbrirDocumentos?: () => void
}

const COR_DO_PONTO: Record<EtapaDaLinha['estado'], string> = {
	feito: 'bg-green-dark',
	atual: 'bg-navy',
	futuro: 'bg-border',
}

/** 20 · Minha compra — negociação ativa (`bN0jI`): o corretor, os números e a linha do tempo. */
export function MinhaCompraNegociacao(p: PropsDaNegociacao) {
	const numeros = p.financiamento && [
		['Valor do imóvel', p.financiamento.valorUnidade],
		['Entrada', p.financiamento.entrada],
		['Parcela estimada', p.financiamento.parcelaEstimada],
	]
	return (
		<TelaDeAba titulo="Minha compra" aba="compra" aoIr={p.aoIr}>
			<section className="flex flex-col gap-1 rounded-campo bg-surface p-4">
				<p className="font-semibold text-green-dark text-mini">Imóvel ativo</p>
				<h2 className="font-bold text-ink text-secao">{p.empreendimento?.nome ?? 'Seu imóvel'}</h2>
				{p.empreendimento && <p className="text-ink-soft text-nota">{p.empreendimento.bairro}</p>}
			</section>
			{numeros?.some(([, v]) => v) && (
				<dl className="grid grid-cols-3 gap-2">
					{numeros.map(([rotulo, valor]) =>
						valor ? (
							<div key={rotulo} className="flex flex-col">
								<dt className="text-ink-mute text-mini">{rotulo}</dt>
								<dd className="font-bold text-ink text-nota">{formatarReais(valor)}</dd>
							</div>
						) : null,
					)}
				</dl>
			)}
			{p.negociacao.corretor && (
				<a
					href={p.linkDoCorretor}
					target="_blank"
					rel="noreferrer"
					className="flex items-center gap-3 rounded-campo bg-surface p-4"
				>
					<MessageCircle size={22} aria-hidden="true" className="text-green-dark" />
					<span className="flex-1 text-apoio text-ink">
						Falar com {p.negociacao.corretor.primeiroNome} no WhatsApp
					</span>
				</a>
			)}
			<p className="text-ink-soft text-nota">Para trocar de imóvel, fale com seu corretor.</p>
			<h2 className="font-bold text-ink text-secao">Como está sua compra</h2>
			<ol className="flex flex-col gap-3">
				{p.etapas.map(e => (
					<li key={e.titulo} className="flex gap-3">
						<span aria-hidden="true" className={`mt-1.5 size-3 shrink-0 rounded-full ${COR_DO_PONTO[e.estado]}`} />
						{e.titulo === 'Documentos' && p.aoAbrirDocumentos ? (
							<button type="button" onClick={p.aoAbrirDocumentos} className="flex flex-1 items-center text-left">
								<span className="flex flex-1 flex-col">
									<span className="font-bold text-apoio text-ink">{e.titulo}</span>
									{e.detalhe && <span className="text-ink-soft text-nota">{e.detalhe}</span>}
								</span>
								<ChevronRight size={20} aria-hidden="true" className="text-ink-mute" />
							</button>
						) : (
							<span className="flex flex-col">
								<span className={`font-bold text-apoio ${e.estado === 'futuro' ? 'text-ink-mute' : 'text-ink'}`}>
									{e.titulo}
								</span>
								{e.detalhe && <span className="text-ink-soft text-nota">{e.detalhe}</span>}
							</span>
						)}
					</li>
				))}
			</ol>
			{p.negociacao.atualizadoEm && (
				<p className="text-ink-mute text-mini">Atualizado em {diaEMes(p.negociacao.atualizadoEm)}</p>
			)}
		</TelaDeAba>
	)
}
```

`Perfil.tsx`:

```tsx
import type { MeusDados } from '../api/tipos'
import { Botao } from '../ui/Botao'
import { TelaDeAba } from '../ui/TelaDeAba'

const RENDA: Record<NonNullable<MeusDados['renda']>['tipo'], string> = {
	FORMAL: 'Com carteira assinada',
	INFORMAL: 'Sem carteira assinada',
	FORMAL_E_INFORMAL: 'As duas',
}

const reais = (centavos: number) =>
	(centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/** 22 · Perfil (`zi0KG`), mínimo (task 31, decisão 6): campo nulo some, sem nível e sem análise mensal. */
export function Perfil({
	dados,
	aoIr,
	aoSair,
	saindo,
}: {
	dados: MeusDados | undefined
	aoIr: (caminho: string) => void
	aoSair: () => void
	saindo: boolean
}) {
	const linhas: [string, string | null][] = dados
		? [
				['Nome', dados.nome],
				['CPF', dados.cpfMascarado],
				['Telefone', dados.telefone],
				['E-mail', dados.email],
				[
					'Renda informada',
					dados.renda
						? [RENDA[dados.renda.tipo], dados.renda.valorMensalCentavos !== null && reais(dados.renda.valorMensalCentavos)]
								.filter(Boolean)
								.join(' · ')
						: null,
				],
			]
		: []
	return (
		<TelaDeAba titulo="Perfil" aba="perfil" aoIr={aoIr}>
			{!dados && <p aria-busy="true" className="text-apoio text-ink-mute">Carregando seus dados…</p>}
			<dl className="flex flex-col gap-3">
				{linhas.map(([rotulo, valor]) =>
					valor ? (
						<div key={rotulo} className="flex flex-col rounded-campo bg-surface p-4">
							<dt className="text-ink-mute text-mini">{rotulo}</dt>
							<dd className="text-apoio text-ink">{valor}</dd>
						</div>
					) : null,
				)}
			</dl>
			<Botao variante="secundario" ocupado={saindo} onClick={aoSair}>
				Sair
			</Botao>
		</TelaDeAba>
	)
}
```

As stories, com dado fixo e `parameters.fidelity`:
- `MinhaCompra.stories.tsx` (`title: 'Compra/Minha compra'`): `Vazia` (`UVzIJ`), `Interesse` (`t31Int`, interesse
  "Residencial Jardim Sul", "Mangabeira", `enviadoEm: '2026-10-18T15:00:00.000Z'`), `Negociacao` (`bN0jI`,
  corretor "Corretor", financiamento `EM_ANDAMENTO` com os três números e um documento `FALTA`, etapas de
  `linhaDoTempo`), e sem `fidelity`: `SemSimulacao` (financiamento nulo) e `AssinaturaPendente`.
- `Perfil.stories.tsx` (`title: 'Compra/22 · Perfil'`, `zi0KG`): nome "Maria de Souza Lima", CPF
  "***.456.789-**", telefone "(83) 9 9999-0000", e-mail "maria@email.com", renda informal de R$ 2.400,00.

- [ ] **Step 5: As rotas**

`rotas/compra.tsx`:

```tsx
import { useQuery } from '@tanstack/react-query'
import { useRouter } from '@tanstack/react-router'
import type { JSX } from 'react'
import { CHAVES, type Contexto } from '../contexto'
import { useAcaoUnica } from '../lib/acaoUnica'
import { lerMinhaCompra, linhaDoTempo } from '../lib/compra'
import { linkDoCorretor } from '../lib/corretor'
import { irParaAba } from '../lib/navegacao'
import { sair } from '../lib/sair'
import { MinhaCompraInteresse, MinhaCompraNegociacao, MinhaCompraVazia } from '../telas/MinhaCompra'
import { Perfil } from '../telas/Perfil'

/** O contexto do router, com o tipo declarado: a árvore importa este arquivo (M13 da frente 3). */
const useContexto = (): Contexto => useRouter().options.context as Contexto

/** `/minha-compra`: as abas não passam pela jornada (spec da 31, "Rotas"), só pela sessão. */
export function RotaDaMinhaCompra(): JSX.Element {
	const { api } = useContexto()
	const router = useRouter()
	const compra = useQuery({ queryKey: CHAVES.minhaCompra, queryFn: () => lerMinhaCompra(api) })
	if (compra.error) throw compra.error
	const aoIr = (caminho: string) => void irParaAba(router, caminho)
	const c = compra.data
	if (!c) return <MinhaCompraVazia aoIr={aoIr} carregando />
	if (c.tipo === 'vazia') return <MinhaCompraVazia aoIr={aoIr} />
	if (c.tipo === 'interesse') return <MinhaCompraInteresse aoIr={aoIr} interesse={c.interesse} />
	return (
		<MinhaCompraNegociacao
			aoIr={aoIr}
			negociacao={c.negociacao}
			empreendimento={c.empreendimento}
			financiamento={c.financiamento}
			etapas={linhaDoTempo(c)}
			linkDoCorretor={linkDoCorretor(c.negociacao.corretor?.whatsapp ?? null)}
		/>
	)
}

/** `/perfil`: os dados e o "Sair" (Task 12), que volta à abertura sem deixar nada da sessão no cache. */
export function RotaDoPerfil(): JSX.Element {
	const { api, sessao, queryClient } = useContexto()
	const router = useRouter()
	const dados = useQuery({ queryKey: CHAVES.meusDados, queryFn: () => api.obterMeusDados() })
	const sairAgora = useAcaoUnica(async () => {
		await sair({
			removerAparelho: async () => undefined,
			refresh: () => sessao.refreshGuardado(),
			encerrarNaApi: r => api.encerrarSessao(r),
			apagar: () => sessao.sair(),
		})
		queryClient.clear()
		await router.navigate({ to: '/abertura', replace: true })
	})
	if (dados.error) throw dados.error
	return (
		<Perfil
			dados={dados.data}
			aoIr={c => void irParaAba(router, c)}
			aoSair={() => void sairAgora.executar()}
			saindo={sairAgora.ocupado}
		/>
	)
}
```

A rota `/minha-compra/documentos` nasce na PR E. Nesta PR a `RotaDaMinhaCompra` não passa `aoAbrirDocumentos`, e o
item "Documentos" da 20 aparece como os outros, sem botão: link para tela que não existe não entra (a regra do Hub).
A PR E passa a prop.

`arvore.tsx`, em `rotas`:

```ts
	minhaCompra: protegida('/minha-compra', RotaDaMinhaCompra),
	perfil: protegida('/perfil', RotaDoPerfil),
```

(com o import de `./compra`).

- [ ] **Step 6: Régua**

`fidelity.config.json`, grupo novo e a troca da barra no `app-explorar`:

```json
		"app-compra": [
			{ "node": "UVzIJ", "label": "19 · Minha compra — vazia" },
			{ "node": "t31Int", "label": "19.1 · Minha compra — interesse enviado" },
			{ "node": "bN0jI", "label": "20 · Minha compra — negociação ativa" },
			{ "node": "zi0KG", "label": "22 · Perfil" },
			{ "node": "zr7Nu", "label": "C2 · Tab Bar" }
		]
```

No `app-explorar`, `{ "node": "i0RHZW", "label": "C2 · Tab Bar — só Explorar" }` sai (a barra agora é medida no
`app-compra`). Os alvos (`design/telas-app/*.png`) vieram da PR C.

Run: `cd packages/app && bun fidelity --group app-compra && bun fidelity --group app-explorar`
Expected: os dois saem com código 0. Divergência se resolve com token; valor fora da escala é achado contra o pen.

- [ ] **Step 7: e2e**

`packages/api/scripts/app-e2e/dados.ts`, no fim:

```ts
/** Os da Minha compra e do Perfil (`compra.spec.ts`, task 31), um por teste. */
export const COMPRA = {
	interesse: { id: 'b1c2d3e4-f5a6-4b7c-8d9e-0f1a2b3c4d5e', cpf: '14725836982', email: 'compra.interesse@exemplo.com' },
	negociacao: {
		id: 'c2d3e4f5-a6b7-4c8d-9e0f-1a2b3c4d5e6f',
		cpf: '96385274128',
		email: 'compra.negociacao@exemplo.com',
	},
	sair: { id: 'd3e4f5a6-b7c8-4d9e-8f1a-2b3c4d5e6f7a', cpf: '32165498791', email: 'compra.sair@exemplo.com' },
} as const

/** Os dados do corretor do link: com eles, a Minha compra mostra o botão de WhatsApp. */
export const DADOS_DO_CORRETOR_DO_LINK = { creci: '12345-F', whatsapp: '83999124477', cpf: '85296374100' } as const
```

`seed-app.ts`: o `usuario` do `CORRETOR_DO_LINK` ganha `...DADOS_DO_CORRETOR_DO_LINK`; o `insert(cliente)` ganha
`...Object.values(COMPRA).map(c => ({ id: c.id, cpf: c.cpf, email: c.email, origem: 'HUB' as const }))`, com
`rendaTipo: 'INFORMAL'` no de `COMPRA.negociacao`. Depois do `insert(empreendimento)`:

```ts
const { interesse } = await import('@shared/db/drizzle/schema')
const { criarNegociacao } = await import('../tests/support/hub')
await db.insert(interesse).values({
	id: randomUUID(),
	clienteId: COMPRA.interesse.id,
	empreendimentoId: EMPREENDIMENTO_DO_APP.id,
	preferenciaAndar: 'TERREO',
	corretorId: CORRETOR_DO_LINK.id,
})
await criarNegociacao({
	clienteId: COMPRA.negociacao.id,
	unidadeId: null,
	empreendimentoId: EMPREENDIMENTO_DO_APP.id,
	preferenciaAndar: 'TERREO',
	corretorId: CORRETOR_DO_LINK.id,
})
```

(com `import { randomUUID } from 'node:crypto'`).

`packages/app/e2e/compra.spec.ts`:

```ts
import { expect, type Page, test } from '@playwright/test'
import { COMPRA } from '../../api/scripts/app-e2e/dados'
import { ateOCodigo, codigoMandadoPara, digitarCodigo } from './apoio'
import { PORTAS } from './portas'

async function entrar(page: Page, cliente: { cpf: string; email: string }) {
	const marcador = await ateOCodigo(page, cliente.cpf, cliente.email)
	await digitarCodigo(page, await codigoMandadoPara(cliente.email, marcador))
	await page.waitForURL(u => !u.pathname.endsWith('/codigo'))
}

test('interesse sem negociação: a Minha compra mostra o interesse enviado', async ({ page }) => {
	await entrar(page, COMPRA.interesse)
	await page.goto('/minha-compra')
	await expect(page.getByText(/Interesse enviado em \d{2}\/\d{2}/)).toBeVisible()
	await expect(page.getByRole('heading', { name: 'Residencial Jardim Sul' })).toBeVisible()
})

test('com negociação: o corretor, a linha do tempo e o documento que falta', async ({ page }) => {
	await entrar(page, COMPRA.negociacao)
	await page.goto('/minha-compra')
	await expect(page.getByRole('link', { name: 'Falar com Corretor no WhatsApp' })).toHaveAttribute(
		'href',
		'https://wa.me/5583999124477',
	)
	await expect(page.getByText('Falta 1')).toBeVisible()
	await expect(page.getByText(/aprovad/i)).toHaveCount(0)
})

test('Sair: volta à abertura, e o refresh antigo não renova mais', async ({ page }) => {
	await entrar(page, COMPRA.sair)
	await page.goto('/perfil')
	const refresh = await page.evaluate(() => localStorage.getItem('dw.refresh'))
	await page.getByRole('button', { name: 'Sair' }).click()
	await page.waitForURL(u => u.pathname === '/abertura')
	const r = await fetch(`http://localhost:${PORTAS.api}/clientes/sessao/renovar`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ refreshToken: refresh }),
	})
	expect(r.status).toBe(401)
})
```

Run: `cd packages/app && APP_E2E_PORTA_BASE=3350 bun run test:e2e`
Expected: os specs da entrada, do explorar e da compra passam.

- [ ] **Step 8: Rodar tudo e commit**

Run: `cd packages/app && bun test && bun x tsc --noEmit && bun run lint`
Expected: PASS.

```bash
git add packages/app packages/api/scripts
git commit -m "feat(app): Minha compra and Perfil tabs with the timeline, the broker and sign-out"
```

Abrir a PR D depois do `revisar-pr`, com as capturas da régua.

---

## PR E — `feat/task-31-e-documentos`

Worktree `.worktrees/task-31-e`. Depende das PRs B, C, D e **da PR F da 29** (o envio de arquivo).

### Task 14: Meus documentos (20.1)

**Files:**
- Create: `packages/app/src/lib/documentos.ts`, `documentos.test.ts`
- Create: `packages/app/src/telas/MeusDocumentos.tsx`, `MeusDocumentos.stories.tsx`
- Modify: `packages/app/src/rotas/compra.tsx`, `rotas/arvore.tsx`, `telas/MinhaCompra.tsx`, `fidelity.config.json`
- Modify: `packages/app/e2e/compra.spec.ts`

**Interfaces:**
- Consumes (da 29, PR F, R6): `src/lib/envio.ts` exporta `type FuncoesDeEnvio = { iniciar: (arquivo: { nomeArquivo:
  string; contentType: string; tamanhoBytes: number }) => Promise<{ documentoId: string; uploadUrl: string }>;
  confirmar: (documentoId: string) => Promise<unknown> }`; `src/ui/EnvioDeArquivo.tsx` exporta
  `EnvioDeArquivo(props: { rotulo: string; funcoes: FuncoesDeEnvio; aoConcluir: () => void })`. Se o plano da 29 der
  outros nomes, segue o da 29 (R6).
- Consumes (desta task): `api.listarMeusDocumentos`, `api.iniciarEnvioDaLeva`, `api.confirmarEnvioDaLeva` (Task 10).
- Produces: a rota `/minha-compra/documentos`; `rotuloDoTipo(tipo)`, `TEXTO_DA_SITUACAO`.

- [ ] **Step 1: Teste que falha**

`documentos.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { rotuloDoTipo, TEXTO_DA_SITUACAO } from './documentos'

describe('documentos no app', () => {
	it('o nome de cada tipo que o app pode pedir', () => {
		expect(rotuloDoTipo('EXTRATO_BANCARIO')).toBe('Extrato bancário')
		expect(rotuloDoTipo('COMPROVANTE_RESIDENCIA')).toBe('Comprovante de residência')
		expect(rotuloDoTipo('RG_CPF')).toBe('Documento de identidade')
		expect(rotuloDoTipo('CONTRACHEQUE')).toBe('Contracheque')
	})
	it('tipo que o app não conhece (API à frente): "Documento", nunca em branco', () => {
		expect(rotuloDoTipo('ALGO_NOVO')).toBe('Documento')
	})
	it('a devolução não leva o motivo do revisor', () => {
		expect(TEXTO_DA_SITUACAO.DEVOLVIDO).toBe('Precisa enviar de novo')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/lib/documentos.test.ts`
Expected: FAIL — `./documentos` não existe.

- [ ] **Step 3: Implementar**

`documentos.ts`:

```ts
import type { ItemDosMeusDocumentos } from '../api/tipos'

const ROTULOS: Record<string, string> = {
	EXTRATO_BANCARIO: 'Extrato bancário',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
	RG_CPF: 'Documento de identidade',
	CONTRACHEQUE: 'Contracheque',
}

/** O nome do tipo na 20.1. Tipo novo da API cai em "Documento" (Review Focus 4). */
export const rotuloDoTipo = (tipo: string): string => ROTULOS[tipo] ?? 'Documento'

/** Sem o motivo do revisor (spec da 31): o corretor explica pelo WhatsApp. */
export const TEXTO_DA_SITUACAO: Record<ItemDosMeusDocumentos['situacao'], string> = {
	FALTA: 'Falta enviar',
	EM_REVISAO: 'Em revisão',
	APROVADO: 'Aprovado',
	DEVOLVIDO: 'Precisa enviar de novo',
}

export const podeEnviar = (item: ItemDosMeusDocumentos): boolean =>
	item.situacao === 'FALTA' || item.situacao === 'DEVOLVIDO'
```

`MeusDocumentos.tsx`:

```tsx
import type { ReactNode } from 'react'
import type { ItemDosMeusDocumentos } from '../api/tipos'
import { podeEnviar, rotuloDoTipo, TEXTO_DA_SITUACAO } from '../lib/documentos'
import { Tela } from '../ui/Tela'

/**
 * 20.1 · Meus documentos (`t31Doc`). A tela é pura: o envio de cada item vem por `envio`, que a rota liga ao
 * `EnvioDeArquivo` da 29 e a story troca por um botão fixo.
 */
export function MeusDocumentos({
	itens,
	aoVoltar,
	envio,
}: {
	itens: ItemDosMeusDocumentos[] | undefined
	aoVoltar: () => void
	envio: (item: ItemDosMeusDocumentos) => ReactNode
}) {
	return (
		<Tela voltar={aoVoltar}>
			<div className="flex flex-col gap-4 px-6 pt-4">
				<h1 className="font-bold text-ink text-titulo">Meus documentos</h1>
				{!itens && <p aria-busy="true" className="text-apoio text-ink-mute">Carregando…</p>}
				{itens?.length === 0 && (
					<p className="text-apoio text-ink-soft">Nada para enviar agora. Seu corretor avisa se precisar.</p>
				)}
				<ul className="flex flex-col gap-3">
					{itens?.map((item, i) => (
						<li key={`${item.tipo}-${item.documentoId ?? i}`} className="flex flex-col gap-2 rounded-campo bg-surface p-4">
							<span className="font-bold text-apoio text-ink">{rotuloDoTipo(item.tipo)}</span>
							<span className="text-ink-soft text-nota">{TEXTO_DA_SITUACAO[item.situacao]}</span>
							{item.situacao === 'DEVOLVIDO' && (
								<span className="text-ink-soft text-nota">Seu corretor explica o motivo pelo WhatsApp.</span>
							)}
							{podeEnviar(item) && envio(item)}
						</li>
					))}
				</ul>
			</div>
		</Tela>
	)
}
```

`MeusDocumentos.stories.tsx` (`title: 'Compra/20.1 · Meus documentos'`, `fidelity: { pen: 't31Doc' }`): os quatro
estados do pen, com `envio` devolvendo `<Botao>Enviar</Botao>` (ou "Enviar de novo" no devolvido).

`rotas/compra.tsx`:

```tsx
export function RotaDosMeusDocumentos(): JSX.Element {
	const { api, queryClient } = useContexto()
	const router = useRouter()
	const lista = useQuery({ queryKey: CHAVES.meusDocumentos, queryFn: () => api.listarMeusDocumentos() })
	if (lista.error) throw lista.error
	const atualizar = () => {
		void queryClient.invalidateQueries({ queryKey: CHAVES.meusDocumentos })
		void queryClient.invalidateQueries({ queryKey: CHAVES.minhaCompra })
	}
	return (
		<MeusDocumentos
			itens={lista.data?.itens}
			aoVoltar={() => void router.history.back()}
			envio={item => (
				<EnvioDeArquivo
					rotulo={item.situacao === 'DEVOLVIDO' ? 'Enviar de novo' : 'Enviar'}
					funcoes={{
						iniciar: arquivo => api.iniciarEnvioDaLeva({ tipo: item.tipo, ...arquivo }),
						confirmar: id => api.confirmarEnvioDaLeva(id),
					}}
					aoConcluir={atualizar}
				/>
			)}
		/>
	)
}
```

`arvore.tsx`: `meusDocumentos: protegida('/minha-compra/documentos', RotaDosMeusDocumentos)`. `MinhaCompra.tsx` e
`RotaDaMinhaCompra`: `aoAbrirDocumentos` vira obrigatório e a rota passa `aoAbrirDocumentos={() => void
router.navigate({ to: '/minha-compra/documentos' })}`.
`fidelity.config.json`: `{ "node": "t31Doc", "label": "20.1 · Meus documentos" }` no `app-compra`.

Duplo toque (Review Focus 1): a trava é do `EnvioDeArquivo` da 29; conferir no código dela que o botão fica ocupado
enquanto o envio está em voo. Se não ficar, é achado contra a PR F da 29, não remendo aqui.

- [ ] **Step 4: e2e do envio**

Um cliente só deste teste, para o "Falta 1" do teste da Task 13 não depender da ordem. Em `dados.ts`, no `COMPRA`:

```ts
	envio: { id: 'e4f5a6b7-c8d9-4e0f-9a1b-3c4d5e6f7a8b', cpf: '36925814755', email: 'compra.envio@exemplo.com' },
```

Em `seed-app.ts`, o de `COMPRA.envio` entra com `rendaTipo: 'INFORMAL'` (como o de `COMPRA.negociacao`) e ganha a
própria negociação:

```ts
await criarNegociacao({
	clienteId: COMPRA.envio.id,
	unidadeId: null,
	empreendimentoId: EMPREENDIMENTO_DO_APP.id,
	preferenciaAndar: 'TERREO',
	corretorId: CORRETOR_DO_LINK.id,
})
```

Em `compra.spec.ts`:

```ts
test('o extrato pedido: envia pelo app e fica em revisão', async ({ page }) => {
	await entrar(page, COMPRA.envio)
	await page.goto('/minha-compra/documentos')
	await expect(page.getByText('Extrato bancário')).toBeVisible()
	await expect(page.getByText('Falta enviar')).toBeVisible()
	await page.locator('input[type="file"]').first().setInputFiles({
		name: 'extrato.pdf',
		mimeType: 'application/pdf',
		buffer: Buffer.from('%PDF-1.4\n%e2e\n'),
	})
	await expect(page.getByText('Em revisão')).toBeVisible()
})
```

- [ ] **Step 5: Rodar e commit**

Run: `cd packages/app && bun test && bun x tsc --noEmit && bun run lint && bun fidelity --group app-compra && APP_E2E_PORTA_BASE=3350 bun run test:e2e`
Expected: PASS e código 0 na régua.

```bash
git add packages/app packages/api/scripts
git commit -m "feat(app): Meus documentos sends the second batch and re-sends what was returned"
```

---

## PR F — `feat/task-31-f-push`

Worktree `.worktrees/task-31-f`. Depende da PR D (o "Sair").

### Task 15: O módulo do push

**Files:**
- Create: `packages/app/src/push/push.ts`, `push.test.ts`, `lembrete.ts`, `pluginNativo.ts`
- Modify: `packages/app/package.json` (`@capacitor/push-notifications`)
- Modify: `packages/app/src/api/rotasDaApi.ts`, `rotasDaApi.test.ts` (`registrarDispositivo`, `removerDispositivo`)

**Interfaces:**
- Produces: `interface PluginDePush { permissao(): Promise<'concedida' | 'negada' | 'perguntar'>; pedirPermissao():
  Promise<boolean>; registrar(): Promise<void>; aoReceberToken(f: (token: string) => void): void; aoTocar(f: () =>
  void): void }`; `class Push { iniciar(); deveOferecer(): Promise<boolean>; aceitar(); recusar(); remover();
  aoTocarNaNotificacao: () => void }`; `criarLembrete(armazenamento?)`; `api.registrarDispositivo(token)`,
  `api.removerDispositivo(token)`.

- [ ] **Step 1: Testes que falham**

`push.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { Push, type PluginDePush } from './push'

function montar(o: { ligado?: boolean; permissao?: 'concedida' | 'negada' | 'perguntar'; perguntado?: boolean; falha?: boolean } = {}) {
	const chamadas: string[] = []
	let aoToken: (t: string) => void = () => {}
	let aoToque: () => void = () => {}
	const plugin: PluginDePush = {
		permissao: async () => {
			if (o.falha) throw new Error('sem firebase')
			return o.permissao ?? 'concedida'
		},
		pedirPermissao: async () => (o.permissao ?? 'concedida') !== 'negada',
		registrar: async () => {
			chamadas.push('registrar')
			aoToken('tk1')
		},
		aoReceberToken: f => void (aoToken = f),
		aoTocar: f => void (aoToque = f),
	}
	let perguntado = o.perguntado ?? false
	const push = new Push({
		ligado: o.ligado ?? true,
		plugin: async () => {
			chamadas.push('plugin')
			return plugin
		},
		api: {
			registrarDispositivo: async t => void chamadas.push(`registrar ${t}`),
			removerDispositivo: async t => void chamadas.push(`remover ${t}`),
		},
		lembrete: { perguntado: () => perguntado, marcar: () => void (perguntado = true) },
	})
	return { push, chamadas, tocar: () => aoToque(), perguntado: () => perguntado }
}

describe('Push', () => {
	it('desligado (sem a flag ou na web): nada do plugin roda', async () => {
		const { push, chamadas } = montar({ ligado: false })
		await push.iniciar()
		expect(await push.deveOferecer()).toBe(false)
		await push.remover()
		expect(chamadas).toEqual([])
	})

	it('com a permissão já dada, registra o aparelho uma vez por execução', async () => {
		const { push, chamadas } = montar()
		await push.iniciar()
		await push.iniciar()
		expect(chamadas.filter(c => c === 'registrar tk1')).toHaveLength(1)
	})

	it('sem permissão, não pergunta sozinho', async () => {
		const { push, chamadas } = montar({ permissao: 'perguntar' })
		await push.iniciar()
		expect(chamadas).not.toContain('registrar')
	})

	it('oferece uma vez: "Quero" pede a permissão e registra; "Agora não" não pergunta de novo', async () => {
		const a = montar({ permissao: 'perguntar' })
		expect(await a.push.deveOferecer()).toBe(true)
		await a.push.aceitar()
		expect(a.chamadas).toContain('registrar tk1')
		expect(await a.push.deveOferecer()).toBe(false)
		const b = montar({ permissao: 'perguntar' })
		b.push.recusar()
		expect(await b.push.deveOferecer()).toBe(false)
	})

	it('o "Sair" remove o aparelho desta execução', async () => {
		const { push, chamadas } = montar()
		await push.iniciar()
		await push.remover()
		expect(chamadas).toContain('remover tk1')
	})

	it('o toque na notificação chama quem a rota definiu', async () => {
		const { push, tocar } = montar()
		let abriu = false
		push.aoTocarNaNotificacao = () => void (abriu = true)
		await push.iniciar()
		tocar()
		expect(abriu).toBe(true)
	})

	it('o plugin que falha (sem Firebase) não derruba nada (Review Focus 5)', async () => {
		const { push } = montar({ falha: true })
		await push.iniciar()
		expect(await push.deveOferecer()).toBe(false)
	})
})
```

`rotasDaApi.test.ts`:

```ts
	it('o aparelho vai como ANDROID; a remoção é POST', async () => {
		const { api, pedidos } = apiQueAnota()
		await api.registrarDispositivo('tk')
		await api.removerDispositivo('tk')
		expect(pedidos).toEqual([
			{ url: 'http://api/dispositivos', metodo: 'POST', corpo: { token: 'tk', plataforma: 'ANDROID' } },
			{ url: 'http://api/dispositivos/remocao', metodo: 'POST', corpo: { token: 'tk' } },
		])
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/push src/api`
Expected: FAIL — `./push` não existe.

- [ ] **Step 3: Implementar**

De dentro de `packages/app`: `bun add --exact @capacitor/push-notifications@8` (a 8.x mais nova, gravada sem `^`,
como as outras do `package.json`). Conferir que o `peerDependencies` dela aceita o `@capacitor/core` 8.5.3.

`rotasDaApi.ts`:

```ts
		/** Só Android nesta task (decisão 5). O cliente vem do token curto, nunca do corpo. */
		registrarDispositivo: (token: string) => c.pedir('/dispositivos', post({ token, plataforma: 'ANDROID' })),
		removerDispositivo: (token: string) => c.pedir('/dispositivos/remocao', post({ token })),
```

`lembrete.ts`:

```ts
const CHAVE = 'dw.push.perguntado'
type Armazenamento = Pick<Storage, 'getItem' | 'setItem'>

/** "Já perguntamos do aviso": guardado no aparelho. Aba anônima ou cota cheia só fazem perguntar de novo. */
export function criarLembrete(
	armazenamento: Armazenamento | null = typeof localStorage === 'undefined' ? null : localStorage,
) {
	return {
		perguntado(): boolean {
			try {
				return armazenamento?.getItem(CHAVE) === '1'
			} catch {
				return false
			}
		},
		marcar(): void {
			try {
				armazenamento?.setItem(CHAVE, '1')
			} catch {
				// sem armazenamento, a pergunta volta na próxima execução
			}
		},
	}
}

export type Lembrete = ReturnType<typeof criarLembrete>
```

`push.ts`:

```ts
import type { Lembrete } from './lembrete'

/** O que o app usa do `@capacitor/push-notifications` (`pluginNativo.ts`), sem o tipo do plugin vazar para cá. */
export interface PluginDePush {
	permissao(): Promise<'concedida' | 'negada' | 'perguntar'>
	pedirPermissao(): Promise<boolean>
	registrar(): Promise<void>
	aoReceberToken(f: (token: string) => void): void
	aoTocar(f: () => void): void
}

type Dependencias = {
	/** `VITE_PUSH=true` e plataforma nativa (decisão 5). Sem isso, nada do plugin carrega. */
	ligado: boolean
	plugin: () => Promise<PluginDePush>
	api: { registrarDispositivo(token: string): Promise<unknown>; removerDispositivo(token: string): Promise<unknown> }
	lembrete: Pick<Lembrete, 'perguntado' | 'marcar'>
}

/**
 * O push de visita (task 31, decisões 4 e 5). O token fica em memória (plano R5): o plugin o entrega de novo a cada
 * início, e o "Sair" remove o desta execução. Toda falha do plugin (sem Firebase, sem permissão) é engolida aqui:
 * aviso é enfeite, e o app segue sem ele (Review Focus 5).
 */
export class Push {
	aoTocarNaNotificacao: () => void = () => {}
	private token: string | null = null
	private carregado: Promise<PluginDePush | null> | null = null

	constructor(private readonly d: Dependencias) {}

	private plugin(): Promise<PluginDePush | null> {
		this.carregado ??= this.d.ligado
			? this.d
					.plugin()
					.then(p => {
						p.aoReceberToken(token => {
							this.token = token
							void this.d.api.registrarDispositivo(token).catch(() => undefined)
						})
						p.aoTocar(() => this.aoTocarNaNotificacao())
						return p
					})
					.catch(() => null)
			: Promise.resolve(null)
		return this.carregado
	}

	private iniciou = false

	/** No começo de cada sessão: com a permissão já dada, registra. Sem ela, não pergunta sozinho. */
	async iniciar(): Promise<void> {
		if (this.iniciou) return
		this.iniciou = true
		const p = await this.plugin()
		try {
			if (p && (await p.permissao()) === 'concedida') await p.registrar()
		} catch {
			// sem Firebase o registro falha: o app segue sem aviso
		}
	}

	/** A pré-pergunta da 17: uma vez, e só quando o sistema ainda vai perguntar. */
	async deveOferecer(): Promise<boolean> {
		if (this.d.lembrete.perguntado()) return false
		const p = await this.plugin()
		try {
			return p !== null && (await p.permissao()) === 'perguntar'
		} catch {
			return false
		}
	}

	async aceitar(): Promise<void> {
		this.d.lembrete.marcar()
		const p = await this.plugin()
		try {
			if (p && (await p.pedirPermissao())) await p.registrar()
		} catch {
			// a permissão negada ou o plugin sem Firebase: nada a fazer
		}
	}

	recusar(): void {
		this.d.lembrete.marcar()
	}

	async remover(): Promise<void> {
		const token = this.token
		this.token = null
		if (token) await this.d.api.removerDispositivo(token)
	}
}
```

`pluginNativo.ts`:

```ts
import { PushNotifications } from '@capacitor/push-notifications'
import type { PluginDePush } from './push'

/** O plugin do Capacitor atrás da interface do app. Carregado só com o push ligado (import dinâmico no contexto). */
export const pluginNativo: PluginDePush = {
	async permissao() {
		const { receive } = await PushNotifications.checkPermissions()
		return receive === 'granted' ? 'concedida' : receive === 'denied' ? 'negada' : 'perguntar'
	},
	async pedirPermissao() {
		return (await PushNotifications.requestPermissions()).receive === 'granted'
	},
	registrar: () => PushNotifications.register(),
	aoReceberToken(f) {
		void PushNotifications.addListener('registration', t => f(t.value))
	},
	aoTocar(f) {
		void PushNotifications.addListener('pushNotificationActionPerformed', () => f())
	},
}
```

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun test src/push src/api && bun x tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/app
git commit -m "feat(app): visit push module behind a build flag, with the device registered per session"
```

### Task 16: Ligar o push no app, o pedido na 17 e o README

**Files:**
- Modify: `packages/app/src/contexto.ts`, `src/main.tsx`, `src/rotas/arvore.tsx`, `src/rotas/compra.tsx`, `src/rotas/explorar.tsx`
- Modify: `packages/app/src/telas/ConfirmarInteresse.tsx`, `ConfirmarInteresse.stories.tsx`
- Modify: `packages/app/README.md`, `.gitignore` (raiz), `packages/app/fidelity.config.json`

**Interfaces:**
- Consumes: `Push`, `criarLembrete`, `pluginNativo` (Task 15).
- Produces: `Contexto.push?: Push`; `ConfirmarInteresse` com `aviso?: { aoQuerer: () => void; aoRecusar: () => void
  }`.

- [ ] **Step 1: O contexto e a guarda**

`contexto.ts`:

```ts
import { Capacitor } from '@capacitor/core'
import { criarLembrete } from './push/lembrete'
import { Push } from './push/push'

export type Contexto = { queryClient: QueryClient; sessao: Sessao; api: Api; push?: Push }

export function criarDependencias(base = import.meta.env.VITE_API_URL as string) {
	const sessao = new Sessao(cofreDaPlataforma(), renovarPelaApi(base))
	const api = criarApi(criarCliente({ base, sessao }))
	const push = new Push({
		ligado: import.meta.env.VITE_PUSH === 'true' && Capacitor.isNativePlatform(),
		plugin: () => import('./push/pluginNativo').then(m => m.pluginNativo),
		api,
		lembrete: criarLembrete(),
	})
	return { sessao, api, push }
}
```

`main.tsx`: `const { sessao, api, push } = criarDependencias()`; `criarRouterDoApp({ queryClient, sessao, api, push
})`; depois do router, `push.aoTocarNaNotificacao = () => void router.navigate({ to: '/minha-compra' })`.

`arvore.tsx`, no fim do `exigirSessao` (com sessão): `void context.push?.iniciar()`.

`rotas/compra.tsx`, no `RotaDoPerfil`: `removerAparelho: () => push?.remover() ?? Promise.resolve()` (com `push` do
`useContexto()`).

- [ ] **Step 2: O pedido na 17**

`ConfirmarInteresse.tsx`: a prop `aviso?: { aoQuerer: () => void; aoRecusar: () => void }` e, no ramo `jaEnviado`,
entre o texto e o "Voltar aos imóveis":

```tsx
						{aviso && (
							<div className="flex flex-col gap-3 rounded-campo bg-surface p-4">
								<p className="font-bold text-apoio text-ink">Quer aviso das suas visitas?</p>
								<p className="text-ink-soft text-nota">Avisamos um dia antes e duas horas antes.</p>
								<Botao onClick={aviso.aoQuerer}>Quero</Botao>
								<Botao variante="secundario" onClick={aviso.aoRecusar}>
									Agora não
								</Botao>
							</div>
						)}
```

`rotas/explorar.tsx`, no `RotaDoInteresse`: `const { api, push } = useContexto()`, `const [aviso, setAviso] =
useState(false)`, e no `r.tipo === 'enviado'`:

```ts
		if (r.tipo === 'enviado') {
			setEnviado(r.mensagem)
			if (push && (await push.deveOferecer())) setAviso(true)
		}
```

e na tela:

```tsx
			aviso={
				aviso
					? {
							aoQuerer: () => {
								setAviso(false)
								void push?.aceitar()
							},
							aoRecusar: () => {
								setAviso(false)
								push?.recusar()
							},
						}
					: undefined
			}
```

`ConfirmarInteresse.stories.tsx`: a story `PedidoDoAviso` com `enviado` e `aviso`, `fidelity: { pen: 't31Avs' }`.
`fidelity.config.json`: `{ "node": "t31Avs", "label": "17 · Confirmar interesse — pedido do aviso" }` no
`app-compra`.

- [ ] **Step 3: Android e README**

`.gitignore` da raiz: `packages/app/android/app/google-services.json`.

`packages/app/README.md`, seção nova "Push de visita (Android)":
1. O Gabriel cria o projeto no Firebase (task 30) e baixa o `google-services.json` do app Android
   `br.com.dwimoveisjp.app`. O arquivo vai em `packages/app/android/app/` e **não entra no git**.
2. Na API (Render), `FCM_SERVICE_ACCOUNT` com o JSON da conta de serviço (task 30).
3. Build do APK com a flag: `VITE_PUSH=true bun x vite build && bun x cap sync android && (cd android && ./gradlew
   assembleDebug)`. **Sem o `google-services.json`, nunca ligue a flag**: o registro derruba o app.
4. Conferir depois do `cap sync` que o manifesto final tem `android.permission.POST_NOTIFICATIONS`
   (`android/app/build/intermediates/merged_manifests/debug/AndroidManifest.xml`). Se não tiver, acrescentar no
   `android/app/src/main/AndroidManifest.xml`.
5. Como testar: entrar, mandar interesse, tocar em "Quero"; no Hub, marcar uma visita para o cliente; o aviso
   "Visita marcada" chega. "Sair" no Perfil e marcar outra: não chega.

- [ ] **Step 4: Rodar e commit**

Run: `cd packages/app && bun test && bun x tsc --noEmit && bun run lint && bun fidelity --group app-compra && APP_E2E_PORTA_BASE=3350 bun run test:e2e`
Expected: PASS (na web a flag não liga, então o e2e não muda).

```bash
git add packages/app .gitignore
git commit -m "feat(app): wire visit push, ask once after the interest, document the Firebase steps"
```

---

## PR G — `chore/task-31-g-entrega`

### Task 17: Registro

**Files:**
- Modify: `docs/BACKLOG.md`, `docs/estado-do-projeto.md`
- Modify (vault): `~/Desktop/job/psb/02 - Areas/Projects Dashboard.md`

- [ ] **Step 1: Registro**

- `docs/BACKLOG.md`, linha da 31: entregue (PRs A–F, data), com o que ficou fora (Notificações, push além de visita,
  preferência de aviso na API, web push e iOS, documento personalizado pelo app, validade do comprovante) e o que o
  Gabriel liga (task 30: Firebase, `FCM_SERVICE_ACCOUNT`, `google-services.json`, flag `VITE_PUSH` no APK).
- `docs/estado-do-projeto.md`: as abas Minha compra e Perfil, Meus documentos, o "Sair" e o push atrás da flag.
- Projects Dashboard: o status do DW Aprova.
- ClickUp: comentário na 31 (MCP `clickup-piaf`, folder do DW Aprova). Mover o status é do Gabriel.

- [ ] **Step 2: Commit e PR**

```bash
git add docs
git commit -m "docs: record task 31 delivered and the push switch-on steps"
```

---

## Pipeline (como os cinco agentes usam este plano)

O mesmo protocolo da frente 3 (`scratchpad/pipeline/`: `PROTOCOLO`, `fila`, `decisoes`, `perguntas`, `log`), com as
regras de 19/10 (o Render publica a `main` sozinho; ninguém escreve "@codex").

| Agente | Faz | Não faz |
|---|---|---|
| **Implementador** | Toma as tasks na ordem, uma worktree por PR (`.worktrees/task-31-<letra>`), TDD, commit, push, abre a PR depois do `revisar-pr`. A e B começam já; C espera o merge da PR A da 29; D espera A, B e C; E espera D e a PR F da 29; F espera D. | Mesclar; escrever "@codex". |
| **Revisor** | A cada head novo: `revisar-pr` sobre o diff, os comentários do Codex se houver, veredito `<!-- revisor head=SHA veredito=APROVADO|MUDANCAS -->`. | Corrigir código. |
| **Aprovador** | Mescla com veredito APROVADO no head atual, placar VERDE e o `/version` conferido. PR C só com o ok do Gabriel no desenho. Nenhuma PR tem migration; se aparecer, segue a regra do `CLAUDE.md`. | Mesclar a C sem o ok do Gabriel. |
| **Testes** | Em cada head: a bateria da API com a trava, `bun test`/`tsc`/lint/régua e o e2e do app com `APP_E2E_PORTA_BASE=3350`, e a prova do vermelho da Task 7. Placar `<!-- testes head=SHA resultado=VERDE|VERMELHO -->`. | Mudar teste para passar. |
| **Comunicação** | `BACKLOG.md`, `estado-do-projeto.md`, ClickUp da 31 (comentário) e Projects Dashboard a cada PR aberta ou mesclada; junta o que só o Gabriel responde. | Decidir pelo Gabriel; mover status no ClickUp. |

**Paradas que esperam o Gabriel:** o ok no desenho da PR C; a task 30 (Firebase, `FCM_SERVICE_ACCOUNT`,
`google-services.json`) para o push chegar de verdade; o APK com `VITE_PUSH=true`. Nenhuma outra decisão.
