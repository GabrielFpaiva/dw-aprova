# Task 29, frente 3 — o app do cliente: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Neste repo a execução é o pipeline de cinco agentes** (ver "Pipeline" no fim): o implementador toma as tasks
> na ordem, uma PR por letra (A–F); o revisor, o aprovador, o de testes e o de comunicação trabalham em cima das PRs.

**Goal:** criar o `packages/app` e entregar, de ponta a ponta contra a API, a entrada pelo CPF com código no e-mail,
a análise e o explorar com o registro de interesse, na web (Vercel) e num APK de teste.

**Architecture:** a API ganha o aceite dos termos e passa a iniciar a jornada na verificação do código. O app é uma
SPA Vite + React com rotas do TanStack Router que seguem o `GET /jornada` (o app nunca deduz a próxima tela), um
cliente `fetch` com refresh de uma promessa só, e o TanStack Query para os dados. As telas são componentes
puros com story e passam pela régua de fidelidade contra o `design/dw-aprova-e-hub.pen`.

**Tech Stack:** Bun, Hono, Drizzle, Postgres (5437), zod 4 na API; Vite, React 19.2.8, TanStack Router e Query,
Tailwind 4, Storybook 10 (`@storybook/react-vite`), Playwright, Capacitor (Android) no app; Next 16 no site.

**Spec:** `docs/superpowers/specs/2026-10-16-task-29-app-do-cliente-design.md`

## Global Constraints

- Testes da API **só de dentro de `packages/api`** (`bun test`), com o Postgres na 5437. Nunca `bun run test` da raiz:
  o `.env` da raiz é o banco remoto.
- Bateria da API com a trava do 5437 quando houver mais de um agente: `mkdir /tmp/dw-aprova-5437.lock` como mutex,
  `rmdir` no fim (lição de 09/10).
- Commits em inglês, sem `Co-Authored-By`, sem `Claude-Session:`, sem rodapé de atribuição na PR. O último commit de
  cada push tem autor e committer `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`.
- Toda PR passa pelo `.claude/skills/revisar-pr/SKILL.md` antes de abrir e antes de cada push que muda código.
  **Nunca escrever "@codex"** em PR (a cota é do P.O.; o Gabriel dispara).
- Import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime
  para design:paramtypes`. `biome check --write` só nos caminhos tocados.
- Domínio em português, infraestrutura em inglês, todo texto para o usuário em português.
- `TERMOS_VIGENTES = '2026-10'`.
- Portas do app: dev 3300, Storybook 6007, e2e 3310 (app), 3311 (API), 3312 (Supabase de mentira), 3313 (leitor do
  código). O site usa 3000/3100/3200 e o e2e do percurso 3200–3202: não reaproveitar.
- `APP_DO_CLIENTE_ABERTO` segue `false` em produção. Migration em produção só com o ok do Gabriel (o Actions está
  parado por cobrança; o caminho é o mesmo da 0073: `drizzle-kit migrate` no pooler, feito por ele ou com o ok dele).
- A Vercel publica só a `main` (`git.deploymentEnabled`), também no projeto do app.
- O app é desenhado em 390 × 844; nada de rolagem horizontal; respeitar `env(safe-area-inset-*)`.
- Divergência da régua se resolve com token, nunca com valor arbitrário do Tailwind (`p-[18px]`). Valor do pen fora da
  escala é achado contra o pen.

## Review Focus

1. **Duas abas, ou dois pedidos com o token vencido ao mesmo tempo.** Um refresh só; a segunda aba lê o refresh do
   cofre na hora da renovação, nunca uma cópia velha (senão o reuso derruba todas as sessões). Testes na Task 7.
2. **Rede caída durante a renovação.** Erro de rede não apaga a sessão; só `SESSAO_INVALIDA` apaga. Teste na Task 7.
3. **Recarregar a página na tela do código.** O desafio e o CPF vivem só em memória: recarregar volta para o CPF,
   sem tela quebrada. Teste na Task 11 (guarda da rota) e no e2e da Task 13.
4. **Colar o CPF com pontos ou o código com espaço ("123 456").** Normaliza antes de enviar. Testes na Task 11.
5. **API à frente do app (tela ou código de erro novo).** Tela desconhecida vai para o explorar; código desconhecido
   cai na mensagem genérica; nunca tela em branco. Testes nas Tasks 8 e 9.

Também: duplo toque nos botões que chamam a API (o botão fica ocupado enquanto o pedido está em voo — Tasks 12, 16).

## Rulings do plano (decididos aqui, contra a spec)

- **R1.** `aceite` fica opcional no zod do `IdentificarCliente`, e a ausência dá 422 `TERMOS_DESATUALIZADOS` como a
  spec manda. Obrigatório no zod daria 400 `ENTRADA_INVALIDA`. Custo se errado: um `if` a mais no usecase.
- **R2.** A régua do app é um segundo `fidelity.config.json` em `packages/app` (o motor já procura o config subindo da
  pasta atual). Já registrado na spec.
- **R3.** As telas 06, 07, 13, 16 e 17 do pen prometem o que a API não tem (nível "Prata", "Olá, Maria" sem nome no
  cadastro, "Compatíveis com você", parcela estimada, WhatsApp da corretora, interesse sem preferência de andar). A
  PR B ajusta essas telas ao que existe, junto das quatro novas, e o Gabriel aprova tudo junto. Custo se errado:
  redesenhar de novo depois.
- **R4.** 06 e 07 são reação local da tela 05 ao `POST /jornada/credito` (como as telas de celebração no
  `CLAUDE.md`), não telas da jornada. Hoje o crédito sempre libera (task 58), então a 07 só aparece quando o bureau
  voltar.
- **R5.** O desafio e o CPF ficam só em memória (CPF é dado pessoal; o `sessionStorage` sobrevive a recarga e a
  extensões). Recarregar no meio da entrada recomeça no CPF.

## Mapa de arquivos

**API (PR A)**
- Create `packages/api/src/identificacao/objects/termos.ts` — `TERMOS_VIGENTES` e `AceiteSchema`, sem alias de import
  (o app e o site importam por caminho relativo).
- Modify `packages/api/src/identificacao/entities/DesafioDeIdentificacao.ts` — guarda o aceite.
- Modify `packages/api/src/shared/db/drizzle/schema/identificacao.ts` e `schema/cliente.ts` — duas colunas em cada.
- Create `packages/api/src/shared/db/drizzle/migrations/0074_termos_aceitos.sql` (gerada pelo drizzle-kit).
- Modify `packages/api/src/identificacao/repositories/DrizzleDesafioRepository.ts` — grava as colunas.
- Modify `packages/api/src/identificacao/usecases/IdentificarCliente.ts`, `errors/index.ts`, `handlers/external.ts`.
- Modify `packages/api/src/shared/auditoria/acoes.ts` — `termosVersao` e `jornadaIniciada`.
- Modify `packages/api/src/cliente/repositories/{ClienteRepository,DrizzleClienteRepository,MockClienteRepository}.ts`
  — `registrarAceiteDosTermos`.
- Modify `packages/api/src/jornada/repositories/{JornadaRepository,DrizzleJornadaRepository,MockJornadaRepository}.ts`
  — `iniciarSeAusente`.
- Modify `packages/api/src/identificacao/usecases/VerificarCodigo.ts`.
- Modify os testes que chamam a identificação: `IdentificarCliente.test.ts`, `Identificacao.http.test.ts`,
  `PortaDoApp.http.test.ts`, e `VerificarCodigo.test.ts`.

**Site (PR A)**
- Create `packages/site/app/(marketing)/termos/page.tsx` e `packages/site/components/termos/Termos.tsx`.
- Modify `packages/site/lib/site.ts` (`ROTAS_PUBLICAS`), `packages/site/app/sitemap.ts` (prioridade).

**Pen (PR B)**
- Modify `design/dw-aprova-e-hub.pen`; Create `design/telas-app/*.png` (alvos da régua do app).

**App (PRs C–F)** — tudo em `packages/app/`:
```
package.json  project.json  tsconfig.json  vite.config.ts  index.html  vercel.json  capacitor.config.ts
fidelity.config.json  playwright.config.ts  README.md  .storybook/{main.ts,preview.tsx}
src/main.tsx  src/estilos.css  src/contexto.ts
src/api/{cofre.ts,cofreNativo.ts,cofreDaPlataforma.ts,sessao.ts,cliente.ts,erros.ts,rotasDaApi.ts,tipos.ts}
src/lib/{telas.ts,mascaras.ts,dinheiro.ts}
src/entrada/fluxo.ts
src/rotas/arvore.tsx
src/ui/{Tela.tsx,Botao.tsx,Campo.tsx,CaixasDoCodigo.tsx,Faixa.tsx,BarraDeBaixo.tsx,BarraDeApp.tsx,Aviso.tsx}
src/telas/<Tela>.tsx + <Tela>.stories.tsx  (Abertura, Consentimento, Cpf, Email, Codigo, FaleComADw,
            Analisando, ResultadoPodeContinuar, ResultadoPrecisaAvaliar, Explorar, Detalhe, ConfirmarInteresse, Erro)
e2e/{entrada.spec.ts,explorar.spec.ts,apoio.ts}
```
- Modify `packages/api/scripts/api-percurso.ts` — leitor do último código na porta 3313 (só no script de e2e).

---

## PR A — `feat/task-29-app-a-termos-e-jornada`

Worktree `.worktrees/task-29-a`, branch a partir da `main`.

### Task 1: O desafio guarda o aceite dos termos

**Files:**
- Create: `packages/api/src/identificacao/objects/termos.ts`
- Modify: `packages/api/src/identificacao/objects/index.ts`
- Modify: `packages/api/src/identificacao/entities/DesafioDeIdentificacao.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/identificacao.ts`, `packages/api/src/shared/db/drizzle/schema/cliente.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0074_termos_aceitos.sql` (+ snapshot e journal gerados)
- Modify: `packages/api/src/identificacao/repositories/DrizzleDesafioRepository.ts`
- Test: `packages/api/src/identificacao/entities/DesafioDeIdentificacao.test.ts`, `packages/api/src/identificacao/repositories/Repositorios.test.ts`

**Interfaces:**
- Produces: `TERMOS_VIGENTES: '2026-10'`; `AceiteSchema = z.object({ versao: z.string().min(1).max(16) })`;
  `DesafioDeIdentificacao.abrir({ cpf, clienteId, destino, agora, termosVersao: string })`; props
  `termosVersao: string | null`, `termosAceitosEm: Date | null`; getter `aceite: { versao: string; em: Date } | null`.

- [ ] **Step 1: Escrever o teste da entidade**

Em `DesafioDeIdentificacao.test.ts`, acrescentar (e passar `termosVersao: TERMOS_VIGENTES` em toda chamada de
`abrir` que já existe no arquivo):

```ts
import { TERMOS_VIGENTES } from '@identificacao/objects'

describe('aceite dos termos (task 29, frente 3)', () => {
	it('o desafio nasce com a versão aceita e a hora do aceite', () => {
		const agora = new Date('2026-10-16T12:00:00Z')
		const d = DesafioDeIdentificacao.abrir({
			cpf: '52998224725',
			clienteId: null,
			destino: null,
			agora,
			termosVersao: TERMOS_VIGENTES,
		})
		expect(d.aceite).toEqual({ versao: '2026-10', em: agora })
		expect(d.props()).toMatchObject({ termosVersao: '2026-10', termosAceitosEm: agora })
	})

	it('o desafio de antes da frente 3, restaurado sem aceite, não inventa um', () => {
		const d = DesafioDeIdentificacao.restore({
			...DesafioDeIdentificacao.abrir({
				cpf: '52998224725',
				clienteId: null,
				destino: null,
				agora: new Date(),
				termosVersao: TERMOS_VIGENTES,
			}).props(),
			termosVersao: null,
			termosAceitosEm: null,
		})
		expect(d.aceite).toBeNull()
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao/entities/DesafioDeIdentificacao.test.ts`
Expected: FAIL — `TERMOS_VIGENTES` não existe em `@identificacao/objects`.

- [ ] **Step 3: Implementar**

`packages/api/src/identificacao/objects/termos.ts`:

```ts
import { z } from 'zod'

/**
 * A versão dos termos que o app mostra na 03 · Consentimento e que a página `/termos` do site publica (task 29,
 * frente 3). Mudou o texto, muda a versão: o app de antes passa a receber `TERMOS_DESATUALIZADOS` e mostra a 03 de
 * novo. Sem import com alias: o app e o site leem este arquivo por caminho relativo.
 */
export const TERMOS_VIGENTES = '2026-10'

export const AceiteSchema = z.object({ versao: z.string().min(1).max(16) })
```

Em `objects/index.ts`: `export * from './termos'`.

Na entidade: acrescentar `termosVersao: string | null` e `termosAceitosEm: Date | null` em `DesafioProps`; dois campos
`private readonly termosVersao: string | null` e `private readonly termosAceitosEm: Date | null` no fim do construtor;
`abrir` recebe `termosVersao: string` e passa `termosVersao, agora`; `restore` passa `p.termosVersao, p.termosAceitosEm`;
`props()` devolve os dois; e o getter:

```ts
	/** O aceite que abriu o desafio. Nulo só nos desafios de antes da frente 3. */
	get aceite(): { versao: string; em: Date } | null {
		return this.termosVersao && this.termosAceitosEm ? { versao: this.termosVersao, em: this.termosAceitosEm } : null
	}
```

Atualizar toda chamada de `DesafioDeIdentificacao.abrir` fora do teste (`IdentificarCliente.ts` passa
`termosVersao: TERMOS_VIGENTES` por enquanto; a Task 2 troca pelo valor do pedido) e nos testes
(`VerificarCodigo.test.ts`, `InformarContato.test.ts`, `ReenviarCodigo`, `Repositorios.test.ts`,
`enviarCodigoDoDesafio.test.ts`): `rg -n "DesafioDeIdentificacao.abrir" packages/api/src`.

- [ ] **Step 4: Schema e migration**

Em `schema/identificacao.ts`, dentro de `desafioDeIdentificacao`, depois de `enviadoEm`:

```ts
		/** A versão dos termos aceita na 03 · Consentimento (task 29, frente 3). Nula nos desafios de antes. */
		termosVersao: varchar('termos_versao', { length: 16 }),
		termosAceitosEm: timestamp('termos_aceitos_em', { withTimezone: true }),
```

Em `schema/cliente.ts`, dentro de `cliente`, as mesmas duas colunas com o comentário "O último aceite dos termos
do app, copiado do desafio na verificação (task 29, frente 3). Nulo para quem nunca entrou no app."

Gerar: `cd packages/api && bun x drizzle-kit generate --config=drizzle.config.ts --name termos_aceitos`.
Expected: `0074_termos_aceitos.sql` com exatamente quatro `ALTER TABLE ... ADD COLUMN`, todas anuláveis.

- [ ] **Step 5: Repositório**

Em `DrizzleDesafioRepository.save`, o `values(p)` já leva as colunas novas (props com o mesmo nome). Não pôr
`termosVersao` no `set` do conflito: o aceite é do desafio aberto e não muda.

No `Repositorios.test.ts`, no teste de ida e volta do desafio no Drizzle, acrescentar
`expect(lido?.aceite?.versao).toBe(TERMOS_VIGENTES)`.

- [ ] **Step 6: Aplicar no banco local e rodar**

Run: `cd packages/api && DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts && bun test src/identificacao`
Expected: PASS em toda a pasta `identificacao`.

- [ ] **Step 7: Commit**

```bash
git add packages/api/src/identificacao packages/api/src/shared/db/drizzle
git commit -m "feat(api): the identification challenge keeps the accepted terms version"
```

### Task 2: `IdentificarCliente` exige o aceite vigente

**Files:**
- Modify: `packages/api/src/identificacao/usecases/IdentificarCliente.ts`
- Modify: `packages/api/src/identificacao/errors/index.ts`
- Modify: `packages/api/src/identificacao/handlers/external.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Test: `packages/api/src/identificacao/usecases/IdentificarCliente.test.ts`, `packages/api/src/identificacao/handlers/Identificacao.http.test.ts`, `packages/api/src/shared/http/middlewares/PortaDoApp.http.test.ts`

**Interfaces:**
- Consumes: `TERMOS_VIGENTES`, `AceiteSchema` (Task 1).
- Produces: `POST /clientes/identificacao { cpf, codigoCorretor?, aceite?: { versao } }`; 422
  `{ error: 'TERMOS_DESATUALIZADOS' }` sem aceite ou com versão diferente da vigente.

- [ ] **Step 1: Testes que falham**

Em `IdentificarCliente.test.ts`, criar `const ACEITE = { versao: TERMOS_VIGENTES }` e passar `aceite: ACEITE` em todas
as 14 chamadas de `identificar.execute(...)`. Acrescentar:

```ts
	describe('aceite dos termos (task 29, frente 3)', () => {
		it('sem aceite: TERMOS_DESATUALIZADOS, e nenhum desafio nasce', async () => {
			const erro = (await tryCatchAsync(() => identificar.execute({ cpf: CPF_NOVO }, {}))).error as {
				code?: string
			}
			expect(erro?.code).toBe('TERMOS_DESATUALIZADOS')
			expect(await db.select().from(desafioDeIdentificacao)).toHaveLength(0)
		})

		it('versão velha: TERMOS_DESATUALIZADOS', async () => {
			const erro = (
				await tryCatchAsync(() => identificar.execute({ cpf: CPF_NOVO, aceite: { versao: '2025-01' } }, {}))
			).error as { code?: string }
			expect(erro?.code).toBe('TERMOS_DESATUALIZADOS')
		})

		it('o desafio guarda a versão, e a auditoria também', async () => {
			await identificar.execute({ cpf: CPF_NOVO, aceite: ACEITE }, {})
			const [linha] = await db.select().from(desafioDeIdentificacao)
			expect(linha?.termosVersao).toBe(TERMOS_VIGENTES)
			const [evento] = await eventosDe('identificar_cliente')
			expect(evento?.dados).toMatchObject({ termosVersao: TERMOS_VIGENTES })
		})
	})
```

