# Task 29, frente 2 — documentos da entrada no app — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O onboarding do app pede 2 contracheques para a renda formal (e para as duas rendas) e nenhum documento para a informal, pela mesma régua da primeira leva do Hub.

**Architecture:** A quantidade sai de `exigencias('PRIMEIRA', renda)` (`documento/objects/Exigencias.ts`) por uma função nova, `documentosDeRendaNaEntrada`. A `Jornada` perde a constante `DOCUMENTOS_EXIGIDOS = 4` e passa a receber a renda nos métodos que contam documento; o informal vai de `TIPO_RENDA_ESCOLHIDO` a `DOCUMENTOS_PENDENTES` numa chamada só. Sem estado novo, sem migration.

**Tech Stack:** Bun, TypeScript, Hono, Drizzle, Postgres local na 5437, `bun:test`.

**Spec:** `docs/superpowers/specs/2026-10-16-task-29-documentos-da-entrada-design.md`

## Global Constraints

- Testes só de dentro de `packages/api` (`bun test`); nunca `bun run test` da raiz (o `.env` da raiz é o banco remoto).
- Todo import de token de DI leva `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`.
- `biome check --write`/`format --write` só nos arquivos tocados.
- Commits em inglês, sem `Co-Authored-By`, sem atribuição ao Claude. Autor Gabriel (o `git config` do repo já é ele).
- O erro da renda que não pede documento é o `TIPO_NAO_EXIGIDO` que já existe em `documento/errors` (409), não um código novo (ajuste da spec, Task 3).
- Teste antes da implementação, e prova do vermelho em cada regra nova.

## Review Focus

1. **A renda muda depois do passo da renda** (o corretor troca de informal para formal no Hub): a jornada do informal parada em `DOCUMENTOS_PENDENTES` com 0 passa a pedir 2, e a tela volta para `DOCUMENTOS_CLT`. Teste na Task 2.
2. **Renda nula na confirmação** (cliente sem renda com um documento `ENVIANDO`): `ConfirmarDocumentoDoOnboarding` recusa com `TIPO_RENDA_NAO_ESCOLHIDO`, como o envio. Teste na Task 2.
3. **Reenvio depois de devolução com 2 já contados:** a contagem não passa de 2. Teste na Task 2 (entidade).
4. **Linha antiga com 3 ou 4** no banco: `restore` dá `JORNADA_CORROMPIDA`. Teste na Task 2.
5. **A régua e a entrada divergirem** se alguém mudar a primeira leva: o teste de `documentosDeRendaNaEntrada` percorre todo `TipoRenda` contra `exigencias('PRIMEIRA')`. Task 1.

---

### Task 1: `documentosDeRendaNaEntrada` na régua das levas

**Files:**
- Modify: `packages/api/src/documento/objects/Exigencias.ts`
- Test: `packages/api/src/documento/objects/Exigencias.test.ts`

**Interfaces:**
- Produces: `documentosDeRendaNaEntrada(renda: TipoRenda | null): number` e `MAXIMO_DE_DOCUMENTOS_NA_ENTRADA: number` (= 2), exportados de `@documento/objects` (conferir que `documento/objects/index.ts` reexporta `Exigencias`; se não, importar de `@documento/objects/Exigencias`).

- [ ] **Step 1: Teste que falha** — no fim de `Exigencias.test.ts`:

```ts
describe('documentos de renda na entrada do app (task 29, frente 2)', () => {
	it('formal e as duas rendas mandam 2 contracheques; informal e sem renda, nenhum', () => {
		expect(documentosDeRendaNaEntrada(TipoRenda.FORMAL)).toBe(2)
		expect(documentosDeRendaNaEntrada(TipoRenda.FORMAL_E_INFORMAL)).toBe(2)
		expect(documentosDeRendaNaEntrada(TipoRenda.INFORMAL)).toBe(0)
		expect(documentosDeRendaNaEntrada(null)).toBe(0)
	})

	it('é a quantidade de contracheques da primeira leva, para toda renda', () => {
		for (const renda of [null, ...Object.values(TipoRenda)]) {
			const daLeva = exigencias('PRIMEIRA', renda)
				.filter(e => e.tipo === TipoDocumento.CONTRACHEQUE)
				.reduce((soma, e) => soma + e.quantidade, 0)
			expect(documentosDeRendaNaEntrada(renda)).toBe(daLeva)
		}
	})

	it('o máximo é o da renda que mais pede', () => {
		expect(MAXIMO_DE_DOCUMENTOS_NA_ENTRADA).toBe(2)
	})
})
```