Em `Identificacao.http.test.ts`, passar `aceite: { versao: TERMOS_VIGENTES }` nas 7 chamadas a
`/clientes/identificacao` e acrescentar:

```ts
	it('sem aceite: 422 TERMOS_DESATUALIZADOS', async () => {
		const r = await post('/clientes/identificacao', { cpf: CPF_NOVO })
		expect(r.status).toBe(422)
		expect(await r.json()).toEqual({ error: 'TERMOS_DESATUALIZADOS' })
	})
```

Em `PortaDoApp.http.test.ts`, o corpo de `/clientes/identificacao` (linha do `ESCRITAS_DO_APP` e as chamadas
diretas) passa a levar `aceite: { versao: TERMOS_VIGENTES }`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao/usecases/IdentificarCliente.test.ts src/identificacao/handlers`
Expected: FAIL nos três testes novos de aceite (o usecase ainda ignora o campo).

- [ ] **Step 3: Implementar**

`errors/index.ts`: acrescentar ao `ApplicationErrors`:

```ts
	/** Sem aceite, ou aceite de outra versão dos termos (task 29, frente 3): o app mostra a 03 de novo. */
	| 'TERMOS_DESATUALIZADOS'
```

`IdentificarCliente.ts`:

```ts
export const IdentificarClienteInputSchema = z.object({
	cpf: CPFSchema,
	/** Aceito para o app de antes não quebrar; quem usa é o `VerificarCodigo`, onde o cliente nasce. */
	codigoCorretor: z.string().min(1).max(16).optional(),
	/**
	 * O aceite da 03 · Consentimento. Opcional no schema de propósito: a ausência é a mesma recusa da versão velha
	 * (`TERMOS_DESATUALIZADOS`, 422), e não um 400 `ENTRADA_INVALIDA` que o app não saberia tratar.
	 */
	aceite: AceiteSchema.optional(),
})
```

No começo do `handle`, antes do limite:

```ts
		if (input.aceite?.versao !== TERMOS_VIGENTES)
			throw new BaseError<ApplicationErrors>('TERMOS_DESATUALIZADOS')
```

`DesafioDeIdentificacao.abrir({ ..., termosVersao: input.aceite.versao })`, e `termosVersao: input.aceite.versao` no
`dados` dos três `auditar`.

`acoes.ts`, em `identificar_cliente`: `termosVersao: z.string().optional(),` (opcional: os eventos de antes não têm).

`handlers/external.ts`: `TERMOS_DESATUALIZADOS: 422` só no `erros` de `/clientes/identificacao` (as outras rotas
não lançam):

```ts
	rota.post('/clientes/identificacao', IdentificarCliente, {
		middlewares,
		status: 202,
		erros: { ...ERROS_DO_DESAFIO, TERMOS_DESATUALIZADOS: 422 },
	})
```

- [ ] **Step 4: Rodar**

Run: `cd packages/api && bun test src/identificacao src/shared/http/middlewares/PortaDoApp.http.test.ts src/shared/auditoria`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/api/src
git commit -m "feat(api): identification requires the current terms acceptance"
```

### Task 3: A verificação copia o aceite para o cliente e inicia a jornada

**Files:**
- Modify: `packages/api/src/cliente/repositories/ClienteRepository.ts`, `DrizzleClienteRepository.ts`, `MockClienteRepository.ts`
- Modify: `packages/api/src/jornada/repositories/JornadaRepository.ts`, `DrizzleJornadaRepository.ts`, `MockJornadaRepository.ts`
- Modify: `packages/api/src/identificacao/usecases/VerificarCodigo.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Test: `packages/api/src/identificacao/usecases/VerificarCodigo.test.ts`, `packages/api/src/identificacao/handlers/Identificacao.http.test.ts`, `packages/api/src/jornada/repositories/JornadaRepository.test.ts`

**Interfaces:**
- Consumes: `DesafioDeIdentificacao.aceite` (Task 1).
- Produces: `ClienteRepository.registrarAceiteDosTermos(clienteId: string, aceite: { versao: string; em: Date }, tx: Transaction): Promise<void>`;
  `JornadaRepository.iniciarSeAusente(jornada: Jornada, tx: Transaction): Promise<boolean>`; depois do código certo,
  `GET /jornada` responde 200 com `estado: 'CPF_INFORMADO'`.

- [ ] **Step 1: Testes que falham**

`JornadaRepository.test.ts` (o contrato roda no Mock e no Drizzle; seguir o formato do arquivo):

```ts
	it('iniciarSeAusente grava a primeira e ignora a segunda do mesmo cliente', async () => {
		const primeira = Jornada.create({ clienteId: CLIENTE_ID })
		const segunda = Jornada.create({ clienteId: CLIENTE_ID })
		expect(await comTransacao(tx => repo.iniciarSeAusente(primeira, tx))).toBe(true)
		expect(await comTransacao(tx => repo.iniciarSeAusente(segunda, tx))).toBe(false)
		expect((await repo.findByClienteId(CLIENTE_ID))?.id.value).toBe(primeira.id.value)
	})
```

(`comTransacao` é o helper de transação que o arquivo já usa; se não houver, usar `db.transaction(tx => ...)` no
Drizzle e `{} as Transaction` no Mock, como os outros testes de `ForUpdate`.)

`VerificarCodigo.test.ts`: acrescentar `JORNADA_REGISTRY` aos `registries`, `termosVersao: TERMOS_VIGENTES` no
helper `desafio(...)`, e:

```ts
	describe('aceite e jornada (task 29, frente 3)', () => {
		it('CPF desconhecido: o cliente nasce com o aceite e com a jornada em CPF_INFORMADO', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			const r = await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
			const [novo] = await db.select().from(cliente).where(eq(cliente.id, r.clienteId))
			expect(novo?.termosVersao).toBe(TERMOS_VIGENTES)
			expect(novo?.termosAceitosEm).toBeInstanceOf(Date)
			const [j] = await db.select().from(jornada).where(eq(jornada.clienteId, r.clienteId))
			expect(j?.estado).toBe('CPF_INFORMADO')
		})

		it('CPF conhecido sem jornada (cadastrado no Hub): ganha a jornada e o aceite', async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
			await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})
			const [j] = await db.select().from(jornada).where(eq(jornada.clienteId, CLIENTE_ID))
			expect(j?.estado).toBe('CPF_INFORMADO')
			const [c] = await db.select().from(cliente).where(eq(cliente.id, CLIENTE_ID))
			expect(c?.termosVersao).toBe(TERMOS_VIGENTES)
		})

		it('CPF conhecido com jornada adiantada: a jornada não volta ao começo', async () => {
			await semearCliente()
			await db.update(cliente).set({ email: 'maria@gmail.com' }).where(eq(cliente.id, CLIENTE_ID))
			await db
				.insert(jornada)
				.values({ id: crypto.randomUUID(), clienteId: CLIENTE_ID, estado: 'PODE_CONTINUAR' })
			const desafioId = await desafio(CPF_CONHECIDO, CLIENTE_ID, 'maria@gmail.com')
			await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_CONHECIDO }, {})
			const linhas = await db.select().from(jornada).where(eq(jornada.clienteId, CLIENTE_ID))
			expect(linhas).toHaveLength(1)
			expect(linhas[0]?.estado).toBe('PODE_CONTINUAR')
		})

		it('o código errado não inicia jornada', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			await tryCatchAsync(() => verificar.execute({ desafioId, codigo: '000000', cpf: CPF_NOVO }, {}))
			expect(await db.select().from(jornada)).toHaveLength(0)
		})

		it('o evento diz se a jornada nasceu', async () => {
			const desafioId = await desafio(CPF_NOVO, null, 'maria@gmail.com')
			await verificar.execute({ desafioId, codigo: '123456', cpf: CPF_NOVO }, {})
			const [evento] = await eventosDe('verificar_codigo')
			expect(evento?.dados).toMatchObject({ jornadaIniciada: true })
		})
	})
```

`Identificacao.http.test.ts`, no teste "só o código certo dá o token, e ele abre a jornada como antes": trocar o
trecho que espera 404 e semeia a jornada à mão por:

```ts
		// Desde a frente 3 a jornada nasce na verificação: o token abre o GET /jornada direto.
		const jornada = await app.request('/jornada', { headers: { authorization: `Bearer ${token}` } })
		expect(jornada.status).toBe(200)
		expect(await jornada.json()).toMatchObject({ estado: 'CPF_INFORMADO', telaAtual: '05-analisando' })
```

(e tirar o import de `jornadaTabela`/`EstadoJornada` se ficarem sem uso).

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/api && bun test src/identificacao src/jornada/repositories`
Expected: FAIL — `iniciarSeAusente` não existe; a jornada não nasce; o HTTP dá 404.

- [ ] **Step 3: Repositórios**

`JornadaRepository.ts`:

```ts
	/**
	 * Grava a jornada só se o cliente ainda não tem uma (task 29, frente 3: ela nasce na verificação do código). Diz se
	 * gravou. Sem exceção na disputa: o `on conflict do nothing` não aborta a transação de quem chama, como a
	 * violação de unicidade abortaria no Postgres.
	 */
	abstract iniciarSeAusente(jornada: Jornada, tx: Transaction): Promise<boolean>
```

`DrizzleJornadaRepository.ts`:

```ts
	async iniciarSeAusente(entity: Jornada, tx: Transaction): Promise<boolean> {
		const linhas = await tx
			.insert(jornadaTable)
			.values({
				id: entity.id.value,
				clienteId: entity.clienteId.value,
				estado: entity.estado,
				documentosEnviados: entity.documentosEnviados,
			})
			.onConflictDoNothing({ target: jornadaTable.clienteId })
			.returning({ id: jornadaTable.id })
		return linhas.length > 0
	}
```

`MockJornadaRepository.ts`:

```ts
	async iniciarSeAusente(jornada: Jornada): Promise<boolean> {
		if (await this.findByClienteId(jornada.clienteId.value)) return false
		await this.save(jornada)
		return true
	}
```

`ClienteRepository.ts`:

```ts
	/** O aceite mais recente dos termos do app (task 29, frente 3). Sobrescreve o anterior. */
	abstract registrarAceiteDosTermos(
		clienteId: string,
		aceite: { versao: string; em: Date },
		tx: Transaction,
	): Promise<void>
```

`DrizzleClienteRepository.ts`:

```ts
	async registrarAceiteDosTermos(
		clienteId: string,
		aceite: { versao: string; em: Date },
		tx: Transaction,
	): Promise<void> {
		await tx
			.update(clienteTable)
			.set({ termosVersao: aceite.versao, termosAceitosEm: aceite.em, updatedAt: new Date() })
			.where(eq(clienteTable.id, clienteId))
	}
```

`MockClienteRepository.ts`: um `readonly aceites = new Map<string, { versao: string; em: Date }>()` e
`async registrarAceiteDosTermos(clienteId, aceite) { this.aceites.set(clienteId, aceite) }`.

- [ ] **Step 4: Usecase**

`VerificarCodigo.ts`: injetar `JornadaRepository` (último parâmetro do construtor, com o `biome-ignore`), importar
`Jornada` de `@jornada/entities`, e logo depois de `const { clienteId, novo } = alvo`:

```ts
			const aceite = desafio.aceite
			if (aceite) await this.clientes.registrarAceiteDosTermos(clienteId, aceite, tx)
			// desde a task 58 nada mais inicia a jornada: sem ela, o GET /jornada do app dá 404 (frente 3, decisão 8)
			const jornadaIniciada = await this.jornadas.iniciarSeAusente(Jornada.create({ clienteId }), tx)
```

e `jornadaIniciada` no `dados` do `auditar`. Atualizar o comentário da classe com um parágrafo: "**A jornada nasce
aqui** (frente 3): para o cliente novo e para o que já existe sem jornada; a que já existe não volta ao começo."

`acoes.ts`: `verificar_codigo: z.object({ desafioId: z.string(), novo: z.boolean(), corretorId: z.string().optional(), jornadaIniciada: z.boolean().optional() }),`

Se algum teste que resolve `VerificarCodigo` quebrar com "TypeInfo not known" ou token não registrado, acrescentar
`JORNADA_REGISTRY` aos `registries` dele.

- [ ] **Step 5: Rodar a bateria inteira da API**

Run: `cd packages/api && bun test > /tmp/api-a.txt 2>&1; tail -5 /tmp/api-a.txt && bun x tsc --noEmit -p .`
Expected: 0 fail; tsc limpo.

- [ ] **Step 6: Prova do vermelho**

Comentar a linha do `iniciarSeAusente` no `VerificarCodigo`, rodar `bun test src/identificacao/handlers` e ver o
teste HTTP falhar com 404; descomentar.

- [ ] **Step 7: Commit**

```bash
git add packages/api/src
git commit -m "feat(api): verification copies the terms acceptance and starts the journey"
```

### Task 4: Página `/termos` no site

**Files:**
- Create: `packages/site/app/(marketing)/termos/page.tsx`
- Create: `packages/site/components/termos/Termos.tsx`
- Modify: `packages/site/lib/site.ts`, `packages/site/app/sitemap.ts`
- Test: `packages/site/lib/termos.test.ts`

**Interfaces:**
- Consumes: `TERMOS_VIGENTES` de `packages/api/src/identificacao/objects/termos.ts` (caminho relativo).
- Produces: rota pública `/termos`, com `data-versao` igual a `TERMOS_VIGENTES`.

- [ ] **Step 1: Teste que falha**

`packages/site/lib/termos.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { TERMOS_VIGENTES } from '../../api/src/identificacao/objects/termos'
import { ROTAS_PUBLICAS } from './site'

describe('termos do app (task 29, frente 3)', () => {
	it('a página existe e é rota pública', () => {
		expect(ROTAS_PUBLICAS).toContain('/termos')
	})

	it('a página publica a mesma versão que a API exige', () => {
		const fonte = readFileSync(join(import.meta.dir, '..', 'components', 'termos', 'Termos.tsx'), 'utf8')
		expect(fonte).toContain('TERMOS_VIGENTES')
		expect(TERMOS_VIGENTES).toBe('2026-10')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/site && bun test lib/termos.test.ts`
Expected: FAIL — `/termos` fora de `ROTAS_PUBLICAS`; arquivo inexistente.

- [ ] **Step 3: Implementar**

`lib/site.ts`: `export const ROTAS_PUBLICAS = ['/', '/como-funciona', '/colaboradores', '/duvidas', '/termos'] as const`.
`app/sitemap.ts`: `'/termos': 0.3` no `PRIORIDADE`.

`app/(marketing)/termos/page.tsx`:

```tsx
import type { Metadata } from 'next'
import { Barra } from '@/components/hero/Barra'
import { Termos } from '@/components/termos/Termos'

export const metadata: Metadata = {
	title: 'Termos de uso e privacidade do app — DW Imóveis JP',
	description: 'Que dados o app da DW pede, para que servem, com quem são compartilhados e como pedir a exclusão.',
	alternates: { canonical: '/termos' },
}

/** O texto que a 03 · Consentimento do app linka (task 29, frente 3). Server Component puro. */
export default function PaginaDosTermos() {
	return (
		<main className="lp lp-interna">
			<div className="lp-barra">
				<Barra tom="escuro" />
			</div>
			<Termos />
		</main>
	)
}
```

`components/termos/Termos.tsx` (o texto é o rascunho aprovado pelo Gabriel na revisão da PR; ele pode trocar
palavras, mas as seções ficam):

```tsx
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'
import { WHATSAPP } from '@/lib/conteudo'

/**
 * Rascunho escrito na frente 3 da task 29 e aprovado pelo Gabriel. Antes de abrir o app em produção, passa por
 * alguém da DW ou por um advogado (spec, decisão 7). Mudou o texto, muda o `TERMOS_VIGENTES` na API.
 */
export function Termos() {
	return (
		<article className="termos" data-versao={TERMOS_VIGENTES}>
			<h1>Termos de uso e privacidade do app</h1>
			<p>
				Estes termos valem para o aplicativo da DW Imóveis JP. Ao tocar em “Autorizo” na tela de
				autorização, você concorda com o que está escrito aqui.
			</p>

			<h2>Que dados pedimos</h2>
			<p>
				O seu CPF e o seu e-mail. Se você já é cliente da DW, usamos também o telefone que o seu corretor
				cadastrou.
			</p>

			<h2>Para que servem</h2>
			<ul>
				<li>Confirmar que é você, com um código mandado para o seu e-mail.</li>
				<li>Mostrar os imóveis que combinam com o seu perfil.</li>
				<li>Levar o seu interesse num imóvel ao corretor e ao correspondente bancário da DW.</li>
			</ul>

			<h2>Com quem compartilhamos</h2>
			<p>
				Só com a equipe da DW que cuida da sua compra: o corretor e o correspondente bancário. Não vendemos
				nem repassamos os seus dados para mais ninguém.
			</p>

			<h2>Por quanto tempo guardamos</h2>
			<p>
				Enquanto você for cliente da DW e pelo tempo que a lei exigir depois disso. O código do e-mail vale
				10 minutos, e o acesso ao app vence depois de 30 dias sem uso.
			</p>

			<h2>Como pedir a exclusão</h2>
			<p>
				Fale com a DW pelo <a href={WHATSAPP}>WhatsApp</a> e peça para apagar os seus dados. Respondemos
				em até 15 dias.
			</p>

			<p className="termos-versao">Versão {TERMOS_VIGENTES}</p>
		</article>
	)
}
```

Estilo: um bloco `.termos` no CSS da landing (`app/globals.css`, perto de `.lp-interna`) com largura máxima de
leitura (`max-width: 42rem`), margens e tipografia dos tokens já usados nas páginas internas. Nada de cor nova.

- [ ] **Step 4: Rodar**

Run: `cd packages/site && bun test lib && bun x tsc --noEmit`
Expected: PASS; tsc limpo. Conferir a página no `bun run dev` em `http://localhost:3000/termos`.

- [ ] **Step 5: Commit**

```bash
git add packages/site
git commit -m "feat(site): terms page linked from the app consent screen"
```

**Fechar a PR A:** `revisar-pr` no diff, push, PR com o resumo, a migration 0074 (só aditiva) e a lista do que o
Gabriel faz: aplicar a 0074 em produção (com o ok dele) **antes** do deploy da API, e o Manual Deploy no Render.

---

## PR B — `design/task-29-app-b-telas`

Worktree `.worktrees/task-29-b`. Só `design/`. Precisa do app Pen aberto no `.pen` e de alguém para gravar (ver
Step 4).

### Task 5: As telas novas e os ajustes no pen do app

**Files:**
- Modify: `design/dw-aprova-e-hub.pen`
- Create: `design/telas-app/<id>.png` (um por tela da régua do app)

**Interfaces:**
- Produces: ids de nó para as stories e os grupos `app-entrada` e `app-explorar` (anotar os ids novos na PR e no
  `packages/app/fidelity.config.json` da Task 10).

- [ ] **Step 1: Abrir e conferir o documento**

`open -a Pen design/dw-aprova-e-hub.pen` com o `dw-hub.pen` **fechado** (cópia com ids iguais contamina o
documento em memória). Conferir pelo MCP `pencil` (`Get("document", …, {depth:0})`) que as raízes batem com
`bun fidelity:pen list` rodado de `packages/app` depois da Task 10 (ou com o script Python do JSON).

- [ ] **Step 2: Telas novas**, todas 390 × 844, `fill: $bg-warm`, com as instâncias de `C2 · Status Bar` (`lvr9N`),
`C2 · App Bar` (`Z3qyw`), `C2 · Campo` (`O7k1C`) e `C2 · Botao` (`YNOPv`), no padrão da `04 · CPF` (`cRRk4`:
conteúdo com `gap 16`, `padding [16,24,0,24]`, título 32/700 `$ink` com `lineHeight 1.15`, apoio `$ink-soft`, ações
com `padding [0,24,28,24]`):

| Nome no pen | Conteúdo |
|---|---|
| `04B · E-mail` | Título "Qual é o seu e-mail?"; apoio "É para lá que vamos mandar o código de acesso."; Campo "E-mail" / "voce@exemplo.com"; CTA "Continuar". |
| `04C · Código` | Título "Digite o código"; apoio "Mandamos 6 números para m***@gmail.com. Ele vale por 10 minutos."; seis caixas de um dígito (componente novo `C2 · Caixa do código`, 48 × 56, raio e borda do `C2 · Campo`); linha de erro `$warn-text` "Código errado. Restam 4 tentativas." (variante); link "Reenviar código" e a variante "Reenviar em 0:24"; CTA "Entrar". |
| `04D · Fale com a DW` | Título "Falta um passo com a nossa equipe"; apoio "Seu CPF já está com a DW, mas sem e-mail cadastrado. Fale com a gente pelo WhatsApp e cadastramos para você."; CTA "Falar no WhatsApp"; botão secundário "Voltar". |
| `13 · Explorar — com aviso` | Cópia da `13 · Explorar` ajustada (abaixo) com a faixa no topo do conteúdo: fundo `$warn-soft`, texto `$warn-text`, ícone `lucide/shield-check`: "Em breve você confirma sua identidade por aqui. Enquanto isso, veja os imóveis." |

- [ ] **Step 3: Ajustes nas telas que existem (R3)**

| Tela | Ajuste |
|---|---|
| `03 · Consentimento` (`oG4QT`) | A linha do aceite vira "Autorizo o uso do meu CPF para me identificar e mostrar imóveis do meu perfil." O bloco "Para que serve" vira "Confirmar que é você e mostrar imóveis do seu perfil." |
| `06 · Resultado — pode continuar` (`A96eq`) | Tirar "Seu nível inicial / Prata". Apoio: "Você já pode ver os apartamentos disponíveis." CTA "Ver apartamentos". |
| `07 · Resultado — precisa avaliar` (`LFONu`) | Trocar "O cadastro fica disponível depois dessa conversa." por "Enquanto isso, você já pode ver os apartamentos." CTA "Ver apartamentos". |
| `13 · Explorar` (`m4I76`) | "Olá, Maria" vira "Olá!"; tirar o selo "Nível Prata" e o contador "3"; tirar a seção "Compatíveis com você"; manter "Buscar por bairro" e "Todos os apartamentos / N imóveis". |
| `16 · Detalhe do imóvel` (`y8fQz`) | O bloco "R$ 620 / por mês / Parcela estimada…" vira "A partir de R$ 189.000" (menor valor entre as unidades disponíveis) com "O valor final depende da sua análise."; o CTA vira "Tenho interesse" e some a linha "Abre o WhatsApp da Ana Paula…". |
| `17 · Confirmar interesse` (`Yhmcp`) | Apoio: "Vamos avisar a equipe da DW, e um corretor fala com você pelo WhatsApp."; acima do CTA, a escolha "Qual andar você prefere?" com três opções em pílula: "Térreo", "Andar intermediário", "Último andar" (os rótulos de `packages/site/lib/hub/preferenciaDeAndar.ts`); CTA "Enviar interesse"; "Agora não" fica. |
| `Tab Bar` (`tZABT`) | Variante com Minha compra, Notificações e Perfil desligados (`$ink-mute`) e a legenda "em breve" abaixo do rótulo. |

- [ ] **Step 4: Gravar e conferir**

O Pen não autossalva. Gravar pelo menu (`osascript -e 'tell application "System Events" to tell process "Pen" to
click menu item "Save" of menu 1 of menu bar item "File" of menu bar 1'`). Sem acesso de acessibilidade, gravar pelo
`~/.pencil/backup/<hash>` (o documento em memória) ou pelo script da ponte stdio, como em
`[[pencil-so-grava-em-save-manual]]`: `Print(JSON.stringify(Get(id)))` de cada quadro e reescrever `children` do JSON
com `JSON.stringify(pen, null, 2)` sem `\n` final. Conferir: `git diff --stat design/dw-aprova-e-hub.pen` cresce
(quatro telas ≈ +30 KB) e as raízes novas aparecem no JSON.

- [ ] **Step 5: Exportar os alvos**

Depois da Task 10 existir (o config do app), de dentro de `packages/app`: `bun fidelity:pen export --group app-entrada`
e `--group app-explorar`. Antes dela, exportar à mão pela ponte: `Export([ids],'png','design/telas-app',{scale:1})`.

- [ ] **Step 6: Commit e aprovação**

```bash
git add design/dw-aprova-e-hub.pen design/telas-app
git commit -m "design: app entry screens and adjustments to what the API supports"
```

A PR leva as capturas de cada tela nova e de cada ajuste. **Só mescla com o ok do Gabriel no desenho.** As PRs D e
E esperam esta.

---

## PR C — `feat/task-29-app-c-esqueleto`

Worktree `.worktrees/task-29-c`, a partir da `main` com a PR A mesclada.

### Task 6: O pacote do app sobe

**Files:**
- Create: `packages/app/package.json`, `project.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`,
  `src/estilos.css`, `.gitignore`
- Test: `packages/app/src/lib/fumaca.test.ts`

**Interfaces:**
- Produces: `bun run --cwd packages/app dev` na 3300; `bun test` e `bun x tsc --noEmit` dentro de `packages/app`;
  tokens Tailwind `--color-<nome>` com os 23 tokens de cor do pen.

- [ ] **Step 1: `package.json`**

```json
{
	"name": "@dw-aprova/app",
	"version": "1.0.0",
	"private": true,
	"type": "module",
	"scripts": {
		"dev": "vite --port 3300 --strictPort",
		"build": "vite build",
		"preview": "vite preview --port 3300",
		"tsc": "bun x tsc --noEmit",
		"test": "bun test src",
		"test:e2e": "playwright test",
		"storybook": "storybook dev -p 6007",
		"storybook:build": "storybook build -o ../../design/fidelity-app/storybook-static --quiet",
		"fidelity": "bun ../../scripts/fidelity/run.ts",
		"fidelity:pen": "bun ../../scripts/fidelity/pen.ts"
	}
}
```

Depois, de dentro de `packages/app`, com versões exatas (sem `^`) e o lockfile da raiz commitado:

```bash
bun add --exact react@19.2.8 react-dom@19.2.8 @tanstack/react-router @tanstack/react-query \
  @fontsource/nunito-sans lucide-react @capacitor/core @aparajita/capacitor-secure-storage
bun add --exact -d vite @vitejs/plugin-react tailwindcss @tailwindcss/vite typescript @types/react \
  @types/react-dom @capacitor/cli @capacitor/android storybook @storybook/react-vite @playwright/test@1.56.1
```

e `"@dw-aprova/api": "workspace:*"` em `devDependencies` (como o site: sem isso o "Skip deployment" da Vercel pula o
app quando só um arquivo da API que ele lê muda).

- [ ] **Step 2: Configs**

`tsconfig.json`:

```json
{
	"compilerOptions": {
		"target": "ES2022",
		"lib": ["ES2022", "DOM", "DOM.Iterable"],
		"module": "ESNext",
		"moduleResolution": "bundler",
		"jsx": "react-jsx",
		"strict": true,
		"noEmit": true,
		"skipLibCheck": true,
		"isolatedModules": true,
		"resolveJsonModule": true,
		"types": ["vite/client", "bun-types"]
	},
	"include": ["src", "e2e", ".storybook", "vite.config.ts", "playwright.config.ts", "capacitor.config.ts"]
}
```

`vite.config.ts`:

```ts
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** O app lê `TelaId`, `EstadoJornada` e `TERMOS_VIGENTES` de `packages/api` por caminho relativo: arquivos sem alias. */
export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: { port: 3300, strictPort: true },
	build: { target: 'es2022', sourcemap: true },
})
```

`project.json` (nx), espelhando o do site:

```json
{
	"$schema": "../../node_modules/nx/schemas/project-schema.json",
	"name": "app",
	"sourceRoot": "packages/app/src",
	"projectType": "application",
	"targets": {
		"dev": { "executor": "nx:run-commands", "cache": false, "options": { "command": "bun x vite --port 3300", "cwd": "packages/app" } },
		"build": { "executor": "nx:run-commands", "cache": true, "options": { "command": "bun x vite build", "cwd": "packages/app" } },
		"tsc": { "executor": "nx:run-commands", "cache": true, "options": { "command": "bun x tsc --noEmit", "cwd": "packages/app" } },
		"test": { "executor": "nx:run-commands", "cache": true, "inputs": ["{projectRoot}/src/**/*"], "options": { "command": "bun test src", "cwd": "packages/app" } }
	}
}
```

`index.html`:

```html
<!doctype html>
<html lang="pt-BR">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
		<meta name="theme-color" content="#F4F1EC" />
		<title>DW Imóveis JP</title>
	</head>
	<body>
		<div id="raiz"></div>
		<script type="module" src="/src/main.tsx"></script>
	</body>
</html>
```

`.gitignore`: `dist/`, `android/app/build/`, `test-results/`, `playwright-report/`.

- [ ] **Step 3: Tokens**

`src/estilos.css` — os tokens do pen, com os nomes do pen:

```css
@import 'tailwindcss';

@theme {
	--color-navy: #12284c;
	--color-navy-soft: #eaeff7;
	--color-navy-deep: #0e1b33;
	--color-green: #1e9e5a;
	--color-green-dark: #157a45;
	--color-green-soft: #e4f4ec;
	--color-bg: #f6f7f9;
	--color-bg-warm: #f4f1ec;
	--color-surface: #ffffff;
	--color-surface-warm: #ede9e1;
	--color-text-primary: #16203a;
	--color-text-secondary: #5c6679;
	--color-text-muted: #8a93a5;
	--color-ink: #14213a;
	--color-ink-soft: #5e6577;
	--color-ink-mute: #8b909e;
	--color-border: #d7dce5;
	--color-divider: #e0dbd1;
	--color-ph: #c6ccd6;
	--color-ph-deep: #aeb6c2;
	--color-ph-warm: #dfdad0;
	--color-warn-soft: #fff3df;
	--color-warn-text: #7a5510;
	--font-sans: 'Nunito Sans', system-ui, sans-serif;
}

html,
body,
#raiz {
	height: 100%;
	background: var(--color-bg-warm);
	color: var(--color-ink);
	font-family: var(--font-sans);
	-webkit-text-size-adjust: 100%;
}

/** O app ocupa a tela inteira do aparelho: o topo e o pé respeitam o entalhe e a barra de gestos. */
.topo-seguro {
	padding-top: env(safe-area-inset-top);
}
.pe-seguro {
	padding-bottom: env(safe-area-inset-bottom);
}
```

- [ ] **Step 4: Teste de fumaça e `main.tsx` mínimo**

`src/lib/fumaca.test.ts`:

```ts
import { expect, it } from 'bun:test'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'

it('o app lê os arquivos da API sem alias', () => {
	expect(TelaId.EXPLORAR).toBe('13-explorar')
	expect(TERMOS_VIGENTES).toBe('2026-10')
})
```

`src/main.tsx` provisório (a Task 9 troca pelo router):

```tsx
import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import './estilos.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('index.html sem #raiz')
createRoot(raiz).render(
	<StrictMode>
		<p className="p-6 text-ink">DW Imóveis JP</p>
	</StrictMode>,
)
```

- [ ] **Step 5: Rodar**

Run: `cd packages/app && bun test src && bun x tsc --noEmit && bun x vite build`
Expected: 1 pass; tsc limpo; build gera `dist/`. Da raiz, `bun run lint` sem erro.

- [ ] **Step 6: Commit**

```bash
git add packages/app bun.lock
git commit -m "feat(app): scaffold the client app package"
```

### Task 7: O cofre e a sessão, com uma renovação por vez

**Files:**
- Create: `packages/app/src/api/cofre.ts`, `cofreNativo.ts`, `cofreDaPlataforma.ts`, `sessao.ts`, `erros.ts` (só as classes de erro nesta task)
- Test: `packages/app/src/api/sessao.test.ts`, `packages/app/src/api/cofre.test.ts`

**Interfaces:**
- Produces:
  - `interface Cofre { ler(): Promise<string | null>; gravar(v: string): Promise<void>; apagar(): Promise<void> }`
  - `cofreDoNavegador(armazenamento?)`, `cofreNativo`, `cofreDaPlataforma(): Cofre`
  - `class ErroDaApi extends Error { status: number; codigo: string; extras: Record<string, unknown> }`, `class ErroDeRede extends Error`
  - `type ParDeTokens = { token: string; refreshToken: string }`
  - `class Sessao { constructor(cofre: Cofre, renovar: (refresh: string) => Promise<ParDeTokens>); entrar(par): Promise<void>; tokenAtual(): string | null; temSessao(): Promise<boolean>; renovarUmaVez(): Promise<string | null>; sair(): Promise<void> }`

- [ ] **Step 1: Testes que falham**

`src/api/sessao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { Cofre } from './cofre'
import { ErroDaApi, ErroDeRede } from './erros'
import { Sessao } from './sessao'

function cofreEmMemoria(inicial: string | null = null): Cofre & { valor: string | null } {
	return {
		valor: inicial,
		async ler() {
			return this.valor
		},
		async gravar(v) {
			this.valor = v
		},
		async apagar() {
			this.valor = null
		},
	}
}

describe('Sessao', () => {
	it('dois pedidos com o token vencido fazem uma renovação só', async () => {
		let chamadas = 0
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			chamadas++
			await new Promise(r => setTimeout(r, 10))
			return { token: 't2', refreshToken: 'r2' }
		})
		const [a, b] = await Promise.all([sessao.renovarUmaVez(), sessao.renovarUmaVez()])
		expect([a, b]).toEqual(['t2', 't2'])
		expect(chamadas).toBe(1)
		expect(cofre.valor).toBe('r2')
	})

	it('lê o refresh do cofre na hora de renovar: outra aba pode ter trocado', async () => {
		const cofre = cofreEmMemoria('r1')
		const usados: string[] = []
		const sessao = new Sessao(cofre, async refresh => {
			usados.push(refresh)
			return { token: 't', refreshToken: `${refresh}+` }
		})
		cofre.valor = 'r-da-outra-aba'
		await sessao.renovarUmaVez()
		expect(usados).toEqual(['r-da-outra-aba'])
	})

	it('SESSAO_INVALIDA apaga a sessão e devolve null', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			throw new ErroDaApi(401, 'SESSAO_INVALIDA')
		})
		expect(await sessao.renovarUmaVez()).toBeNull()
		expect(cofre.valor).toBeNull()
		expect(await sessao.temSessao()).toBe(false)
	})

	it('erro de rede na renovação não apaga a sessão', async () => {
		const cofre = cofreEmMemoria('r1')
		const sessao = new Sessao(cofre, async () => {
			throw new ErroDeRede()
		})
		await expect(sessao.renovarUmaVez()).rejects.toBeInstanceOf(ErroDeRede)
		expect(cofre.valor).toBe('r1')
	})

	it('sem refresh guardado, não há sessão e não chama a API', async () => {
		let chamou = false
		const sessao = new Sessao(cofreEmMemoria(), async () => {
			chamou = true
			return { token: 't', refreshToken: 'r' }
		})
		expect(await sessao.renovarUmaVez()).toBeNull()
		expect(chamou).toBe(false)
	})

	it('depois de uma renovação terminada, a próxima chama de novo', async () => {
		let chamadas = 0
		const sessao = new Sessao(cofreEmMemoria('r1'), async () => {
			chamadas++
			return { token: `t${chamadas}`, refreshToken: `r${chamadas + 1}` }
		})
		await sessao.renovarUmaVez()
		await sessao.renovarUmaVez()
		expect(chamadas).toBe(2)
	})
})
```