E no import do topo, somar `documentosDeRendaNaEntrada` e `MAXIMO_DE_DOCUMENTOS_NA_ENTRADA`.

- [ ] **Step 2:** `cd packages/api && bun test src/documento/objects/Exigencias.test.ts` → FAIL (export inexistente).

- [ ] **Step 3: Implementação** — em `Exigencias.ts`, depois de `exigencias`:

```ts
/**
 * Quantos documentos de renda o app pede na entrada (task 29, frente 2): os contracheques da primeira leva, a mesma
 * régua do Hub. Formal e as duas rendas, 2; informal, nenhum (o extrato fica na segunda leva); sem renda, nenhum.
 * O RG e o comprovante de residência da primeira leva não entram: no app, a identidade é outro passo.
 */
export function documentosDeRendaNaEntrada(renda: TipoRenda | null): number {
	return exigencias('PRIMEIRA', renda)
		.filter(e => e.tipo === TipoDocumento.CONTRACHEQUE)
		.reduce((soma, e) => soma + e.quantidade, 0)
}

/** O maior número que uma jornada pode ter contado: o limite do `restore` da `Jornada`. */
export const MAXIMO_DE_DOCUMENTOS_NA_ENTRADA = Math.max(
	...Object.values(TipoRenda).map(documentosDeRendaNaEntrada),
)
```

- [ ] **Step 4:** o mesmo comando → PASS.
- [ ] **Step 5:** `git add` dos dois arquivos; `git commit -m "feat: derive the app entry documents from the first batch rule"`.

---

### Task 2: a `Jornada` conta pela renda, e os usecases passam a renda

**Files:**
- Modify: `packages/api/src/jornada/entities/Jornada.ts`, `packages/api/src/jornada/enums/TelaId.ts`
- Modify: `packages/api/src/documento/usecases/EnviarDocumentoDoOnboarding.ts`, `ConfirmarDocumentoDoOnboarding.ts`, `packages/api/src/jornada/usecases/ObterJornada.ts`
- Modify: `packages/api/src/documento/enums/TipoDocumento.ts` (tira `exigidosNoOnboarding` e `QUANTIDADE_NO_ONBOARDING`)
- Modify: `packages/api/src/documento/handlers/external.ts` (`TIPO_NAO_EXIGIDO: 409` no `POST /documentos/onboarding`)
- Modify (comentários "quatro" → "dois"): `documento/objects/devolucoesEmAberto.ts`, `devolucoesEmAberto.test.ts`, `documento/repositories/DocumentoRepository.test.ts`
- Test: `jornada/entities/Jornada.test.ts`, `jornada/repositories/JornadaRepository.test.ts`, `jornada/usecases/ObterJornada.test.ts`, `documento/usecases/EnviarDocumentoDoOnboarding.test.ts`, `EnviarDocumentoDoOnboarding.integracao.test.ts`, `ConfirmarDocumentoDoOnboarding.test.ts`, `documento/enums/TipoDocumento.test.ts` (apagar o teste do onboarding; se o arquivo ficar vazio, apagar o arquivo)

**Interfaces:**
- Consumes: `documentosDeRendaNaEntrada`, `MAXIMO_DE_DOCUMENTOS_NA_ENTRADA` (Task 1).
- Produces (Jornada): `rendaInformada(renda: TipoRenda)`, `registrarDocumentoDeRenda(renda: TipoRenda | null)`, `enviarParaAnalise(renda: TipoRenda | null)`, `documentosExigidos(renda: TipoRenda | null): number` (método, não mais getter), `telaAtual(renda)` sem `DOCUMENTOS_AUTONOMO`.