`src/api/cofre.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { cofreDoNavegador } from './cofre'

describe('cofreDoNavegador', () => {
	it('guarda, lê e apaga', async () => {
		const mapa = new Map<string, string>()
		const cofre = cofreDoNavegador({
			getItem: k => mapa.get(k) ?? null,
			setItem: (k, v) => void mapa.set(k, v),
			removeItem: k => void mapa.delete(k),
		})
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBe('r1')
		await cofre.apagar()
		expect(await cofre.ler()).toBeNull()
	})

	it('armazenamento que lança (aba anônima, cota) vira "sem sessão", nunca erro', async () => {
		const quebrado = {
			getItem: () => {
				throw new Error('SecurityError')
			},
			setItem: () => {
				throw new Error('QuotaExceeded')
			},
			removeItem: () => {
				throw new Error('SecurityError')
			},
		}
		const cofre = cofreDoNavegador(quebrado)
		await cofre.gravar('r1')
		expect(await cofre.ler()).toBeNull()
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/api`
Expected: FAIL — módulos inexistentes.

- [ ] **Step 3: Implementar**

`src/api/erros.ts` (a parte das classes; a Task 8 acrescenta as mensagens):

```ts
/** Resposta da API com status de erro. `codigo` é o `error` do corpo; `extras`, o resto (ex.: `tentativasRestantes`). */
export class ErroDaApi extends Error {
	constructor(
		readonly status: number,
		readonly codigo: string,
		readonly extras: Record<string, unknown> = {},
	) {
		super(codigo)
		this.name = 'ErroDaApi'
	}
}

/** O pedido nem chegou: sem rede, DNS, CORS. Nunca apaga a sessão. */
export class ErroDeRede extends Error {
	constructor() {
		super('rede')
		this.name = 'ErroDeRede'
	}
}
```

`src/api/cofre.ts`:

```ts
/** Onde o refresh token (30 dias) mora. O token curto (30 min) fica só em memória, na `Sessao`. */
export interface Cofre {
	ler(): Promise<string | null>
	gravar(valor: string): Promise<void>
	apagar(): Promise<void>
}

const CHAVE = 'dw.refresh'
type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * Na web, o `localStorage`. Exposto a XSS: por isso a CSP rígida no `vercel.json` (spec, "Risco do localStorage").
 * Lido a cada renovação, nunca guardado em memória: outra aba pode ter girado o refresh.
 */
export function cofreDoNavegador(
	armazenamento: Armazenamento | null = typeof localStorage === 'undefined' ? null : localStorage,
): Cofre {
	return {
		async ler() {
			try {
				return armazenamento?.getItem(CHAVE) ?? null
			} catch {
				return null
			}
		},
		async gravar(valor) {
			try {
				armazenamento?.setItem(CHAVE, valor)
			} catch {
				// aba anônima ou cota cheia: a sessão vale até fechar a aba
			}
		},
		async apagar() {
			try {
				armazenamento?.removeItem(CHAVE)
			} catch {
				// idem
			}
		},
	}
}
```

`src/api/cofreNativo.ts`:

```ts
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import type { Cofre } from './cofre'

const CHAVE = 'dw.refresh'

/** No Android, o Keystore pelo plugin de armazenamento seguro (decisão 3 da frente 1). */
export const cofreNativo: Cofre = {
	async ler() {
		const valor = await SecureStorage.get(CHAVE)
		return typeof valor === 'string' ? valor : null
	},
	async gravar(valor) {
		await SecureStorage.set(CHAVE, valor)
	},
	async apagar() {
		await SecureStorage.remove(CHAVE)
	},
}
```

`src/api/cofreDaPlataforma.ts`:

```ts
import { Capacitor } from '@capacitor/core'
import { cofreDoNavegador } from './cofre'
import { cofreNativo } from './cofreNativo'

export const cofreDaPlataforma = () => (Capacitor.isNativePlatform() ? cofreNativo : cofreDoNavegador())
```

`src/api/sessao.ts`:

```ts
import type { Cofre } from './cofre'
import { ErroDaApi } from './erros'

export type ParDeTokens = { token: string; refreshToken: string }

/**
 * O par de tokens do app. A renovação é **uma promessa só**: quem pede durante uma renovação espera a mesma. Duas
 * renovações com o mesmo refresh seriam reuso, e o reuso derruba todas as sessões do cliente na API (frente 1).
 */
export class Sessao {
	private token: string | null = null
	private renovando: Promise<string | null> | null = null

	constructor(
		private readonly cofre: Cofre,
		private readonly renovar: (refreshToken: string) => Promise<ParDeTokens>,
	) {}

	async entrar(par: ParDeTokens): Promise<void> {
		this.token = par.token
		await this.cofre.gravar(par.refreshToken)
	}

	tokenAtual(): string | null {
		return this.token
	}

	async temSessao(): Promise<boolean> {
		return this.token !== null || (await this.cofre.ler()) !== null
	}

	renovarUmaVez(): Promise<string | null> {
		this.renovando ??= this.executar().finally(() => {
			this.renovando = null
		})
		return this.renovando
	}

	async sair(): Promise<void> {
		this.token = null
		await this.cofre.apagar()
	}

	private async executar(): Promise<string | null> {
		const refresh = await this.cofre.ler()
		if (!refresh) {
			this.token = null
			return null
		}
		try {
			const par = await this.renovar(refresh)
			await this.entrar(par)
			return par.token
		} catch (erro) {
			if (erro instanceof ErroDaApi && erro.codigo === 'SESSAO_INVALIDA') {
				await this.sair()
				return null
			}
			throw erro
		}
	}
}
```

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun test src/api && bun x tsc --noEmit`
Expected: 8 pass; tsc limpo.

- [ ] **Step 5: Prova do vermelho**

Trocar `this.renovando ??=` por `this.renovando =` e ver "dois pedidos… uma renovação só" falhar; desfazer.

- [ ] **Step 6: Commit**

```bash
git add packages/app/src/api
git commit -m "feat(app): session with a single refresh in flight and a platform vault"
```

### Task 8: O cliente da API e o mapa de erros

**Files:**
- Create: `packages/app/src/api/cliente.ts`, `packages/app/src/api/tipos.ts`, `packages/app/src/api/rotasDaApi.ts`
- Modify: `packages/app/src/api/erros.ts`
- Test: `packages/app/src/api/cliente.test.ts`, `packages/app/src/api/erros.test.ts`

**Interfaces:**
- Consumes: `Sessao`, `ErroDaApi`, `ErroDeRede` (Task 7).
- Produces:
  - `criarCliente({ base, sessao, fetch? }): { pedir<T>(caminho: string, init?: RequestInit, opcoes?: { autenticado?: boolean }): Promise<T> }`
  - `renovarPelaApi(base: string, f?: typeof fetch): (refresh: string) => Promise<ParDeTokens>`
  - `criarApi(cliente)` com: `identificar(cpf, codigoCorretor?)`, `informarContato(desafioId, email)`,
    `reenviar(desafioId)`, `verificarCodigo({ desafioId, codigo, cpf, codigoCorretor? })`, `obterJornada()`,
    `avaliarCredito()`, `vitrine()`, `obterEmpreendimento(id)`, `listarUnidades(id)`,
    `registrarInteresse({ empreendimentoId, preferenciaAndar })`
  - `type Api = ReturnType<typeof criarApi>`
  - `mensagemDoErro(erro: unknown): string`; `CODIGOS_CONHECIDOS: readonly string[]`

- [ ] **Step 1: Testes que falham**

`src/api/cliente.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { Cofre } from './cofre'
import { criarCliente } from './cliente'
import { ErroDaApi, ErroDeRede } from './erros'
import { Sessao } from './sessao'

const cofre = (v: string | null): Cofre => {
	let valor = v
	return {
		ler: async () => valor,
		gravar: async x => {
			valor = x
		},
		apagar: async () => {
			valor = null
		},
	}
}
const resposta = (status: number, corpo: unknown) =>
	new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })

describe('criarCliente', () => {
	it('no 401, renova uma vez e repete o pedido com o token novo', async () => {
		const sessao = new Sessao(cofre('r1'), async () => ({ token: 'novo', refreshToken: 'r2' }))
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		const vistos: (string | null)[] = []
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async (_url, init) => {
				const auth = new Headers(init?.headers).get('authorization')
				vistos.push(auth)
				return auth === 'Bearer novo' ? resposta(200, { ok: true }) : resposta(401, { error: 'NAO_AUTENTICADO' })
			},
		})
		expect(await cliente.pedir('/jornada')).toEqual({ ok: true })
		expect(vistos).toEqual(['Bearer velho', 'Bearer novo'])
	})

	it('401 de novo depois da renovação: apaga a sessão e lança SESSAO_INVALIDA, sem laço', async () => {
		const sessao = new Sessao(cofre('r1'), async () => ({ token: 'novo', refreshToken: 'r2' }))
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		let pedidos = 0
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => {
				pedidos++
				return resposta(401, { error: 'NAO_AUTENTICADO' })
			},
		})
		const erro = await cliente.pedir('/jornada').catch(e => e)
		expect(erro).toBeInstanceOf(ErroDaApi)
		expect((erro as ErroDaApi).codigo).toBe('SESSAO_INVALIDA')
		expect(pedidos).toBe(2)
		expect(await sessao.temSessao()).toBe(false)
	})

	it('o pedido que voltou 401 depois de outra renovação usa o token atual, sem renovar de novo', async () => {
		let renovacoes = 0
		const sessao = new Sessao(cofre('r1'), async () => {
			renovacoes++
			return { token: 'novo', refreshToken: 'r2' }
		})
		await sessao.entrar({ token: 'velho', refreshToken: 'r1' })
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async (_url, init) => {
				const auth = new Headers(init?.headers).get('authorization')
				if (auth === 'Bearer velho') {
					// outra chamada renovou enquanto esta estava em voo
					await sessao.renovarUmaVez()
					return resposta(401, { error: 'NAO_AUTENTICADO' })
				}
				return resposta(200, { ok: true })
			},
		})
		expect(await cliente.pedir('/jornada')).toEqual({ ok: true })
		expect(renovacoes).toBe(1)
	})

	it('erro da API vira ErroDaApi com o código e os extras', async () => {
		const sessao = new Sessao(cofre(null), async () => ({ token: '', refreshToken: '' }))
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => resposta(422, { error: 'CODIGO_INVALIDO', tentativasRestantes: '3' }),
		})
		const erro = (await cliente
			.pedir('/clientes/identificacao/codigo', { method: 'POST' }, { autenticado: false })
			.catch(e => e)) as ErroDaApi
		expect(erro.codigo).toBe('CODIGO_INVALIDO')
		expect(erro.extras).toEqual({ tentativasRestantes: '3' })
	})

	it('fetch que lança vira ErroDeRede', async () => {
		const sessao = new Sessao(cofre(null), async () => ({ token: '', refreshToken: '' }))
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => {
				throw new TypeError('Failed to fetch')
			},
		})
		expect(await cliente.pedir('/vitrine/empreendimentos', {}, { autenticado: false }).catch(e => e)).toBeInstanceOf(
			ErroDeRede,
		)
	})

	it('corpo que não é JSON num 5xx vira ERRO_INESPERADO', async () => {
		const sessao = new Sessao(cofre(null), async () => ({ token: '', refreshToken: '' }))
		const cliente = criarCliente({
			base: 'http://api',
			sessao,
			fetch: async () => new Response('<html>Bad Gateway</html>', { status: 502 }),
		})
		const erro = (await cliente.pedir('/x', {}, { autenticado: false }).catch(e => e)) as ErroDaApi
		expect(erro.codigo).toBe('ERRO_INESPERADO')
		expect(erro.status).toBe(502)
	})
})
```

`src/api/erros.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { CODIGOS_CONHECIDOS, ErroDaApi, ErroDeRede, mensagemDoErro } from './erros'

/** O literal, não a constante: código novo nas rotas que o app chama entra aqui e no mapa (memória do jogo-diario). */
const DAS_ROTAS_DO_APP = [
	'TERMOS_DESATUALIZADOS',
	'CODIGO_INVALIDO',
	'DESAFIO_EXPIRADO',
	'DESAFIO_INVALIDO',
	'IDENTIFICACAO_EM_EXCESSO',
	'ENVIO_INDISPONIVEL',
	'SESSAO_INVALIDA',
	'MUITAS_REQUISICOES',
	'ROTA_NAO_ENCONTRADA',
	'JORNADA_NAO_ENCONTRADA',
	'EMPREENDIMENTO_NAO_ENCONTRADO',
	'EMPREENDIMENTO_INDISPONIVEL',
	'UNIDADE_INDISPONIVEL',
	'INTERESSE_JA_REGISTRADO',
	'ENTRADA_INVALIDA',
]

describe('mensagemDoErro', () => {
	it('todo código das rotas do app tem mensagem própria', () => {
		expect([...CODIGOS_CONHECIDOS].sort()).toEqual([...DAS_ROTAS_DO_APP].sort())
		for (const codigo of DAS_ROTAS_DO_APP)
			expect(mensagemDoErro(new ErroDaApi(400, codigo))).not.toBe(mensagemDoErro(new ErroDaApi(400, 'X')))
	})

	it('CODIGO_INVALIDO diz quantas tentativas restam', () => {
		expect(mensagemDoErro(new ErroDaApi(422, 'CODIGO_INVALIDO', { tentativasRestantes: '1' }))).toBe(
			'Código errado. Resta 1 tentativa.',
		)
		expect(mensagemDoErro(new ErroDaApi(422, 'CODIGO_INVALIDO', { tentativasRestantes: '3' }))).toBe(
			'Código errado. Restam 3 tentativas.',
		)
	})

	it('código desconhecido e erro qualquer caem na genérica', () => {
		expect(mensagemDoErro(new ErroDaApi(500, 'NOVO_DA_API'))).toBe('Não foi possível agora. Tente de novo.')
		expect(mensagemDoErro(new Error('x'))).toBe('Não foi possível agora. Tente de novo.')
	})

	it('rede tem mensagem própria', () => {
		expect(mensagemDoErro(new ErroDeRede())).toBe('Sem conexão. Confira a internet e tente de novo.')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/api`
Expected: FAIL — `criarCliente`, `mensagemDoErro` inexistentes.

- [ ] **Step 3: Implementar**

`src/api/cliente.ts`:

```ts
import { ErroDaApi, ErroDeRede } from './erros'
import type { ParDeTokens, Sessao } from './sessao'

type Opcoes = { base: string; sessao: Sessao; fetch?: typeof fetch }

async function ler<T>(r: Response): Promise<T> {
	const corpo = (await r.json().catch(() => null)) as Record<string, unknown> | null
	if (r.ok) return corpo as T
	const { error, ...extras } = corpo ?? {}
	throw new ErroDaApi(r.status, typeof error === 'string' ? error : 'ERRO_INESPERADO', extras)
}

export function criarCliente({ base, sessao, fetch: f = fetch }: Opcoes) {
	async function enviar(caminho: string, init: RequestInit, token: string | null): Promise<Response> {
		const headers = new Headers(init.headers)
		if (init.body !== undefined) headers.set('content-type', 'application/json')
		if (token) headers.set('authorization', `Bearer ${token}`)
		try {
			return await f(`${base}${caminho}`, { ...init, headers })
		} catch {
			throw new ErroDeRede()
		}
	}

	async function semSessao(): Promise<never> {
		await sessao.sair()
		throw new ErroDaApi(401, 'SESSAO_INVALIDA')
	}

	return {
		/**
		 * `autenticado` (padrão) manda o token curto; no 401, renova uma vez e repete. Se o token em uso já foi
		 * trocado por outra chamada, repete com o atual sem renovar de novo (cada renovação gira o refresh).
		 */
		async pedir<T>(caminho: string, init: RequestInit = {}, opcoes: { autenticado?: boolean } = {}): Promise<T> {
			if (opcoes.autenticado === false) return ler<T>(await enviar(caminho, init, null))

			const usado = sessao.tokenAtual() ?? (await sessao.renovarUmaVez())
			if (!usado) return semSessao()
			const primeira = await enviar(caminho, init, usado)
			if (primeira.status !== 401) return ler<T>(primeira)

			const atual = sessao.tokenAtual()
			const outro = atual && atual !== usado ? atual : await sessao.renovarUmaVez()
			if (!outro) return semSessao()
			const segunda = await enviar(caminho, init, outro)
			if (segunda.status === 401) return semSessao()
			return ler<T>(segunda)
		},
	}
}

export type Cliente = ReturnType<typeof criarCliente>

/** A renovação vai por fora do `pedir`: ela não manda token curto, e o 401 dela é o fim da sessão. */
export function renovarPelaApi(base: string, f: typeof fetch = fetch) {
	return async (refreshToken: string): Promise<ParDeTokens> => {
		let r: Response
		try {
			r = await f(`${base}/clientes/sessao/renovar`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ refreshToken }),
			})
		} catch {
			throw new ErroDeRede()
		}
		return ler<ParDeTokens>(r)
	}
}
```

`src/api/tipos.ts` (o contrato que o app lê, copiado dos `OutputSchema` da API; datas chegam como string ISO):

```ts
import type { EstadoJornada } from '../../../api/src/jornada/enums/EstadoJornada'
import type { TelaId } from '../../../api/src/jornada/enums/TelaId'

export type RespostaDaIdentificacao =
	| { situacao: 'CODIGO_ENVIADO'; desafioId: string; destino: string }
	| { situacao: 'INFORME_CONTATO'; desafioId: string }
	| { situacao: 'FALE_COM_A_DW' }

export type RespostaDoContato = { desafioId: string; destino: string }

export type RespostaDaVerificacao = {
	clienteId: string
	token: string
	expiraEm: string
	refreshToken: string
	refreshExpiraEm: string
}

export type Jornada = {
	estado: EstadoJornada
	telaAtual: TelaId
	tipoRenda: string | null
	documentosEnviados: number
	documentosExigidos: number
}

export type RespostaDoCredito = { estado: EstadoJornada; telaAtual: TelaId }

type Faixa = { min: number; max: number } | null

export type ItemDaVitrine = {
	id: string
	nome: string
	bairro: string
	cidade: string
	uf: string
	fotos: string[]
	quartos: Faixa
	metragem: Faixa
}

export type Empreendimento = {
	id: string
	nome: string
	endereco: { bairro: string; cidade: string; uf: string } & Record<string, unknown>
	descricao: string
	caracteristicas: string[]
	galeria: string[]
	valor: string | null
}

export type Unidade = {
	id: string
	quartos: number
	metragem: number
	valor: string
	estado: string
}

export type PreferenciaAndar = 'TERREO' | 'INTERMEDIARIO' | 'ULTIMO'
```

Conferir cada tipo contra o `OutputSchema` correspondente na API antes de commitar (`InformarContatoOutputSchema`,
o `faixa` e o `endereco` de `estoque/usecases/index.ts`, `AvaliarCreditoDaJornadaOutputSchema`). Campo que divergir
segue a API.

`src/api/rotasDaApi.ts`:

```ts
import { TERMOS_VIGENTES } from '../../../api/src/identificacao/objects/termos'
import type { Cliente } from './cliente'
import type {
	Empreendimento,
	ItemDaVitrine,
	Jornada,
	PreferenciaAndar,
	RespostaDaIdentificacao,
	RespostaDaVerificacao,
	RespostaDoContato,
	RespostaDoCredito,
	Unidade,
} from './tipos'

const post = (corpo: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(corpo) })
const publico = { autenticado: false }

export function criarApi(c: Cliente) {
	return {
		identificar: (cpf: string, codigoCorretor?: string) =>
			c.pedir<RespostaDaIdentificacao>(
				'/clientes/identificacao',
				post({ cpf, codigoCorretor, aceite: { versao: TERMOS_VIGENTES } }),
				publico,
			),
		informarContato: (desafioId: string, email: string) =>
			c.pedir<RespostaDoContato>('/clientes/identificacao/contato', post({ desafioId, email }), publico),
		reenviar: (desafioId: string) =>
			c.pedir<RespostaDoContato>('/clientes/identificacao/reenviar', post({ desafioId }), publico),
		verificarCodigo: (p: { desafioId: string; codigo: string; cpf: string; codigoCorretor?: string }) =>
			c.pedir<RespostaDaVerificacao>('/clientes/identificacao/codigo', post(p), publico),
		obterJornada: () => c.pedir<Jornada>('/jornada'),
		avaliarCredito: () => c.pedir<RespostaDoCredito>('/jornada/credito', post({})),
		vitrine: () =>
			c.pedir<{ empreendimentos: ItemDaVitrine[] }>('/vitrine/empreendimentos', {}, publico),
		obterEmpreendimento: (id: string) =>
			c.pedir<{ empreendimento: Empreendimento }>(`/empreendimentos/${encodeURIComponent(id)}`),
		listarUnidades: (id: string) =>
			c.pedir<{ unidades: Unidade[] }>(`/empreendimentos/${encodeURIComponent(id)}/unidades`),
		registrarInteresse: (p: { empreendimentoId: string; preferenciaAndar: PreferenciaAndar }) =>
			c.pedir<{ id: string }>('/interesses', post(p)),
	}
}

export type Api = ReturnType<typeof criarApi>
```

Conferir a saída real de `/clientes/identificacao/contato` e `/reenviar` (`InformarContatoOutputSchema`,
`ReenviarCodigoOutputSchema`) e ajustar `RespostaDoContato` se diferir.

`src/api/erros.ts`, acrescentar:

```ts
const GENERICA = 'Não foi possível agora. Tente de novo.'

const MENSAGENS: Record<string, string> = {
	TERMOS_DESATUALIZADOS: 'Os termos mudaram. Leia e autorize de novo para continuar.',
	CODIGO_INVALIDO: 'Código errado.',
	DESAFIO_EXPIRADO: 'O código venceu. Peça outro.',
	DESAFIO_INVALIDO: 'O código venceu. Peça outro.',
	IDENTIFICACAO_EM_EXCESSO: 'Muitas tentativas. Espere alguns minutos e tente de novo.',
	MUITAS_REQUISICOES: 'Muitas tentativas. Espere um minuto e tente de novo.',
	ENVIO_INDISPONIVEL: 'Não conseguimos mandar o e-mail agora. Tente de novo.',
	SESSAO_INVALIDA: 'Sua sessão terminou. Entre de novo com o seu CPF.',
	ROTA_NAO_ENCONTRADA: 'O aplicativo ainda não está disponível. Volte em breve.',
	JORNADA_NAO_ENCONTRADA: 'Não achamos o seu cadastro. Entre de novo com o seu CPF.',
	EMPREENDIMENTO_NAO_ENCONTRADO: 'Este imóvel não está mais disponível.',
	EMPREENDIMENTO_INDISPONIVEL: 'Este imóvel não está mais disponível.',
	UNIDADE_INDISPONIVEL: 'Este imóvel não está mais disponível.',
	INTERESSE_JA_REGISTRADO: 'Você já mandou interesse neste imóvel. A equipe da DW vai falar com você.',
	ENTRADA_INVALIDA: 'Confira os dados e tente de novo.',
}

export const CODIGOS_CONHECIDOS = Object.keys(MENSAGENS)

export function mensagemDoErro(erro: unknown): string {
	if (erro instanceof ErroDeRede) return 'Sem conexão. Confira a internet e tente de novo.'
	if (!(erro instanceof ErroDaApi)) return GENERICA
	if (erro.codigo === 'CODIGO_INVALIDO') {
		const n = Number(erro.extras.tentativasRestantes)
		if (Number.isFinite(n)) return `Código errado. ${n === 1 ? 'Resta 1 tentativa' : `Restam ${n} tentativas`}.`
	}
	return MENSAGENS[erro.codigo] ?? GENERICA
}
```

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun test src/api && bun x tsc --noEmit`
Expected: PASS; tsc limpo.

- [ ] **Step 5: Commit**

```bash
git add packages/app/src/api
git commit -m "feat(app): API client with one retry after refresh and the error messages"
```

### Task 9: O mapa de telas, a guarda e as rotas

**Files:**
- Create: `packages/app/src/lib/telas.ts`, `packages/app/src/contexto.ts`, `packages/app/src/rotas/arvore.tsx`,
  `packages/app/src/telas/Erro.tsx`, `packages/app/src/telas/Provisoria.tsx`
- Modify: `packages/app/src/main.tsx`
- Test: `packages/app/src/lib/telas.test.ts`

**Interfaces:**
- Consumes: `Sessao`, `criarCliente`, `renovarPelaApi`, `criarApi`, `Api`, `mensagemDoErro`, `ErroDaApi` (Tasks 7–8).
- Produces:
  - `ROTA_DA_TELA: Record<TelaId, string>`, `rotaDaTela(tela: string): string`, `pedeAvisoDeIdentidade(tela: string): boolean`
  - `type Contexto = { queryClient: QueryClient; sessao: Sessao; api: Api }`
  - rotas: `/`, `/abertura`, `/consentimento`, `/cpf`, `/email`, `/codigo`, `/fale-com-a-dw`, `/analisando`,
    `/explorar`, `/imoveis/$id`, `/imoveis/$id/interesse` — nesta task com `Provisoria`; as PRs D e E trocam pelas telas
  - `CHAVES = { jornada: ['jornada'], vitrine: ['vitrine'], imovel: (id) => ['imovel', id], unidades: (id) => ['unidades', id] }`

- [ ] **Step 1: Teste que falha**

`src/lib/telas.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { pedeAvisoDeIdentidade, ROTA_DA_TELA, rotaDaTela } from './telas'

describe('mapa de telas', () => {
	it('toda TelaId da API tem rota no app', () => {
		for (const tela of Object.values(TelaId)) expect(ROTA_DA_TELA[tela]).toStartWith('/')
	})

	it('tela que o app ainda não conhece (API à frente) cai no explorar', () => {
		expect(rotaDaTela('99-tela-nova')).toBe('/explorar')
	})

	it('análise e explorar têm rota própria', () => {
		expect(rotaDaTela(TelaId.ANALISANDO)).toBe('/analisando')
		expect(rotaDaTela(TelaId.EXPLORAR)).toBe('/explorar')
	})

	it('identidade e pré-aprovação ficam no explorar com o aviso (frente 3, decisão 3)', () => {
		for (const tela of [
			TelaId.IDENTIDADE_INTRO,
			TelaId.FACE_PREPARANDO,
			TelaId.FACE_NAO_DEU_CERTO,
			TelaId.IDENTIDADE_CONFIRMADA,
			TelaId.PREAPROVACAO_INTRO,
			TelaId.DOCUMENTOS_CLT,
			TelaId.PREAPROVACAO_EM_ANALISE,
			TelaId.PREAPROVACAO_APROVADA,
			TelaId.PREAPROVACAO_PENDENTE,
			TelaId.PREAPROVACAO_RECUSADA,
			TelaId.CONTA_LIBERADA,
		]) {
			expect(rotaDaTela(tela)).toBe('/explorar')
			expect(pedeAvisoDeIdentidade(tela)).toBe(true)
		}
		expect(pedeAvisoDeIdentidade(TelaId.EXPLORAR)).toBe(false)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/lib/telas.test.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 3: Implementar o mapa**

`src/lib/telas.ts`:

```ts
import { TelaId } from '../../../api/src/jornada/enums/TelaId'

/**
 * Identidade e pré-aprovação dependem da face (frente 4). Até lá o cliente que chega nelas vê o explorar com o
 * aviso "Em breve você confirma sua identidade por aqui" (spec da frente 3, decisão 3).
 */
const FORA_DO_APP_POR_ENQUANTO = new Set<string>([
	TelaId.IDENTIDADE_INTRO,
	TelaId.FACE_PREPARANDO,
	TelaId.FACE_NAO_DEU_CERTO,
	TelaId.IDENTIDADE_CONFIRMADA,
	TelaId.PREAPROVACAO_INTRO,
	TelaId.DOCUMENTOS_CLT,
	TelaId.PREAPROVACAO_EM_ANALISE,
	TelaId.PREAPROVACAO_APROVADA,
	TelaId.PREAPROVACAO_PENDENTE,
	TelaId.PREAPROVACAO_RECUSADA,
	TelaId.CONTA_LIBERADA,
])

/** O app nunca deduz a próxima tela: ela vem do `GET /jornada` (spec, decisão 5). */
export const ROTA_DA_TELA: Record<TelaId, string> = {
	[TelaId.ANALISANDO]: '/analisando',
	[TelaId.RESULTADO_PRECISA_AVALIAR]: '/explorar',
	[TelaId.EXPLORAR]: '/explorar',
	[TelaId.IDENTIDADE_INTRO]: '/explorar',
	[TelaId.FACE_PREPARANDO]: '/explorar',
	[TelaId.FACE_NAO_DEU_CERTO]: '/explorar',
	[TelaId.IDENTIDADE_CONFIRMADA]: '/explorar',
	[TelaId.PREAPROVACAO_INTRO]: '/explorar',
	[TelaId.DOCUMENTOS_CLT]: '/explorar',
	[TelaId.PREAPROVACAO_EM_ANALISE]: '/explorar',
	[TelaId.PREAPROVACAO_APROVADA]: '/explorar',
	[TelaId.PREAPROVACAO_PENDENTE]: '/explorar',
	[TelaId.PREAPROVACAO_RECUSADA]: '/explorar',
	[TelaId.CONTA_LIBERADA]: '/explorar',
}

export function rotaDaTela(tela: string): string {
	return (ROTA_DA_TELA as Record<string, string>)[tela] ?? '/explorar'
}

export function pedeAvisoDeIdentidade(tela: string): boolean {
	return FORA_DO_APP_POR_ENQUANTO.has(tela)
}
```

- [ ] **Step 4: Contexto, árvore de rotas e `main.tsx`**

`src/contexto.ts`:

```ts
import type { QueryClient } from '@tanstack/react-query'
import { criarCliente, renovarPelaApi } from './api/cliente'
import { cofreDaPlataforma } from './api/cofreDaPlataforma'
import { type Api, criarApi } from './api/rotasDaApi'
import { Sessao } from './api/sessao'

export type Contexto = { queryClient: QueryClient; sessao: Sessao; api: Api }

export const CHAVES = {
	jornada: ['jornada'] as const,
	vitrine: ['vitrine'] as const,
	imovel: (id: string) => ['imovel', id] as const,
	unidades: (id: string) => ['unidades', id] as const,
}

export function criarDependencias(base = import.meta.env.VITE_API_URL as string) {
	const sessao = new Sessao(cofreDaPlataforma(), renovarPelaApi(base))
	const api = criarApi(criarCliente({ base, sessao }))
	return { sessao, api }
}
```

`src/telas/Provisoria.tsx` (sai nas PRs D e E):

```tsx
export function Provisoria({ nome }: { nome: string }) {
	return <main className="topo-seguro p-6 text-ink">{nome}</main>
}
```

`src/telas/Erro.tsx`:

```tsx
import { mensagemDoErro } from '../api/erros'

/** O erro de qualquer rota: a mensagem do mapa e "Tentar de novo". Nunca a tela em branco. */
export function TelaDeErro({ erro, aoTentarDeNovo }: { erro: unknown; aoTentarDeNovo: () => void }) {
	return (
		<main className="topo-seguro flex min-h-full flex-col gap-4 px-6 pt-16">
			<h1 className="text-2xl font-bold text-ink">Não deu certo</h1>
			<p className="text-ink-soft">{mensagemDoErro(erro)}</p>
			<button type="button" className="mt-4 h-14 rounded-2xl bg-navy font-bold text-surface" onClick={aoTentarDeNovo}>
				Tentar de novo
			</button>
		</main>
	)
}
```

`src/rotas/arvore.tsx`:

```tsx
import { createRootRouteWithContext, createRoute, createRouter, Outlet, redirect, useRouter } from '@tanstack/react-router'
import { CHAVES, type Contexto } from '../contexto'
import { rotaDaTela } from '../lib/telas'
import { TelaDeErro } from '../telas/Erro'
import { Provisoria } from '../telas/Provisoria'

function ErroDaRota({ error }: { error: unknown }) {
	const router = useRouter()
	return <TelaDeErro erro={error} aoTentarDeNovo={() => router.invalidate()} />
}

const raiz = createRootRouteWithContext<Contexto>()({
	component: Outlet,
	errorComponent: ErroDaRota,
	notFoundComponent: () => <Provisoria nome="Página não encontrada" />,
})

/** Rota que exige sessão: sem refresh guardado, volta para a abertura. */
async function exigirSessao({ context }: { context: Contexto }) {
	if (!(await context.sessao.temSessao())) throw redirect({ to: '/abertura' })
}

/** A guarda: sem sessão, abertura; com sessão, a rota da tela que a API manda. */
const inicio = createRoute({
	getParentRoute: () => raiz,
	path: '/',
	beforeLoad: async ({ context }) => {
		await exigirSessao({ context })
		const jornada = await context.queryClient.fetchQuery({
			queryKey: CHAVES.jornada,
			queryFn: () => context.api.obterJornada(),
			staleTime: 0,
		})
		throw redirect({ href: rotaDaTela(jornada.telaAtual), replace: true })
	},
})

const publica = (path: string, nome: string) =>
	createRoute({ getParentRoute: () => raiz, path, component: () => <Provisoria nome={nome} /> })
const protegida = (path: string, nome: string) =>
	createRoute({ getParentRoute: () => raiz, path, beforeLoad: exigirSessao, component: () => <Provisoria nome={nome} /> })

export const rotas = {
	inicio,
	abertura: publica('/abertura', '01 · Abertura'),
	consentimento: publica('/consentimento', '03 · Consentimento'),
	cpf: publica('/cpf', '04 · CPF'),
	email: publica('/email', '04B · E-mail'),
	codigo: publica('/codigo', '04C · Código'),
	faleComADw: publica('/fale-com-a-dw', '04D · Fale com a DW'),
	analisando: protegida('/analisando', '05 · Analisando'),
	explorar: protegida('/explorar', '13 · Explorar'),
	imovel: protegida('/imoveis/$id', '16 · Detalhe'),
	interesse: protegida('/imoveis/$id/interesse', '17 · Confirmar interesse'),
}

export function criarRouterDoApp(contexto: Contexto) {
	return createRouter({
		routeTree: raiz.addChildren(Object.values(rotas)),
		context: contexto,
		defaultPreload: false,
	})
}

declare module '@tanstack/react-router' {
	interface Register {
		router: ReturnType<typeof criarRouterDoApp>
	}
}
```

Nas PRs D e E, cada rota troca `component` (e ganha `beforeLoad`/`loader` próprios) sem mudar o caminho.

`src/main.tsx`:

```tsx
import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import './estilos.css'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ErroDaApi } from './api/erros'
import { criarDependencias } from './contexto'
import { criarRouterDoApp } from './rotas/arvore'

const { sessao, api } = criarDependencias()

/** A sessão que acaba em qualquer leitura ou escrita leva para a abertura com o aviso. */
function aoErro(erro: unknown) {
	if (erro instanceof ErroDaApi && erro.codigo === 'SESSAO_INVALIDA')
		void router.navigate({ to: '/abertura', search: { aviso: 'sessao' }, replace: true })
}

const queryClient = new QueryClient({
	queryCache: new QueryCache({ onError: aoErro }),
	mutationCache: new MutationCache({ onError: aoErro }),
	defaultOptions: {
		queries: { retry: (falhas, erro) => !(erro instanceof ErroDaApi) && falhas < 2, refetchOnWindowFocus: false },
	},
})
const router = criarRouterDoApp({ queryClient, sessao, api })

const raiz = document.getElementById('raiz')
if (!raiz) throw new Error('index.html sem #raiz')
createRoot(raiz).render(
	<StrictMode>
		<QueryClientProvider client={queryClient}>
			<RouterProvider router={router} />
		</QueryClientProvider>
	</StrictMode>,
)
```

A rota `/abertura` aceita `search: { aviso?: 'sessao' }` (`validateSearch` na Task 12). Até lá, `search` sem
validação: se o `tsc` reclamar do `search` no `navigate`, declarar `validateSearch: (s: Record<string, unknown>) =>
({ aviso: s.aviso === 'sessao' ? ('sessao' as const) : undefined })` na rota `abertura` já nesta task.

`.env.example` em `packages/app`: `VITE_API_URL=http://localhost:3011` e `VITE_SITE_URL=http://localhost:3000`
(a API local do dev roda onde o `packages/api` sobe; conferir a porta no `bun run dev` da API).