- [ ] **Step 1: Testes da entidade que falham** — em `Jornada.test.ts`:
  - `ateEmAnalise` passa a ser: `j.rendaInformada(TipoRenda.FORMAL); for (let i = 0; i < 2; i++) j.registrarDocumentoDeRenda(TipoRenda.FORMAL); j.enviarParaAnalise(TipoRenda.FORMAL)`.
  - Toda chamada `j.rendaInformada()` vira `j.rendaInformada(TipoRenda.FORMAL)`, e `registrarDocumentoDeRenda()` vira `registrarDocumentoDeRenda(TipoRenda.FORMAL)`, salvo onde o teste é do informal.
  - "manda para análise com os quatro documentos" → "com os dois contracheques"; "não conta mais que quatro" → `toBe(2)`; "pendente devolve uma vaga" → `toBe(1)`.
  - Substituir os testes de `DOCUMENTOS_AUTONOMO` ("faltando documento…", "informal abre a lista de extratos", "informal com documento pendente…") e o "com os quatro documentos enviados pelo caminho real" por:

```ts
describe('documentos da entrada pela renda (task 29, frente 2)', () => {
	it('o informal não tem documento: ao escolher a renda, a lista está completa e ele vai explorar', () => {
		const j = ateIdentidadeConfirmada()
		j.rendaInformada(TipoRenda.INFORMAL)
		expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
		expect(j.documentosExigidos(TipoRenda.INFORMAL)).toBe(0)
		expect(j.telaAtual(TipoRenda.INFORMAL)).toBe(TelaId.EXPLORAR)
	})

	it('o informal não manda documento de renda e segue para análise com 0', () => {
		const j = ateIdentidadeConfirmada()
		j.rendaInformada(TipoRenda.INFORMAL)
		j.enviarParaAnalise(TipoRenda.INFORMAL)
		expect(j.estado).toBe(EstadoJornada.EM_ANALISE)
	})

	it('o formal e as duas rendas completam com 2 contracheques', () => {
		for (const renda of [TipoRenda.FORMAL, TipoRenda.FORMAL_E_INFORMAL]) {
			const j = ateIdentidadeConfirmada()
			j.rendaInformada(renda)
			expect(j.estado).toBe(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
			expect(j.telaAtual(renda)).toBe(TelaId.DOCUMENTOS_CLT)
			j.registrarDocumentoDeRenda(renda)
			expect(j.telaAtual(renda)).toBe(TelaId.DOCUMENTOS_CLT)
			j.registrarDocumentoDeRenda(renda)
			expect(j.estado).toBe(EstadoJornada.DOCUMENTOS_PENDENTES)
			expect(j.telaAtual(renda)).toBe(TelaId.EXPLORAR)
		}
	})

	it('o reenvio depois de 2 não passa de 2', () => {
		const j = ateIdentidadeConfirmada()
		j.rendaInformada(TipoRenda.FORMAL)
		for (let i = 0; i < 3; i++) j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
		expect(j.documentosEnviados).toBe(2)
	})

	it('o formal com 1 não vai para análise', () => {
		const j = ateIdentidadeConfirmada()
		j.rendaInformada(TipoRenda.FORMAL)
		j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
		expect(() => j.enviarParaAnalise(TipoRenda.FORMAL)).toThrow(BaseError)
	})

	it('a renda trocada no Hub de informal para formal volta a pedir os 2 contracheques', () => {
		const j = ateIdentidadeConfirmada()
		j.rendaInformada(TipoRenda.INFORMAL)
		expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.DOCUMENTOS_CLT)
		j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
		j.registrarDocumentoDeRenda(TipoRenda.FORMAL)
		expect(j.telaAtual(TipoRenda.FORMAL)).toBe(TelaId.EXPLORAR)
	})

	it('restore recusa uma linha com mais de 2 documentos', () => {
		expect(() =>
			Jornada.restore({
				id: '9c2b8e41-77a3-4f6d-b0e5-1a2c3d4e5f60',
				clienteId: CLIENTE_ID,
				estado: EstadoJornada.DOCUMENTOS_PENDENTES,
				documentosEnviados: 3,
			}),
		).toThrow(BaseError)
	})
})
```

  Os testes de `restore` que usam `documentosEnviados: 4` como válido passam a usar 2.

- [ ] **Step 2:** `cd packages/api && bun test src/jornada/entities` → FAIL.

- [ ] **Step 3: Implementação da entidade** — em `Jornada.ts`:
  - Importar `documentosDeRendaNaEntrada, MAXIMO_DE_DOCUMENTOS_NA_ENTRADA` de `@documento/objects` e apagar `const DOCUMENTOS_EXIGIDOS = 4`.
  - `restore`: trocar `DOCUMENTOS_EXIGIDOS` por `MAXIMO_DE_DOCUMENTOS_NA_ENTRADA` (na conferência e na mensagem).
  - Apagar o getter `documentosExigidos` e pôr:

```ts
	/** Quantos documentos de renda a entrada pede para esta renda (task 29, frente 2): 2, ou 0 para o informal. */
	documentosExigidos(renda: TipoRenda | null): number {
		return documentosDeRendaNaEntrada(renda)
	}
```

  - `telaAtual`:

```ts
	telaAtual(renda: TipoRenda | null): TelaId {
		if (
			this.estadoAtual === EstadoJornada.DOCUMENTOS_PENDENTES &&
			this.enviados >= this.documentosExigidos(renda)
		) {
			return TelaId.EXPLORAR
		}
		return TELAS[this.estadoAtual]
	}
```

  (atualizar o comentário dela: "Com os documentos da renda enviados — 2 contracheques, ou nenhum para o informal —").
  - `rendaInformada`:

```ts
	/**
	 * Só o passo. A renda é do cliente (`Cliente.declararRenda`), gravada na mesma transação por quem chama (spec
	 * `2026-09-28-documentos-em-duas-levas-design.md`). A renda que não pede documento na entrada (o informal, task
	 * 29 frente 2) passa direto a `DOCUMENTOS_PENDENTES` com a lista completa: transição dupla, salva uma vez.
	 */
	rendaInformada(renda: TipoRenda): void {
		this.transicionar(EstadoJornada.TIPO_RENDA_ESCOLHIDO)
		if (this.documentosExigidos(renda) === 0) this.transicionar(EstadoJornada.DOCUMENTOS_PENDENTES)
	}
```

  - `registrarDocumentoDeRenda(renda: TipoRenda | null)`: `this.enviados = Math.min(this.enviados + 1, this.documentosExigidos(renda))`.
  - `enviarParaAnalise(renda: TipoRenda | null)`: `if (this.enviados < this.documentosExigidos(renda)) throw … 'DOCUMENTOS_INCOMPLETOS'`.
  - Em `TelaId.ts`, apagar `DOCUMENTOS_AUTONOMO`.

- [ ] **Step 4:** `bun test src/jornada/entities` → PASS. `bun x tsc --noEmit -p .` lista os chamadores quebrados: são os passos seguintes.

- [ ] **Step 5: Testes dos usecases que falham**
  - `EnviarDocumentoDoOnboarding.test.ts`: o `semear(renda)` chama `jornada.rendaInformada(renda)`. Trocar "o informal manda extrato" por:

```ts
	it('o informal não manda documento na entrada: TIPO_NAO_EXIGIDO, sem documento criado', async () => {
		await semear(TipoRenda.INFORMAL)
		const { error } = await tryCatchAsync(() => enviar())
		expect((error as BaseError).code).toBe('TIPO_NAO_EXIGIDO')
		expect(await documentosDoCliente()).toHaveLength(0)
	})
```

  (usar os helpers que o arquivo já tem para executar o envio e listar os documentos; se os nomes forem outros, os de lá). "aceita os quatro documentos" → "aceita os dois contracheques", com 2 envios.
  - `EnviarDocumentoDoOnboarding.integracao.test.ts`: "quatro contracheques" → dois, e o teste de confirmações concorrentes com 2 arquivos; `rendaInformada(TipoRenda.FORMAL)`.
  - `ConfirmarDocumentoDoOnboarding.test.ts`: a semeadura declara a renda FORMAL no cliente e chama `rendaInformada(TipoRenda.FORMAL)`; registrar o `ClienteRepository` no TestBed se o arquivo monta à mão. Novo teste:

```ts
	it('sem renda no cliente, a confirmação recusa com TIPO_RENDA_NAO_ESCOLHIDO', async () => {
		// documento ENVIANDO do onboarding de um cliente cuja renda foi apagada depois do envio
		…semear o documento como os outros testes do arquivo, com o cliente sem renda…
		const { error } = await tryCatchAsync(() => confirmar(documentoId))
		expect((error as BaseError).code).toBe('TIPO_RENDA_NAO_ESCOLHIDO')
	})
```

  - `ObterJornada.test.ts`: trocar "devolve a tela de extratos para informal…" por:

```ts
	it('o informal: documentosExigidos 0 e a tela de explorar, já ao escolher a renda', async () => {
		// cliente com renda INFORMAL, jornada até IDENTIDADE_CONFIRMADA, rendaInformada(TipoRenda.INFORMAL)
		…
		expect(out.documentosExigidos).toBe(0)
		expect(out.telaAtual).toBe(TelaId.EXPLORAR)
	})

	it('o formal: documentosExigidos 2', async () => {
		// cliente com renda FORMAL, rendaInformada(TipoRenda.FORMAL), um contracheque registrado
		…
		expect(out.documentosExigidos).toBe(2)
		expect(out.documentosEnviados).toBe(1)
		expect(out.telaAtual).toBe(TelaId.DOCUMENTOS_CLT)
	})
```

  e "com os quatro documentos enviados" passa a 2. Usar a montagem que o arquivo já usa (`cliente.declararRenda(RendaDeclarada.criar({ tipo }))`, `jornada…`).
  - `JornadaRepository.test.ts`: `rendaInformada(TipoRenda.FORMAL)`, `registrarDocumentoDeRenda(TipoRenda.FORMAL)`.
  - `TipoDocumento.test.ts`: apagar o teste do onboarding.

- [ ] **Step 6:** `bun test src/documento src/jornada` → FAIL nos usecases.

- [ ] **Step 7: Implementação dos usecases**
  - `EnviarDocumentoDoOnboarding.ts`: trocar `exigidosNoOnboarding(renda)[0]` por

```ts
			// a entrada pede só contracheques, e o informal nenhum (task 29, frente 2)
			if (jornada.documentosExigidos(renda) === 0)
				throw new BaseError<ApplicationErrors>('TIPO_NAO_EXIGIDO', { tipo: TipoDocumento.EXTRATO_BANCARIO })
			const tipo = TipoDocumento.CONTRACHEQUE
```

  (importar `TipoDocumento` como valor e `ApplicationErrors` de `@documento/errors`; tirar `exigidosNoOnboarding`).
  - `external.ts`: `TIPO_NAO_EXIGIDO: 409` no mapa do `POST /documentos/onboarding`.
  - `ConfirmarDocumentoDoOnboarding.ts`: injetar `ClienteRepository` (com o `biome-ignore`); dentro da transação, antes de `registrarDocumentoDeRenda`:

```ts
				const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo
				if (!renda) throw new BaseError<JornadaDomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
				jornada.registrarDocumentoDeRenda(renda)
```

  (`JornadaDomainErrors` = `DomainErrors` de `@jornada/errors`, como o `EnviarDocumentoDoOnboarding` já importa).
  - `ObterJornada.ts`: `documentosExigidos: jornada.documentosExigidos(renda)`.
  - `TipoDocumento.ts`: apagar `QUANTIDADE_NO_ONBOARDING` e `exigidosNoOnboarding` (e o import de `TipoRenda` se sobrar sem uso).
  - Comentários: `devolucoesEmAberto.ts` ("o onboarding pede dois contracheques do mesmo tipo — devolvido o primeiro, o outro o fecharia na hora"), e os dois testes que citam `QUANTIDADE_NO_ONBOARDING`.

- [ ] **Step 8:** `bun x tsc --noEmit -p .` limpo; `bun test` (inteiro, de `packages/api`) → 0 fail.
- [ ] **Step 9: Prova do vermelho** — em `Exigencias.ts`, a quantidade do contracheque de 2 para 4; `bun test src/jornada/entities` falha em "o formal e as duas rendas completam com 2 contracheques"; desfazer.
- [ ] **Step 10:** `bun x biome format --write` nos arquivos tocados; commit `feat: ask two payslips at the app entry and nothing for informal income`.

---

### Task 3: documentação

**Files:**
- Modify: `docs/superpowers/specs/2026-10-16-task-29-documentos-da-entrada-design.md` (o erro é `TIPO_NAO_EXIGIDO`, que já existe; a confirmação sem renda recusa com `TIPO_RENDA_NAO_ESCOLHIDO`)
- Modify: `docs/BACKLOG.md` (linha da 29: frente 2 entregue, PR a abrir) e `docs/estado-do-projeto.md` (o onboarding do app segue a régua das levas)

- [ ] **Step 1:** editar os três arquivos.
- [ ] **Step 2:** commit `docs: record task 29 front 2`.