- [ ] **Step 5: Rodar**

Run: `cd packages/app && bun test src && bun x tsc --noEmit && bun x vite build`
Expected: PASS; tsc limpo; build ok. No `bun run dev`, `/` sem sessão leva a `/abertura` (Provisoria).

- [ ] **Step 6: Commit**

```bash
git add packages/app
git commit -m "feat(app): routes follow the journey screen, with a session guard"
```

### Task 10: Storybook, régua, Capacitor, Vercel

**Files:**
- Create: `packages/app/.storybook/main.ts`, `packages/app/.storybook/preview.tsx`, `packages/app/fidelity.config.json`,
  `packages/app/capacitor.config.ts`, `packages/app/vercel.json`, `packages/app/README.md`,
  `packages/app/src/ui/BarraDeStatusDeMentira.tsx`
- Modify: `.gitignore` da raiz (`design/fidelity-app/`)

**Interfaces:**
- Produces: `bun run storybook:build` gera `design/fidelity-app/storybook-static`; `bun run fidelity --group <g>` de
  dentro de `packages/app` mede contra o pen do app; decorator 390 × 844 com a barra de status de mentira.

- [ ] **Step 1: Storybook**

`.storybook/main.ts`:

```ts
import type { StorybookConfig } from '@storybook/react-vite'

/**
 * Storybook do app, para a régua de fidelidade contra o `design/dw-aprova-e-hub.pen` (o `fidelity.config.json`
 * desta pasta). Cada tela tem story com dado fixo, sem rede.
 */
const config: StorybookConfig = {
	stories: ['../src/**/*.stories.tsx'],
	framework: { name: '@storybook/react-vite', options: {} },
	core: { disableTelemetry: true },
}

export default config
```

`src/ui/BarraDeStatusDeMentira.tsx`:

```tsx
/**
 * A `C2 · Status Bar` do pen (390 × 62, "9:41"). Só nas stories: no aparelho quem desenha é o sistema, e o app
 * reserva o espaço com `.topo-seguro`.
 */
export function BarraDeStatusDeMentira() {
	return (
		<div className="flex h-[62px] items-end justify-between px-8 pb-3 text-[17px] font-semibold text-ink">
			<span>9:41</span>
			<span aria-hidden="true" />
		</div>
	)
}
```

(Os 62 px e os 17 px vêm do nó `lvr9N`: conferir com `bun fidelity:pen node lvr9N --depth 2` e trocar pelas classes
da escala que batem; o valor fora da escala fica só neste componente de story, com o comentário dizendo o nó.)

`.storybook/preview.tsx`:

```tsx
import '@fontsource/nunito-sans/400.css'
import '@fontsource/nunito-sans/600.css'
import '@fontsource/nunito-sans/700.css'
import '@fontsource/nunito-sans/800.css'
import '../src/estilos.css'
import type { Preview } from '@storybook/react-vite'
import { BarraDeStatusDeMentira } from '../src/ui/BarraDeStatusDeMentira'

/** Toda story de tela é o quadro do pen: 390 × 844, com a barra de status no topo. */
const preview: Preview = {
	parameters: { layout: 'fullscreen' },
	decorators: [
		(Story, { parameters }) =>
			parameters.quadro === false ? (
				<Story />
			) : (
				<div className="flex h-[844px] w-[390px] flex-col overflow-hidden bg-bg-warm">
					<BarraDeStatusDeMentira />
					<div className="min-h-0 flex-1">
						<Story />
					</div>
				</div>
			),
	],
}

export default preview
```

- [ ] **Step 2: Régua do app**

`packages/app/fidelity.config.json` (os ids das telas novas vêm da PR B; enquanto ela não mescla, os grupos ficam
só com as telas que já existem e a PR D/E completa):

```json
{
	"pen": "../../design/dw-aprova-e-hub.pen",
	"targetsDir": "../../design/telas-app",
	"outDir": "../../design/fidelity-app",
	"storyRoots": ["src"],
	"storybook": {
		"build": ["bun", "run", "storybook:build"],
		"static": "../../design/fidelity-app/storybook-static"
	},
	"catalogSelector": null,
	"groups": {
		"app-entrada": [
			{ "node": "vHulV", "label": "01 · Abertura" },
			{ "node": "oG4QT", "label": "03 · Consentimento" },
			{ "node": "cRRk4", "label": "04 · CPF" }
		],
		"app-explorar": [
			{ "node": "BFXIr", "label": "05 · Analisando" },
			{ "node": "A96eq", "label": "06 · Resultado — pode continuar" },
			{ "node": "LFONu", "label": "07 · Resultado — precisa avaliar" },
			{ "node": "m4I76", "label": "13 · Explorar" },
			{ "node": "y8fQz", "label": "16 · Detalhe do imóvel" },
			{ "node": "Yhmcp", "label": "17 · Confirmar interesse" }
		]
	}
}
```

Conferir: `cd packages/app && bun fidelity:pen list` lista as telas do pen do app (não as do Hub). Isso prova que o
motor achou este config.

- [ ] **Step 3: Capacitor**

`capacitor.config.ts`:

```ts
import type { CapacitorConfig } from '@capacitor/cli'

/** O app no Android carrega o `dist/` do Vite; a origem é `https://localhost` (entra no `CORS_ORIGINS` da API). */
const config: CapacitorConfig = {
	appId: 'br.com.dwimoveisjp.app',
	appName: 'DW Imóveis JP',
	webDir: 'dist',
	android: { allowMixedContent: false },
}

export default config
```

Rodar `bun x cap add android` uma vez e commitar `packages/app/android/` (sem `build/`).

- [ ] **Step 4: Vercel**

`packages/app/vercel.json`:

```json
{
	"$schema": "https://openapi.vercel.sh/vercel.json",
	"git": { "deploymentEnabled": { "main": true, "*": false } },
	"framework": "vite",
	"buildCommand": "bun run build",
	"outputDirectory": "dist",
	"rewrites": [{ "source": "/(.*)", "destination": "/index.html" }],
	"headers": [
		{
			"source": "/(.*)",
			"headers": [
				{
					"key": "Content-Security-Policy",
					"value": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' https: data:; connect-src 'self' https://dw-aprova-z2lo.onrender.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
				},
				{ "key": "Referrer-Policy", "value": "no-referrer" },
				{ "key": "X-Content-Type-Options", "value": "nosniff" }
			]
		}
	]
}
```

Conferir o `git.deploymentEnabled` do `packages/site/vercel.json` e copiar a mesma forma (o site é a referência).

- [ ] **Step 5: README**

`packages/app/README.md`: como rodar (`bun run dev` com `VITE_API_URL`), testes (`bun test src`), Storybook e
régua (`bun run fidelity --group app-entrada` de dentro de `packages/app`), e2e (`bun run test:e2e`, Task 13) e o APK
(Task 17).

- [ ] **Step 6: Rodar e commitar**

Run: `cd packages/app && bun run storybook:build && bun x tsc --noEmit`
Expected: Storybook estático gerado (sem stories ainda é aceito; se o build recusar zero stories, criar
`src/ui/Quadro.stories.tsx` com um quadro vazio e `parameters.quadro` padrão).

```bash
git add packages/app .gitignore
git commit -m "chore(app): storybook, fidelity config, capacitor and vercel for the client app"
```

**Fechar a PR C:** `revisar-pr`, push, PR. O Gabriel cria o projeto na Vercel (raiz `packages/app`, env
`VITE_API_URL` e `VITE_SITE_URL`) e acrescenta o domínio dele e `https://localhost` ao `CORS_ORIGINS` no Render.

---

## PR D — `feat/task-29-app-d-entrada`

Worktree `.worktrees/task-29-d`, a partir da `main` com A, B e C mescladas. Ids das telas novas: os da PR B.

### Task 11: O fluxo da entrada e as máscaras

**Files:**
- Create: `packages/app/src/entrada/fluxo.ts`, `packages/app/src/lib/mascaras.ts`
- Test: `packages/app/src/entrada/fluxo.test.ts`, `packages/app/src/lib/mascaras.test.ts`

**Interfaces:**
- Produces:
  - `limparCpf(texto: string): string`, `formatarCpf(digitos: string): string`, `cpfValido(digitos: string): boolean`
  - `limparCodigo(texto: string): string` (só dígitos, até 6)
  - `fluxo`: `{ ler(): EstadoDaEntrada; aceitar(): void; guardarCorretor(c: string | null): void; identificado(cpf: string, r: RespostaDaIdentificacao): void; contatoInformado(destino: string): void; zerar(): void; assinar(f: () => void): () => void }`
  - `type EstadoDaEntrada = { aceite: boolean; codigoCorretor: string | null; cpf: string | null; desafioId: string | null; destino: string | null }`
  - `useFluxo(): EstadoDaEntrada`

- [ ] **Step 1: Testes que falham**

`src/lib/mascaras.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { cpfValido, formatarCpf, limparCodigo, limparCpf } from './mascaras'

describe('CPF', () => {
	it('colado com pontos e traço vira só dígitos', () => {
		expect(limparCpf('529.982.247-25')).toBe('52998224725')
		expect(limparCpf(' 529 982 247 25 ')).toBe('52998224725')
	})
	it('corta em 11 dígitos', () => expect(limparCpf('5299822472599')).toBe('52998224725'))
	it('formata enquanto digita', () => {
		expect(formatarCpf('529')).toBe('529')
		expect(formatarCpf('5299')).toBe('529.9')
		expect(formatarCpf('52998224725')).toBe('529.982.247-25')
	})
	it('confere o dígito verificador', () => {
		expect(cpfValido('52998224725')).toBe(true)
		expect(cpfValido('52998224724')).toBe(false)
		expect(cpfValido('11111111111')).toBe(false)
		expect(cpfValido('5299822472')).toBe(false)
	})
})

describe('código', () => {
	it('colado com espaço ou traço vira 6 dígitos', () => {
		expect(limparCodigo('123 456')).toBe('123456')
		expect(limparCodigo('123-456')).toBe('123456')
		expect(limparCodigo('Seu código é 123456.')).toBe('123456')
	})
	it('corta em 6', () => expect(limparCodigo('1234567')).toBe('123456'))
})
```

`src/entrada/fluxo.test.ts`:

```ts
import { beforeEach, describe, expect, it } from 'bun:test'
import { fluxo } from './fluxo'

describe('fluxo da entrada', () => {
	beforeEach(() => fluxo.zerar())

	it('começa vazio: sem aceite, sem desafio', () => {
		expect(fluxo.ler()).toEqual({ aceite: false, codigoCorretor: null, cpf: null, desafioId: null, destino: null })
	})

	it('CODIGO_ENVIADO guarda o desafio e o destino mascarado', () => {
		fluxo.aceitar()
		fluxo.identificado('52998224725', { situacao: 'CODIGO_ENVIADO', desafioId: 'd1', destino: 'm***@gmail.com' })
		expect(fluxo.ler()).toMatchObject({ cpf: '52998224725', desafioId: 'd1', destino: 'm***@gmail.com' })
	})

	it('INFORME_CONTATO guarda o desafio sem destino; o contato informado completa', () => {
		fluxo.identificado('11144477735', { situacao: 'INFORME_CONTATO', desafioId: 'd2' })
		expect(fluxo.ler().destino).toBeNull()
		fluxo.contatoInformado('m***@gmail.com')
		expect(fluxo.ler().destino).toBe('m***@gmail.com')
	})

	it('FALE_COM_A_DW não guarda CPF nem desafio', () => {
		fluxo.identificado('52998224725', { situacao: 'FALE_COM_A_DW' })
		expect(fluxo.ler()).toMatchObject({ cpf: null, desafioId: null })
	})

	it('zerar apaga o CPF (recarregar a página tem o mesmo efeito: só memória)', () => {
		fluxo.identificado('52998224725', { situacao: 'CODIGO_ENVIADO', desafioId: 'd1', destino: 'x' })
		fluxo.zerar()
		expect(fluxo.ler().cpf).toBeNull()
	})

	it('quem assina é avisado de cada mudança', () => {
		let avisos = 0
		const parar = fluxo.assinar(() => avisos++)
		fluxo.aceitar()
		parar()
		fluxo.aceitar()
		expect(avisos).toBe(1)
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd packages/app && bun test src/lib/mascaras.test.ts src/entrada`
Expected: FAIL — módulos inexistentes.

- [ ] **Step 3: Implementar**

`src/lib/mascaras.ts`:

```ts
export const limparCpf = (texto: string) => texto.replace(/\D/g, '').slice(0, 11)

export function formatarCpf(digitos: string): string {
	const d = limparCpf(digitos)
	if (d.length <= 3) return d
	if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`
	if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`
	return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
}

/** A mesma regra do `CPFSchema` da API: 11 dígitos, não todos iguais, os dois verificadores certos. */
export function cpfValido(digitos: string): boolean {
	if (!/^\d{11}$/.test(digitos) || /^(\d)\1{10}$/.test(digitos)) return false
	const dv = (ate: number) => {
		let soma = 0
		for (let i = 0; i < ate; i++) soma += Number(digitos[i]) * (ate + 1 - i)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	return dv(9) === Number(digitos[9]) && dv(10) === Number(digitos[10])
}

export const limparCodigo = (texto: string) => texto.replace(/\D/g, '').slice(0, 6)
```

`src/entrada/fluxo.ts`:

```ts
import { useSyncExternalStore } from 'react'
import type { RespostaDaIdentificacao } from '../api/tipos'

export type EstadoDaEntrada = {
	aceite: boolean
	codigoCorretor: string | null
	cpf: string | null
	desafioId: string | null
	destino: string | null
}

const VAZIO: EstadoDaEntrada = { aceite: false, codigoCorretor: null, cpf: null, desafioId: null, destino: null }

/**
 * O caminho do CPF ao código. **Só em memória** (plano, R5): CPF é dado pessoal, e recarregar a página recomeça no
 * CPF. O `codigoCorretor` do link (`?c=`) também: quem abre o link entra na hora.
 */
function criarFluxo() {
	let estado = VAZIO
	const ouvintes = new Set<() => void>()
	const mudar = (parcial: Partial<EstadoDaEntrada>) => {
		estado = { ...estado, ...parcial }
		for (const f of ouvintes) f()
	}
	return {
		ler: () => estado,
		aceitar: () => mudar({ aceite: true }),
		guardarCorretor: (codigoCorretor: string | null) => mudar({ codigoCorretor }),
		identificado(cpf: string, r: RespostaDaIdentificacao) {
			if (r.situacao === 'FALE_COM_A_DW') return mudar({ cpf: null, desafioId: null, destino: null })
			mudar({ cpf, desafioId: r.desafioId, destino: r.situacao === 'CODIGO_ENVIADO' ? r.destino : null })
		},
		contatoInformado: (destino: string) => mudar({ destino }),
		zerar: () => mudar({ ...VAZIO }),
		assinar(f: () => void) {
			ouvintes.add(f)
			return () => {
				ouvintes.delete(f)
			}
		},
	}
}

export const fluxo = criarFluxo()

export function useFluxo(): EstadoDaEntrada {
	return useSyncExternalStore(fluxo.assinar, fluxo.ler, fluxo.ler)
}
```

- [ ] **Step 4: Rodar e commitar**

Run: `cd packages/app && bun test src && bun x tsc --noEmit`
Expected: PASS.

```bash
git add packages/app/src
git commit -m "feat(app): in-memory entry flow and CPF/code masks"
```

### Task 12: As telas da entrada

**Files:**
- Create: `packages/app/src/ui/{Tela.tsx,Botao.tsx,Campo.tsx,CaixasDoCodigo.tsx,BarraDeApp.tsx,Aviso.tsx}`
- Create: `packages/app/src/telas/{Abertura,Consentimento,Cpf,Email,Codigo,FaleComADw}.tsx` e um `.stories.tsx` para cada
- Modify: `packages/app/src/rotas/arvore.tsx`, `packages/app/fidelity.config.json` (grupo `app-entrada` completo)

**Interfaces:**
- Consumes: `fluxo`, `useFluxo`, máscaras (Task 11); `Api`, `mensagemDoErro` (Task 8); `CHAVES`, `Contexto` (Task 9).
- Produces: telas puras com props (`ocupado`, `erro`, callbacks) e rotas que as ligam às mutações.

**Regra de cada tela:** o componente de tela é **puro** (props in, callbacks out, sem `useQuery`/`useMutation`), e a
rota é quem liga a mutação. Assim a story renderiza a tela com dado fixo. Valores de layout saem do nó do pen
(`bun fidelity:pen node <id> --depth 3`, de dentro de `packages/app`), com as classes da escala.

- [ ] **Step 1: Componentes de base**

`src/ui/Botao.tsx` — o `C2 · Botao` (`YNOPv`, 342 × 60). Ocupado = `aria-busy` e clique ignorado, nunca `disabled`
(o `disabled` tira o foco no meio da ação; item do `revisar-pr`, seção 6):

```tsx
import type { ButtonHTMLAttributes } from 'react'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { ocupado?: boolean; variante?: 'primario' | 'secundario' }

export function Botao({ ocupado = false, variante = 'primario', onClick, children, className = '', ...resto }: Props) {
	const cor = variante === 'primario' ? 'bg-navy text-surface' : 'bg-transparent text-navy'
	return (
		<button
			type="button"
			aria-busy={ocupado || undefined}
			onClick={e => {
				if (ocupado) return e.preventDefault()
				onClick?.(e)
			}}
			className={`h-15 w-full rounded-2xl text-lg font-bold ${cor} aria-busy:opacity-70 ${className}`}
			{...resto}
		>
			{children}
		</button>
	)
}
```

`src/ui/Tela.tsx` — o esqueleto da `04 · CPF`: app bar opcional, conteúdo com `gap-4 px-6 pt-4`, espaço flexível e
ações com `px-6 pb-7`:

```tsx
import type { ReactNode } from 'react'
import { BarraDeApp } from './BarraDeApp'

type Props = { titulo?: ReactNode; apoio?: ReactNode; voltar?: () => void; children?: ReactNode; acoes?: ReactNode }

export function Tela({ titulo, apoio, voltar, children, acoes }: Props) {
	return (
		<main className="topo-seguro pe-seguro flex min-h-full flex-col bg-bg-warm">
			{voltar !== undefined && <BarraDeApp voltar={voltar} />}
			<div className="flex flex-col gap-4 px-6 pt-4">
				{titulo && <h1 className="text-[32px] leading-[1.15] font-bold text-ink">{titulo}</h1>}
				{apoio && <p className="text-[17px] leading-[1.45] text-ink-soft">{apoio}</p>}
				{children}
			</div>
			<div className="flex-1" />
			{acoes && <div className="flex flex-col gap-3 px-6 pb-7">{acoes}</div>}
		</main>
	)
}
```

(Os `text-[32px]`, `leading-[1.15]` etc. são os valores do nó `pfoyT`; antes do commit, trocar por tokens de tipo
declarados no `@theme` — `--text-titulo: 32px; --text-titulo--line-height: 1.15;` e `--text-apoio` — e usar
`text-titulo`/`text-apoio`. Nenhum valor arbitrário fica nas telas.)

`src/ui/BarraDeApp.tsx` (`Z3qyw`, 390 × 56, seta `lucide/arrow-left`), `src/ui/Campo.tsx` (`O7k1C`: rótulo, input,
borda `border-border`, foco `border-navy`, erro `text-warn-text`), `src/ui/CaixasDoCodigo.tsx` (seis caixas sobre um
único `<input inputMode="numeric" autoComplete="one-time-code" maxLength={6}>` invisível que recebe a colagem e passa
por `limparCodigo`), `src/ui/Aviso.tsx` (faixa `bg-warn-soft text-warn-text` com ícone, `role="status"` só quando
aparece depois de uma ação). Cada um com a story ao lado (`parameters.quadro: false`).

- [ ] **Step 2: Telas puras e stories**

Para cada tela, o componente, a story com `parameters: { fidelity: { pen: '<id>' } }` e a medição
`bun run fidelity --pen <id>` até sair 0. Textos (do pen, com os ajustes da PR B):

| Tela | Id | Props | Textos |
|---|---|---|---|
| `Abertura` | `vHulV` | `aoComecar`, `aviso?: string` | "Sua casa começa aqui"; "Apartamentos do Minha Casa Minha Vida em João Pessoa, com apoio dos programas do governo."; CTA "Começar". O "Já tenho conta — Entrar" leva ao mesmo caminho (CPF + código): manter o texto e o mesmo `aoComecar`. `aviso` mostra o `Aviso` ("Sua sessão terminou. Entre de novo com o seu CPF."). |
| `Consentimento` | `oG4QT` | `aoAutorizar`, `urlDosTermos` | Os textos do nó, com a linha do aceite da PR B; "Ler os termos completos" é `<a href={urlDosTermos} target="_blank" rel="noopener">`. |
| `Cpf` | `cRRk4` | `valor`, `aoMudar`, `aoContinuar`, `ocupado`, `erro?: string` | "Vamos começar pelo seu CPF"; "Em poucos segundos você já sabe se pode seguir com a compra."; Campo "CPF" com `inputMode="numeric"` e `formatarCpf`; nota com cadeado "Consulta segura, autorizada por você."; CTA "Continuar" (desligado visualmente e sem ação enquanto `!cpfValido`). |
| `Email` | PR B | `valor`, `aoMudar`, `aoContinuar`, `ocupado`, `erro?` | Os da PR B. `type="email"`, `autoComplete="email"`. |
| `Codigo` | PR B | `destino`, `valor`, `aoMudar`, `aoEntrar`, `aoReenviar`, `segundosParaReenviar`, `ocupado`, `erro?` | Os da PR B. "Reenviar código" aparece com `segundosParaReenviar === 0`; antes, "Reenviar em 0:SS". |
| `FaleComADw` | PR B | `urlDoWhatsapp`, `aoVoltar` | Os da PR B. O WhatsApp é o geral da DW (`https://wa.me/558393616031`, o `WHATSAPP` de `packages/site/lib/conteudo.ts`), nunca o do corretor. |

Exemplo completo (as outras seguem o mesmo formato):

`src/telas/Cpf.tsx`:

```tsx
import { Lock } from 'lucide-react'
import { cpfValido, formatarCpf, limparCpf } from '../lib/mascaras'
import { Botao } from '../ui/Botao'
import { Campo } from '../ui/Campo'
import { Tela } from '../ui/Tela'

type Props = {
	valor: string
	aoMudar: (digitos: string) => void
	aoContinuar: () => void
	aoVoltar: () => void
	ocupado: boolean
	erro?: string
}

export function Cpf({ valor, aoMudar, aoContinuar, aoVoltar, ocupado, erro }: Props) {
	const pronto = cpfValido(valor)
	return (
		<Tela
			voltar={aoVoltar}
			titulo="Vamos começar pelo seu CPF"
			apoio="Em poucos segundos você já sabe se pode seguir com a compra."
			acoes={
				<Botao ocupado={ocupado} aria-disabled={!pronto || undefined} onClick={() => pronto && aoContinuar()}>
					Continuar
				</Botao>
			}
		>
			<Campo
				rotulo="CPF"
				inputMode="numeric"
				autoComplete="off"
				value={formatarCpf(valor)}
				onChange={e => aoMudar(limparCpf(e.target.value))}
				readOnly={ocupado}
				erro={erro}
			/>
			<p className="flex items-center gap-2 text-[15px] leading-[1.45] text-ink-mute">
				<Lock size={20} aria-hidden="true" />
				Consulta segura, autorizada por você.
			</p>
		</Tela>
	)
}
```

`src/telas/Cpf.stories.tsx`:

```tsx
import type { Meta, StoryObj } from '@storybook/react-vite'
import { Cpf } from './Cpf'

const meta: Meta<typeof Cpf> = {
	title: 'Entrada/04 · CPF',
	component: Cpf,
	args: { valor: '', aoMudar: () => {}, aoContinuar: () => {}, aoVoltar: () => {}, ocupado: false },
}
export default meta

export const Vazio: StoryObj<typeof Cpf> = { parameters: { fidelity: { pen: 'cRRk4' } } }
export const Preenchido: StoryObj<typeof Cpf> = { args: { valor: '52998224725' } }
export const ComErro: StoryObj<typeof Cpf> = {
	args: { valor: '52998224725', erro: 'Muitas tentativas. Espere alguns minutos e tente de novo.' },
}
```

- [ ] **Step 3: Ligar as rotas**

Em `src/rotas/arvore.tsx`, trocar as `Provisoria` da entrada. O padrão de cada rota (exemplo do CPF; as outras
iguais):

```tsx
import { useMutation } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { ErroDaApi, mensagemDoErro } from '../api/erros'
import { fluxo, useFluxo } from '../entrada/fluxo'
import { Cpf } from '../telas/Cpf'

function RotaDoCpf() {
	const { api } = rotas.cpf.useRouteContext()
	const navegar = useNavigate()
	const { codigoCorretor } = useFluxo()
	const [cpf, setCpf] = useState('')
	const identificar = useMutation({
		mutationFn: () => api.identificar(cpf, codigoCorretor ?? undefined),
		onSuccess: r => {
			fluxo.identificado(cpf, r)
			if (r.situacao === 'CODIGO_ENVIADO') void navegar({ to: '/codigo' })
			else if (r.situacao === 'INFORME_CONTATO') void navegar({ to: '/email' })
			else void navegar({ to: '/fale-com-a-dw' })
		},
		onError: e => {
			if (e instanceof ErroDaApi && e.codigo === 'TERMOS_DESATUALIZADOS') void navegar({ to: '/consentimento' })
		},
	})
	return (
		<Cpf
			valor={cpf}
			aoMudar={setCpf}
			aoContinuar={() => identificar.mutate()}
			aoVoltar={() => void navegar({ to: '/consentimento' })}
			ocupado={identificar.isPending}
			erro={identificar.isError ? mensagemDoErro(identificar.error) : undefined}
		/>
	)
}
```

Guardas (`beforeLoad`) de cada rota da entrada:
- `/abertura`: com sessão, `redirect({ to: '/' })`; lê `?c=` e chama `fluxo.guardarCorretor`; `validateSearch` aceita
  `aviso: 'sessao'` e `c: string`.
- `/consentimento`: nenhuma; `aoAutorizar` chama `fluxo.aceitar()` e vai para `/cpf`. `urlDosTermos =
  ${import.meta.env.VITE_SITE_URL}/termos`.
- `/cpf`: sem `fluxo.ler().aceite`, `redirect({ to: '/consentimento' })`.
- `/email`: sem `desafioId`, `redirect({ to: '/cpf' })`. Sucesso: `fluxo.contatoInformado(r.destino)` e `/codigo`.
- `/codigo`: sem `desafioId` ou sem `destino`, `redirect({ to: '/cpf' })` (Review Focus 3). Sucesso:
  `sessao.entrar({ token, refreshToken })`, `fluxo.zerar()`, `queryClient.removeQueries()`, `navigate({ to: '/', replace: true })`.
  `DESAFIO_EXPIRADO`/`DESAFIO_INVALIDO`: `fluxo.zerar()` e `/cpf` com a mensagem. Reenviar: espera de 30 s contada
  com `setInterval` a partir da montagem e de cada reenvio; o campo fica `readOnly` com o pedido em voo.
- `/fale-com-a-dw`: nenhuma.

- [ ] **Step 4: Régua**

Completar o grupo `app-entrada` do `fidelity.config.json` com os ids da PR B e rodar
`cd packages/app && bun run fidelity --group app-entrada`.
Expected: código de saída 0. Divergência se resolve com token; valor fora da escala no pen é achado contra o pen
(registrar na PR).

- [ ] **Step 5: Rodar e commitar**

Run: `cd packages/app && bun test src && bun x tsc --noEmit && bun x vite build`
Expected: PASS.

```bash
git add packages/app
git commit -m "feat(app): entry screens from CPF to code, with stories on the fidelity gauge"
```

### Task 13: e2e da entrada contra a API de verdade

**Files:**
- Modify: `packages/api/scripts/api-percurso.ts` (leitor do código)
- Create: `packages/app/playwright.config.ts`, `packages/app/e2e/apoio.ts`, `packages/app/e2e/entrada.spec.ts`
- Create: `packages/api/scripts/seed-app.ts`

**Interfaces:**
- Consumes: as rotas da Task 12; `api-percurso.ts` (sobe a API real com o `MockEmailProvider`).
- Produces: `GET http://localhost:3313/codigo?para=<email>` → `{ codigo }` (só quando `PORTA_DO_LEITOR_DE_CODIGO`
  está definida, só no script de e2e); `bun run test:e2e` em `packages/app`.

- [ ] **Step 1: O leitor do código**

No fim de `packages/api/scripts/api-percurso.ts`, depois do `registerSingleton` do e-mail:

```ts
/**
 * Só para o e2e do app (task 29, frente 3): o código mandado ao e-mail, lido do `MockEmailProvider`. Liga só com
 * `PORTA_DO_LEITOR_DE_CODIGO`, e este script recusa banco que não seja local (`exigirBancoLocal`).
 */
const portaDoLeitor = process.env.PORTA_DO_LEITOR_DE_CODIGO
if (portaDoLeitor) {
	const email = container.resolve(EmailProvider as never) as InstanceType<typeof MockEmailProvider>
	Bun.serve({
		port: Number(portaDoLeitor),
		hostname: '127.0.0.1',
		fetch(req) {
			const para = new URL(req.url).searchParams.get('para')
			const ultimo = email.enviados.filter(e => e.para === para).at(-1)
			const codigo = /(\d{6})/.exec(ultimo?.html ?? '')?.[1] ?? null
			return Response.json({ codigo })
		},
	})
	console.log(`leitor de código ouvindo em http://127.0.0.1:${portaDoLeitor}`)
}
```

(O `MockEmailProvider` precisa ser o mesmo singleton que o usecase usa: resolver depois do `registerSingleton`.)

`packages/api/scripts/seed-app.ts`: apaga e recria um banco local `dw_app_e2e` no 5437 (como o
`seed-percurso.ts`: conferir e copiar a parte que cria o banco e roda as migrations), semeia um empreendimento
publicado com duas unidades disponíveis e um cliente com CPF `52998224725` e e-mail `cadastrado@exemplo.com`, sem
jornada.

- [ ] **Step 2: Config do Playwright**

`packages/app/playwright.config.ts`:

```ts
import { defineConfig, devices } from '@playwright/test'

/**
 * O e2e do app contra a API de verdade (`api-percurso.ts`, com o e-mail de mentira) num banco local semeado.
 * Portas próprias (3310 app, 3311 API, 3312 Supabase de mentira, 3313 leitor do código): não reaproveita servidor
 * de outro worktree (lição de 13/10).
 */
const DATABASE_URL = process.env.APP_E2E_DATABASE_URL ?? 'postgres://postgres:postgres@127.0.0.1:5437/dw_app_e2e'

export default defineConfig({
	testDir: './e2e',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 60_000,
	use: { baseURL: 'http://localhost:3310', trace: 'retain-on-failure', ...devices['Pixel 7'] },
	webServer: [
		{
			command: 'bun scripts/seed-app.ts && bun scripts/api-percurso.ts',
			cwd: '../api',
			url: 'http://localhost:3311/health',
			reuseExistingServer: false,
			timeout: 120_000,
			env: {
				DATABASE_URL,
				PORT: '3311',
				PORTA_SUPABASE_LOCAL: '3312',
				PORTA_DO_LEITOR_DE_CODIGO: '3313',
				CORS_ORIGINS: 'http://localhost:3310',
				APP_DO_CLIENTE_ABERTO: 'true',
			},
		},
		{
			command: 'bun x vite --port 3310 --strictPort',
			url: 'http://localhost:3310',
			reuseExistingServer: false,
			env: { VITE_API_URL: 'http://localhost:3311', VITE_SITE_URL: 'http://localhost:3000' },
		},
	],
})
```

Conferir em `packages/api/scripts/percurso/ambiente.ts` se ele sobrescreve `CORS_ORIGINS` ou
`APP_DO_CLIENTE_ABERTO`; se sobrescrever, respeitar o valor que vem do ambiente quando definido.

- [ ] **Step 3: Os testes**

`packages/app/e2e/apoio.ts`:

```ts
import { expect, type Page } from '@playwright/test'

export async function codigoMandadoPara(email: string): Promise<string> {
	let codigo: string | null = null
	await expect
		.poll(async () => {
			const r = await fetch(`http://127.0.0.1:3313/codigo?para=${encodeURIComponent(email)}`)
			codigo = ((await r.json()) as { codigo: string | null }).codigo
			return codigo
		})
		.not.toBeNull()
	return codigo as unknown as string
}

export async function entrarPeloCpf(page: Page, cpf: string) {
	await page.goto('/abertura')
	await page.getByRole('button', { name: 'Começar' }).click()
	await page.getByRole('button', { name: /Autorizo/ }).click()
	await page.getByLabel('CPF').fill(cpf)
	await page.getByRole('button', { name: 'Continuar' }).click()
}
```

`packages/app/e2e/entrada.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { codigoMandadoPara, entrarPeloCpf } from './apoio'

test('CPF novo: aceite, e-mail, código e a análise', async ({ page }) => {
	await entrarPeloCpf(page, '11144477735')
	await expect(page.getByRole('heading', { name: 'Qual é o seu e-mail?' })).toBeVisible()
	await page.getByLabel('E-mail').fill('nova@exemplo.com')
	await page.getByRole('button', { name: 'Continuar' }).click()
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	await page.getByLabel(/código/i).fill(await codigoMandadoPara('nova@exemplo.com'))
	await page.getByRole('button', { name: 'Entrar' }).click()
	await expect(page).toHaveURL(/\/analisando$/)
})

test('CPF cadastrado: o código vai direto ao e-mail do cadastro, mascarado', async ({ page }) => {
	await entrarPeloCpf(page, '52998224725')
	await expect(page.getByText('c***@exemplo.com')).toBeVisible()
	await page.getByLabel(/código/i).fill(await codigoMandadoPara('cadastrado@exemplo.com'))
	await page.getByRole('button', { name: 'Entrar' }).click()
	await expect(page).toHaveURL(/\/analisando$/)
})

test('recarregar na tela do código volta ao CPF, sem tela quebrada', async ({ page }) => {
	await entrarPeloCpf(page, '52998224725')
	await expect(page.getByRole('heading', { name: 'Digite o código' })).toBeVisible()
	await page.reload()
	await expect(page).toHaveURL(/\/(cpf|consentimento)$/)
})

test('código errado mostra quantas tentativas restam', async ({ page }) => {
	await entrarPeloCpf(page, '52998224725')
	await page.getByLabel(/código/i).fill('000000')
	await page.getByRole('button', { name: 'Entrar' }).click()
	await expect(page.getByText(/Código errado\. Restam 4 tentativas\./)).toBeVisible()
})

test('sessão vencida: o token curto expira e o app renova sem sair da tela', async ({ page }) => {
	await entrarPeloCpf(page, '52998224725')
	await page.getByLabel(/código/i).fill(await codigoMandadoPara('cadastrado@exemplo.com'))
	await page.getByRole('button', { name: 'Entrar' }).click()
	await expect(page).toHaveURL(/\/analisando$/)
	// a página recarregada perde o token curto (memória) e só tem o refresh: o app renova e segue
	await page.reload()
	await expect(page).not.toHaveURL(/\/abertura/)
})
```

O teste de sessão vencida é a **prova do vermelho** da spec: com o `renovarUmaVez` trocado por `return null` no
`criarCliente`, ele cai na abertura. Rodar uma vez assim, ver falhar, desfazer.

Os dois e-mails semeados e o rate limit por IP (10/min nas rotas da identificação): o e2e roda em série e fica
abaixo; se passar, subir o limite só no `ambiente.ts` do percurso, nunca no código de produção.

- [ ] **Step 4: Rodar**

Run: `cd packages/app && bun x playwright install chromium && bun run test:e2e`
Expected: 5 passed.

- [ ] **Step 5: Commit**

```bash
git add packages/app packages/api/scripts
git commit -m "test(app): end-to-end entry against the real API with the fake e-mail"
```

**Fechar a PR D:** `revisar-pr`, push, PR com o placar do `bun run fidelity --group app-entrada` e o resultado do e2e.

---

## PR E — `feat/task-29-app-e-explorar`

Worktree `.worktrees/task-29-e`, a partir da `main` com A, B e C (e D, se já mesclada; senão, rebase depois).

### Task 14: Analisando e o resultado

**Files:**
- Create: `packages/app/src/telas/{Analisando,ResultadoPodeContinuar,ResultadoPrecisaAvaliar}.tsx` + stories
- Modify: `packages/app/src/rotas/arvore.tsx`
- Test: `packages/app/src/lib/resultado.test.ts`, `packages/app/src/lib/resultado.ts`

**Interfaces:**
- Consumes: `api.avaliarCredito()`; `CHAVES.jornada`.
- Produces: `resultadoDoCredito(estado: string): 'pode-continuar' | 'precisa-avaliar' | 'seguir'`.

- [ ] **Step 1: Teste que falha**

`src/lib/resultado.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { resultadoDoCredito } from './resultado'

describe('resultado do crédito (reação local da 05, plano R4)', () => {
	it('PODE_CONTINUAR mostra a 06', () => expect(resultadoDoCredito('PODE_CONTINUAR')).toBe('pode-continuar'))
	it('BLOQUEADO_CORRETOR mostra a 07', () => expect(resultadoDoCredito('BLOQUEADO_CORRETOR')).toBe('precisa-avaliar'))
	it('qualquer outro estado (já passou do crédito) segue para a guarda', () => {
		expect(resultadoDoCredito('EM_ANALISE')).toBe('seguir')
		expect(resultadoDoCredito('ESTADO_NOVO_DA_API')).toBe('seguir')
	})
})
```

- [ ] **Step 2: Rodar e ver falhar** — `cd packages/app && bun test src/lib/resultado.test.ts` → FAIL.

- [ ] **Step 3: Implementar**

`src/lib/resultado.ts`:

```ts
/** A 05 chama o crédito e reage ao próprio sucesso (CLAUDE.md, "Estados de passagem"): 06, 07 ou segue. */
export function resultadoDoCredito(estado: string): 'pode-continuar' | 'precisa-avaliar' | 'seguir' {
	if (estado === 'PODE_CONTINUAR') return 'pode-continuar'
	if (estado === 'BLOQUEADO_CORRETOR') return 'precisa-avaliar'
	return 'seguir'
}
```

Telas puras (ids `BFXIr`, `A96eq`, `LFONu`, textos do pen com os ajustes da PR B; CTA "Ver apartamentos" leva a
`/explorar`). A rota `/analisando`:

```tsx
function RotaDaAnalise() {
	const { api, queryClient } = rotas.analisando.useRouteContext()
	const navegar = useNavigate()
	const [resultado, setResultado] = useState<ReturnType<typeof resultadoDoCredito> | null>(null)
	const credito = useMutation({
		mutationFn: async () => {
			// a tela fica pelo menos 2 s: menos que isso pisca e parece erro
			const [r] = await Promise.all([api.avaliarCredito(), new Promise(ok => setTimeout(ok, 2000))])
			return r
		},
		onSuccess: r => {
			void queryClient.invalidateQueries({ queryKey: CHAVES.jornada })
			const proximo = resultadoDoCredito(r.estado)
			if (proximo === 'seguir') void navegar({ to: '/', replace: true })
			else setResultado(proximo)
		},
	})
	useEffect(() => {
		if (credito.isIdle) credito.mutate()
	}, [credito])
	if (credito.isError)
		return <TelaDeErro erro={credito.error} aoTentarDeNovo={() => credito.mutate()} />
	if (resultado === 'pode-continuar') return <ResultadoPodeContinuar aoVer={() => void navegar({ to: '/explorar' })} />
	if (resultado === 'precisa-avaliar') return <ResultadoPrecisaAvaliar aoVer={() => void navegar({ to: '/explorar' })} />
	return <Analisando />
}
```

(`POST /jornada/credito` repetido só devolve onde a jornada está — o `StrictMode` montar duas vezes em dev não
quebra nada, mas o `isIdle` evita o segundo pedido.)

- [ ] **Step 4: Rodar e commitar**

Run: `cd packages/app && bun test src && bun x tsc --noEmit && bun run fidelity --pen BFXIr && bun run fidelity --pen A96eq`
Expected: PASS e régua 0 nas duas.

```bash
git add packages/app
git commit -m "feat(app): analysis screen reacts to the credit step"
```

### Task 15: Explorar, com o aviso e a busca por bairro

**Files:**
- Create: `packages/app/src/telas/Explorar.tsx` + stories (sem aviso: `m4I76`; com aviso: id da PR B),
  `packages/app/src/ui/BarraDeBaixo.tsx` + story, `packages/app/src/ui/Faixa.tsx`
- Create: `packages/app/src/lib/busca.ts`
- Modify: `packages/app/src/rotas/arvore.tsx`
- Test: `packages/app/src/lib/busca.test.ts`

**Interfaces:**
- Consumes: `api.vitrine()`, `api.obterJornada()`, `pedeAvisoDeIdentidade`, `CHAVES`.
- Produces: `filtrarPorBairro(itens: ItemDaVitrine[], busca: string): ItemDaVitrine[]`.

- [ ] **Step 1: Teste que falha**

`src/lib/busca.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { ItemDaVitrine } from '../api/tipos'
import { filtrarPorBairro } from './busca'

const item = (nome: string, bairro: string): ItemDaVitrine => ({
	id: nome,
	nome,
	bairro,
	cidade: 'João Pessoa',
	uf: 'PB',
	fotos: [],
	quartos: null,
	metragem: null,
})
const itens = [item('Jardim Sul', 'Mangabeira'), item('Bela Vista', 'Bancários'), item('Mar Azul', 'Manaíra')]

describe('busca por bairro', () => {
	it('vazia devolve tudo', () => expect(filtrarPorBairro(itens, '  ')).toHaveLength(3))
	it('ignora acento e caixa', () => {
		expect(filtrarPorBairro(itens, 'bancarios').map(i => i.nome)).toEqual(['Bela Vista'])
		expect(filtrarPorBairro(itens, 'MANAÍRA').map(i => i.nome)).toEqual(['Mar Azul'])
	})
	it('acha por pedaço do nome do bairro', () => {
		expect(filtrarPorBairro(itens, 'man').map(i => i.nome)).toEqual(['Jardim Sul', 'Mar Azul'])
	})
})
```

- [ ] **Step 2: Rodar e ver falhar** — FAIL, módulo inexistente.

- [ ] **Step 3: Implementar**

`src/lib/busca.ts`:

```ts
import type { ItemDaVitrine } from '../api/tipos'

const normalizar = (s: string) =>
	s
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.trim()

/** A vitrine vem inteira (é pequena, e a API não busca): o filtro roda na tela. */
export function filtrarPorBairro(itens: ItemDaVitrine[], busca: string): ItemDaVitrine[] {
	const termo = normalizar(busca)
	if (!termo) return itens
	return itens.filter(i => normalizar(i.bairro).includes(termo))
}
```

`Explorar` puro: props `itens`, `busca`, `aoBuscar`, `avisoDeIdentidade: boolean`, `aoAbrir(id)`, `carregando`,
`erro?`. Saudação "Olá!" (PR B), a `Faixa` com o texto da decisão 3 quando `avisoDeIdentidade`, campo "Buscar por
bairro", "Todos os apartamentos" com "N imóveis" (singular "1 imóvel"), cards com a primeira foto (`<img
loading="lazy" onError>` que troca por um bloco `bg-ph-warm`, item do `revisar-pr` seção 5), nome, bairro e faixa
de quartos/metragem ("2 quartos · 45 m²"; com faixa, "2 a 3 quartos"). Vazio: "Nenhum imóvel neste bairro." A
`BarraDeBaixo` com Explorar ativo (`aria-current="page"`) e os outros três como `<span aria-disabled="true">` com
"em breve", sem link.

Rota `/explorar`: `useQuery` da vitrine e da jornada (`CHAVES.vitrine`, `CHAVES.jornada`); o aviso é
`pedeAvisoDeIdentidade(jornada.telaAtual)`; a busca fica em `useState` (sem URL nesta frente).

- [ ] **Step 4: Rodar e commitar**

Run: `cd packages/app && bun test src && bun x tsc --noEmit && bun run fidelity --pen m4I76`
Expected: PASS; régua 0 (e na variante com aviso).

```bash
git add packages/app
git commit -m "feat(app): explore screen with the identity notice and neighbourhood search"
```

### Task 16: Detalhe, interesse, régua e e2e

**Files:**
- Create: `packages/app/src/telas/{Detalhe,ConfirmarInteresse}.tsx` + stories, `packages/app/src/lib/dinheiro.ts`
- Create: `packages/app/e2e/explorar.spec.ts`
- Modify: `packages/app/src/rotas/arvore.tsx`, `packages/app/fidelity.config.json` (grupo `app-explorar` completo)
- Test: `packages/app/src/lib/dinheiro.test.ts`

**Interfaces:**
- Consumes: `api.obterEmpreendimento`, `api.listarUnidades`, `api.registrarInteresse`; `PreferenciaAndar`.
- Produces: `menorValorDisponivel(unidades: Unidade[]): string | null`, `formatarReais(valor: string): string`.

- [ ] **Step 1: Teste que falha**

`src/lib/dinheiro.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import type { Unidade } from '../api/tipos'
import { formatarReais, menorValorDisponivel } from './dinheiro'

const u = (valor: string, estado = 'DISPONIVEL'): Unidade => ({ id: valor, quartos: 2, metragem: 45, valor, estado })

describe('dinheiro', () => {
	it('o menor valor entre as disponíveis', () => {
		expect(menorValorDisponivel([u('210000.00'), u('189000.00'), u('150000.00', 'VENDIDA')])).toBe('189000.00')
	})
	it('sem disponível, nulo', () => expect(menorValorDisponivel([u('150000.00', 'VENDIDA')])).toBeNull())
	it('formata em reais sem centavos quando redondo', () => {
		expect(formatarReais('189000.00')).toBe('R$ 189.000')
		expect(formatarReais('189000.50')).toBe('R$ 189.000,50')
	})
})
```

Conferir o valor exato de `EstadoUnidade.DISPONIVEL` em `packages/api/src/estoque/enums` e o formato do `valor`
(string decimal) antes de rodar; ajustar o teste ao que a API manda.

- [ ] **Step 2: Rodar e ver falhar** — FAIL.

- [ ] **Step 3: Implementar**

`src/lib/dinheiro.ts`:

```ts
import type { Unidade } from '../api/tipos'

export function menorValorDisponivel(unidades: Unidade[]): string | null {
	const valores = unidades.filter(u => u.estado === 'DISPONIVEL').map(u => u.valor)
	if (valores.length === 0) return null
	return valores.reduce((menor, v) => (Number(v) < Number(menor) ? v : menor))
}

export function formatarReais(valor: string): string {
	const n = Number(valor)
	const redondo = Number.isInteger(n)
	return n.toLocaleString('pt-BR', {
		style: 'currency',
		currency: 'BRL',
		minimumFractionDigits: redondo ? 0 : 2,
		maximumFractionDigits: 2,
	}).replace(/ /g, ' ')
}
```

`Detalhe` puro (`y8fQz` ajustada): galeria com contador "1 / N", bairro e cidade, nome, características, "A partir
de R$ X" com "O valor final depende da sua análise." (some sem unidade disponível), "No condomínio" com as
`caracteristicas`, CTA "Tenho interesse" → `/imoveis/$id/interesse`.

`ConfirmarInteresse` puro (`Yhmcp` ajustada): props `preferencia`, `aoEscolher`, `aoEnviar`, `aoDesistir`,
`ocupado`, `erro?`, `enviado: boolean`. As três pílulas como `role="radiogroup"` com `role="radio"` e
`aria-checked`. "Enviar interesse" só age com uma preferência escolhida. Depois do 201 (ou de
`INTERESSE_JA_REGISTRADO`), a tela mostra "Interesse enviado. A equipe da DW vai falar com você pelo WhatsApp." e o
botão "Voltar aos imóveis".

Rota do interesse: `useMutation` com `api.registrarInteresse({ empreendimentoId: id, preferenciaAndar })`;
`INTERESSE_JA_REGISTRADO` conta como enviado (a mensagem do mapa explica).

- [ ] **Step 4: Régua e e2e**

Completar o grupo `app-explorar` (incluindo a variante com aviso e a barra de baixo) e rodar
`cd packages/app && bun run fidelity --group app-explorar` → 0.

`packages/app/e2e/explorar.spec.ts`:

```ts
import { expect, test } from '@playwright/test'
import { codigoMandadoPara, entrarPeloCpf } from './apoio'

test('do código ao interesse registrado', async ({ page }) => {
	await entrarPeloCpf(page, '52998224725')
	await page.getByLabel(/código/i).fill(await codigoMandadoPara('cadastrado@exemplo.com'))
	await page.getByRole('button', { name: 'Entrar' }).click()
	await page.getByRole('button', { name: 'Ver apartamentos' }).click()
	await expect(page.getByText(/Em breve você confirma sua identidade/)).toBeVisible()
	await page.getByRole('link', { name: /Residencial/ }).first().click()
	await page.getByRole('button', { name: 'Tenho interesse' }).click()
	await page.getByRole('radio', { name: 'Térreo' }).click()
	await page.getByRole('button', { name: 'Enviar interesse' }).click()
	await expect(page.getByText(/Interesse enviado/)).toBeVisible()
})
```

(O empreendimento semeado no `seed-app.ts` se chama "Residencial Jardim Sul".)

Run: `cd packages/app && bun run test:e2e`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add packages/app
git commit -m "feat(app): property detail and interest with floor preference"
```

**Fechar a PR E:** `revisar-pr`, push, PR com os placares da régua e do e2e.

---

## PR F — `chore/task-29-app-f-entrega`

### Task 17: APK de teste, registro e o que o Gabriel liga

**Files:**
- Modify: `packages/app/README.md` (seção "APK de teste")
- Modify: `docs/BACKLOG.md`, `docs/estado-do-projeto.md`
- Modify (vault): `~/Desktop/job/psb/02 - Areas/Projects Dashboard.md` (linha do DW Aprova)

- [ ] **Step 1: APK**

De dentro de `packages/app`, com `VITE_API_URL` apontando para a API de produção:

```bash
bun x vite build && bun x cap sync android && (cd android && ./gradlew assembleDebug)
```

Expected: `android/app/build/outputs/apk/debug/app-debug.apk`. Instalar num Android (`adb install -r` ou mandar o
arquivo), abrir, e conferir que a abertura carrega e, com o `APP_DO_CLIENTE_ABERTO=false`, o CPF mostra "O
aplicativo ainda não está disponível. Volte em breve." (o 404 `ROTA_NAO_ENCONTRADA`). Documentar os passos no README.
Sem Android Studio/SDK na máquina, registrar na PR como pendência do Gabriel com o passo a passo.

- [ ] **Step 2: Registro**

- `docs/BACKLOG.md`, linha da 29: "Frente 3 entregue (#A–#F, data)", com o que ficou fora (face, pré-aprovação,
  sair da conta, Minha compra, Notificações, lojas) e o que falta para abrir (`APP_DO_CLIENTE_ABERTO`, texto dos
  termos revisado).
- `docs/estado-do-projeto.md`: o `packages/app` existe, como rodar, onde está publicado.
- Projects Dashboard: status e próximo passo do DW Aprova.
- Lista para o Gabriel mover no ClickUp (a 29 segue aberta até a frente 4).

- [ ] **Step 3: Commit e PR**

```bash
git add packages/app/README.md docs
git commit -m "docs: record task 29 front 3 delivered"
```

---

## Pipeline (como os cinco agentes usam este plano)

Mesmo protocolo de 12/10 (`scratchpad/pipeline/`: `PROTOCOLO`, `fila`, `decisoes`, `perguntas`, `log`), com os
papéis que o Gabriel pediu em 16/10:

| Agente | Faz | Não faz |
|---|---|---|
| **Implementador** | Toma as tasks na ordem (A → B → C → D/E → F), uma worktree por PR (`.worktrees/task-29-<letra>`), TDD, commit, push, abre a PR depois do `revisar-pr`. | Mesclar; escrever "@codex". |
| **Revisor** | A cada head novo: `revisar-pr` sobre o diff, leitura dos comentários do Codex, veredito como comentário `<!-- revisor head=SHA veredito=APROVADO|MUDANCAS -->` citando o que foi feito com **cada** comentário do Codex no head. | Corrigir código. |
| **Aprovador** | Vigia as PRs; mescla quando: veredito APROVADO no head atual, todo comentário do Codex respondido, testes locais verdes (unit + tsc + lint; e2e do app na porta dele). Aplica a regra de migration: a 0074 em produção só com o ok do Gabriel, e o deploy da API só depois dela. | Mesclar a PR B sem o ok do Gabriel no desenho. |
| **Testes** | Roda em cada head a bateria da API (com a trava do 5437), `bun test`/`tsc`/régua/e2e do app (portas 3310–3313 próprias), e a prova do vermelho de cada task; posta o placar na PR. | Mudar teste para passar. |
| **Comunicação** | Atualiza `docs/BACKLOG.md` a cada PR aberta/mesclada, o `estado-do-projeto.md`, o ClickUp da 29 (MCP `clickup-piaf`, folder do DW Aprova) e o Projects Dashboard; junta as perguntas que só o Gabriel responde num resumo curto. | Decidir pelo Gabriel. |

**Paradas que esperam o Gabriel:** aprovar o desenho da PR B; aplicar a 0074 em produção e o Manual Deploy no
Render; criar o projeto na Vercel e as envs; acrescentar as origens ao `CORS_ORIGINS`; revisar o texto dos termos;
instalar o APK. Nenhuma outra decisão para o pipeline.
