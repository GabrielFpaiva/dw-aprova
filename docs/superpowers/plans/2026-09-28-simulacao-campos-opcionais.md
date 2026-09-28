# Simulação: campos do PDF opcionais e sem proponentes — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a C04 salva a simulação só com o PDF e os sete valores de base; os oito campos do PDF e as sete perguntas ficam opcionais, e os proponentes somem do sistema.

**Architecture:** a regra mora em `Simulacao.criar` (API, módulo `financiamento`); o banco perde a tabela `simulacao_proponente` e a regra "as sete perguntas juntas"; o formulário da C04 (`lib/hub/simulacao.ts`) só espelha a regra para dar o erro no campo antes de chamar a API.

**Tech Stack:** Bun, Hono, Drizzle + Postgres (5437 local), Zod, Next 16, bun:test.

**Spec:** `docs/superpowers/specs/2026-09-28-simulacao-campos-opcionais-design.md`

## Global Constraints

- Obrigatórios, e só eles: o PDF (`pdf`) e `valorUnidade`, `rendaConsiderada`, `entrada`, `subsidio`, `valorFinanciado`, `prazoMeses`, `parcelaEstimada`.
- Opcionais novos: `valorAvaliacao`, `cotaMaximaPct`, `comprometimentoRendaPct`, `sistemaAmortizacao`, `jurosNominais`, `jurosEfetivos`, `itemProduto`, `dataSimulacao`, e cada uma das sete perguntas.
- O que vier preenchido é validado como hoje: dinheiro com até duas casas, percentual até 100, prazo de 1 a 420, texto de 1 a 120 aparado.
- Proponentes saem de tudo, inclusive a tabela e os dados dela.
- Testes da API sempre de dentro de `packages/api` (`bun test`), nunca da raiz: o `.env` da raiz aponta para o banco remoto.
- `biome check --write` só nos caminhos que você mexeu (a armadilha do `useImportType`, no `CLAUDE.md`).
- Commits em inglês, sem `Co-Authored-By` e sem nenhuma atribuição ao Claude; o último commit de cada push com autor e committer `Gabriel Fernandes Paiva <gabrielpurse006@gmail.com>`.
- Antes de abrir a PR, rodar o skill `revisar-pr` sobre o diff contra a `main` (regra do `CLAUDE.md`).

## Review Focus

1. **Simulação antiga (antes do PDF) lida de novo:** as sete perguntas nulas no banco têm de voltar como sete "sem resposta", não como erro nem como `perguntas: null` — teste na Task 2 (repositório) e na Task 1 (`restore`).
2. **Pergunta respondida pela metade no banco** (algumas nulas, outras não): depois da migration isso é válido e tem de gravar e voltar igual — teste na Task 2 (constraints).
3. **Opcional com valor ruim** (`cotaMaximaPct: '101'`, `dataSimulacao: '2026-02-31'`) continua recusado com `SIMULACAO_INVALIDA` e o `campo` — teste na Task 1.
4. **O leitor do PDF não acha proponentes e não reclama deles:** `naoEncontrados` não pode trazer `'proponentes'`, senão a C04 mostra "Complete: Proponentes" — teste na Task 3.
5. **Formulário com os oito campos vazios e sem perguntas** tem de gerar corpo com `null` neles (não `''`), senão a entidade recusa texto vazio — teste na Task 4.

## Arquivos

| Arquivo | O que muda |
|---|---|
| `packages/api/src/financiamento/entities/Simulacao.ts` | `criar` só exige PDF; perguntas por pergunta; sem proponentes |
| `packages/api/src/financiamento/entities/Financiamento.test.ts` | testes da entidade |
| `packages/api/tests/support/financiamento.ts` | fixture `valores` sem proponentes |
| `packages/api/src/shared/db/drizzle/schema/financiamento.ts` | sem `simulacaoProponente`, sem `simulacao_perguntas_check` |
| `packages/api/src/shared/db/drizzle/migrations/0043_*.sql` (+ meta) | gerada pelo drizzle-kit |
| `packages/api/src/financiamento/repositories/DrizzleSimulacaoRepository.ts` | grava e lê sem proponentes; perguntas sempre objeto |
| `packages/api/src/financiamento/repositories/Repositories.test.ts` | ida e volta |
| `packages/api/src/shared/db/drizzle/schema/financiamento.constraints.test.ts` | perguntas parciais gravam; três tabelas com RLS |
| `packages/api/src/financiamento/usecases/schemas.ts` | entrada e saída nulas nos oito campos e nas perguntas; sem proponentes |
| `packages/api/src/financiamento/handlers/Financiamento.http.test.ts` | caso do erro de proponente sai |
| `packages/api/src/financiamento/objects/leitor/lerItens.ts`, `LeitorDeSimulacaoCaixa.ts`, `lerItens.test.ts` | leitor sem proponentes; `TOTAL_DE_CAMPOS` sem o `+ 1` |
| `packages/api/tests/support/pdfDaSimulacao.ts`, `packages/api/scripts/seed-demo-correspondente.ts` | sem proponentes |
| `packages/site/lib/hub/simulacao.ts` + `simulacao.test.ts` | oito campos `obrigatorio: false`; perguntas sem erro; sem proponentes |
| `packages/site/components/hub/correspondente/CadastrarSimulacao.tsx`, `conectadas/CadastrarSimulacaoConectada.tsx`, `CadastrarSimulacao.stories.tsx` | some o painel "Proponentes" |

---

### Task 1: a entidade `Simulacao`

**Files:**
- Modify: `packages/api/src/financiamento/entities/Simulacao.ts`
- Modify: `packages/api/src/financiamento/entities/Financiamento.test.ts` (describe `Simulacao · os campos do PDF da Caixa`)
- Modify: `packages/api/tests/support/financiamento.ts` (fixture `valores`)

**Interfaces:**
- Produces:
  - `PerguntasDaSimulacao` = `{ [p in PERGUNTAS[number]]: boolean | null }`
  - `ValoresSimulacao`: os oito opcionais passam a `string | null` (`dataSimulacao: string | null`); `perguntas: PerguntasDaSimulacao`; sem `proponentes`.
  - `SimulacaoProps`: sem `proponentes`; `perguntas: PerguntasDaSimulacao` (nunca `null`).
  - `Simulacao.SEM_PERGUNTAS: PerguntasDaSimulacao` — as sete `null`.
  - `Simulacao.SEM_CAMPOS_DO_PDF` sem `proponentes`, com `perguntas: Simulacao.SEM_PERGUNTAS`.
  - `ProponenteDaSimulacao` deixa de existir.

- [ ] **Step 1: fixture sem proponentes.** Em `tests/support/financiamento.ts`, apague a chave `proponentes` de `valores` (as linhas `proponentes: [ … ],`).

- [ ] **Step 2: escrever os testes que falham.** No describe `Simulacao · os campos do PDF da Caixa` de `Financiamento.test.ts`:
  - no primeiro `it`, troque o nome para `'guarda tudo o que o correspondente conferiu, com perguntas e o PDF'` e apague `expect(p.proponentes).toHaveLength(2)`;
  - na tabela do `recusa ${campo}`, apague as três linhas com `null` (`['valorAvaliacao', null]`, `['sistemaAmortizacao', null]`, `['dataSimulacao', null]`);
  - apague os `it` `'recusa pergunta sem resposta'`, `'recusa simulação sem proponente'`, o `for` de `recusa proponente com …` e `'não põe nascimento nem renda do proponente no erro'`;
  - no `it` `'opcionais podem vir nulos; …'`, apague a linha `proponentes: [...]` do `nova({...})` e o `expect(p.proponentes)…`;
  - no `it` `'restaura a simulação antiga, …'`, troque as duas últimas linhas por `expect(antiga.toProps().perguntas).toEqual(Simulacao.SEM_PERGUNTAS)`;
  - acrescente, antes do `it` do PDF de outro processo:

```ts
	/** Spec 2026-09-28-simulacao-campos-opcionais: só o PDF e os sete valores de base são exigidos. */
	it('salva só com o PDF e os valores de base: os oito campos do PDF e as perguntas vêm vazios', () => {
		const p = nova({
			valorAvaliacao: null,
			cotaMaximaPct: null,
			comprometimentoRendaPct: null,
			sistemaAmortizacao: null,
			jurosNominais: null,
			jurosEfetivos: null,
			itemProduto: null,
			dataSimulacao: null,
			perguntas: Simulacao.SEM_PERGUNTAS,
		}).toProps()
		expect(p.valorAvaliacao).toBeNull()
		expect(p.dataSimulacao).toBeNull()
		expect(p.perguntas).toEqual(Simulacao.SEM_PERGUNTAS)
	})

	it('cada pergunta é opcional sozinha', () => {
		const p = nova({ perguntas: { ...Simulacao.SEM_PERGUNTAS, servidorPublico: false } }).toProps()
		expect(p.perguntas.servidorPublico).toBe(false)
		expect(p.perguntas.fgtsTresAnos).toBeNull()
	})

	it('pergunta com algo que não é sim, não ou vazio é recusada', () =>
		expect(campoDoErro({ perguntas: { ...valores.perguntas, servidorPublico: 'talvez' } })).toEqual({
			code: 'SIMULACAO_INVALIDA',
			campo: 'perguntas.servidorPublico',
		}))

	for (const campo of ['valorUnidade', 'valorFinanciado', 'parcelaEstimada', 'prazoMeses'] as const)
		it(`valor de base continua obrigatório: sem ${campo}, recusa`, () =>
			expect(campoDoErro({ [campo]: null })).toEqual({ code: 'SIMULACAO_INVALIDA', campo }))
```

- [ ] **Step 3: rodar e ver falhar.**
  Run: `cd packages/api && bun test src/financiamento/entities/Financiamento.test.ts`
  Expected: FAIL — `Simulacao.SEM_PERGUNTAS` é `undefined` e `criar` recusa `valorAvaliacao` nulo.

- [ ] **Step 4: implementar em `Simulacao.ts`.**
  - `PerguntasDaSimulacao`: cada campo `boolean | null`.
  - Apague `ProponenteDaSimulacao`, `proponentes` de `ValoresSimulacao` e de `SimulacaoProps`, e a função `proponentes(…)`.
  - Em `ValoresSimulacao`, os oito opcionais passam a `string | null`; `perguntas: PerguntasDaSimulacao`.
  - Em `SimulacaoProps`, `perguntas: PerguntasDaSimulacao`.
  - Apague a constante `OBRIGATORIOS_NOVOS`.
  - Troque `perguntas(…)` por:

```ts
function perguntas(valor: PerguntasDaSimulacao | null | undefined): PerguntasDaSimulacao {
	return Object.fromEntries(
		PERGUNTAS.map(p => {
			const resposta = valor?.[p] ?? null
			if (resposta !== null && typeof resposta !== 'boolean') invalida(`perguntas.${p}`)
			return [p, resposta]
		}),
	) as unknown as PerguntasDaSimulacao
}
```

  - Na classe, acima de `SEM_CAMPOS_DO_PDF`:

```ts
	/** As sete perguntas sem resposta: a simulação antiga e a que ninguém respondeu. */
	static readonly SEM_PERGUNTAS: PerguntasDaSimulacao = Object.fromEntries(
		PERGUNTAS.map(p => [p, null]),
	) as unknown as PerguntasDaSimulacao
```

  - Em `SEM_CAMPOS_DO_PDF`, apague `proponentes: []` e troque `perguntas: null` por `perguntas: Simulacao.SEM_PERGUNTAS`.
  - `criar` fica:

```ts
	/**
	 * Uma simulação nova. Exigidos só o PDF e os sete valores de base (spec
	 * 2026-09-28-simulacao-campos-opcionais); os campos do PDF e as perguntas podem vir vazios, e o que
	 * vier é validado pelo `restore`. O `pdf` é do processo — **o cliente vem do processo, nunca do PDF**.
	 */
	static criar(
		v: ValoresSimulacao & { processoId: string; registradaPor: string; pdf: PdfDaSimulacao },
	): Simulacao {
		return Simulacao.restore({
			...v,
			id: new Id().value,
			registradaEm: new Date(),
			perguntas: v.perguntas,
			// Obrigatório: toda simulação tem o arquivo original da Caixa (spec, "Em aberto" 1, opção a).
			pdf: pdf(v.pdf, v.processoId),
		})
	}
```

  - Em `restore`, apague `c.proponentes = proponentes(props.proponentes)` e troque a linha das perguntas por `c.perguntas = perguntas(props.perguntas)`.
  - Atualize o comentário de `SimulacaoProps` ("A obrigatoriedade é de `criar`…") para dizer que só o PDF é exigido a mais que o banco.

  Os sete valores de base continuam recusando `null` porque `restore` os valida sempre (`dinheiro(...)` e o teste de `prazoMeses`).

- [ ] **Step 5: rodar e ver passar.**
  Run: `cd packages/api && bun test src/financiamento/entities/Financiamento.test.ts`
  Expected: PASS. (O `tsc` da API só fecha no fim da Task 3.)

- [ ] **Step 6: commit.**

```bash
git add packages/api/src/financiamento/entities packages/api/tests/support/financiamento.ts
git commit -m "feat(financiamento): only the PDF and base values are required; no proponents"
```

---

### Task 2: banco e repositório

**Files:**
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.ts`
- Create: `packages/api/src/shared/db/drizzle/migrations/0043_simulacao_sem_proponentes.sql` e o snapshot/journal (gerados)
- Modify: `packages/api/src/financiamento/repositories/DrizzleSimulacaoRepository.ts`
- Modify: `packages/api/src/financiamento/repositories/Repositories.test.ts`
- Modify: `packages/api/src/shared/db/drizzle/schema/financiamento.constraints.test.ts`

**Interfaces:**
- Consumes: `SimulacaoProps` sem `proponentes`, `perguntas: PerguntasDaSimulacao`, `Simulacao.SEM_PERGUNTAS` (Task 1).
- Produces: `paraLinha(s)` inalterado na assinatura; `simulacaoProponente` deixa de ser exportado do schema.

- [ ] **Step 1: testes que falham.**
  - Em `financiamento.constraints.test.ts`: tire `simulacaoProponente` do import; apague a linha `['servidorPublico', null, 'simulacao_perguntas_check'],`; apague o `it('proponente: …')`; no `it('as quatro tabelas têm RLS')`, troque o nome para `'as três tabelas têm RLS'`, tire `,'simulacao_proponente'` da lista e espere `toHaveLength(3)`; acrescente:

```ts
		it('perguntas respondidas pela metade gravam (cada uma é opcional)', async () => {
			await db.insert(simulacao).values({ ...paraLinha(nova()), servidorPublico: null, loteAlienado: null })
		})
		it('a tabela de proponentes não existe mais', async () => {
			const r = await db.execute(sql`select to_regclass('simulacao_proponente') as t`)
			expect(r.rows[0]?.t).toBeNull()
		})
```

  - Em `Repositories.test.ts`, no `it('a simulação volta inteira: …')`: nome `'a simulação volta inteira: perguntas e o PDF'`, apague o `expect(... proponentes.map ...)`; acrescente depois dele:

```ts
		it('perguntas parciais voltam iguais, e a antiga volta com as sete sem resposta', async () => {
			const parcial = Simulacao.criar({
				...valores,
				perguntas: { ...Simulacao.SEM_PERGUNTAS, servidorPublico: true },
				processoId: p.id.value,
				registradaPor: correspondente.usuario.id,
				pdf: pdfDoProcesso(p.id.value),
			})
			await ss.anexar(parcial)
			expect((await ss.findById(parcial.id.value))?.toProps().perguntas).toEqual({
				...Simulacao.SEM_PERGUNTAS,
				servidorPublico: true,
			})
		})
```

  (O `it('a antiga, sem nada do PDF, volta com os campos novos nulos')` já existente cobre a antiga: se ele conferir `perguntas` como `null`, troque por `Simulacao.SEM_PERGUNTAS`.)

- [ ] **Step 2: schema.** Em `schema/financiamento.ts`: apague o bloco `simulacaoProponente` inteiro (comentário + `pgTable`) e o `check('simulacao_perguntas_check', …)` com o comentário dele. Se `primaryKey` ou `PERGUNTAS_DA_SIMULACAO` ficarem sem uso, tire (o `PERGUNTAS_DA_SIMULACAO` do schema só servia ao check). Procure outros imports de `simulacaoProponente`: `git grep -n simulacaoProponente packages/api` — só o repositório e o teste, tratados aqui.

- [ ] **Step 3: gerar a migration.**
  Run: `cd packages/api && bun x drizzle-kit generate --config=drizzle.config.ts --name simulacao_sem_proponentes`
  Expected: cria `0043_simulacao_sem_proponentes.sql` com `DROP TABLE "simulacao_proponente" CASCADE;` e `ALTER TABLE "simulacao" DROP CONSTRAINT "simulacao_perguntas_check";`. Abra o arquivo e ponha no topo o comentário:

```sql
-- Spec 2026-09-28-simulacao-campos-opcionais: os proponentes saem do Hub, com os dados, e cada uma
-- das sete perguntas vira opcional sozinha.
```

  Se o drizzle-kit gerar qualquer outra coisa, pare: o schema tem diferença que não é desta task.

- [ ] **Step 4: aplicar no banco local.**
  Run: `cd packages/api && DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres' bun x drizzle-kit migrate --config=drizzle.config.ts`
  O Postgres da 5437 é um só para todos os worktrees: depois disto, branch que ainda grava proponente falha nos testes locais. É esperado; quem estiver nela precisa desta branch mesclada.

- [ ] **Step 5: repositório.** Em `DrizzleSimulacaoRepository.ts`:
  - import só `simulacao as tabela` do schema; tire `asc` e `inArray` se sobrarem sem uso;
  - `paraLinha`: `const { perguntas, pdf, ...resto } = s.toProps()` e as sete colunas como `perguntas.fgtsTresAnos` (sem `?.` nem `?? null`, o objeto sempre existe);
  - `daLinha(l: Linha)`: sem o segundo parâmetro, e

```ts
	const perguntas: PerguntasDaSimulacao = {
		fgtsTresAnos,
		subsidioAnterior,
		relacionamentoCaixa,
		servidorPublico,
		creditoSalarioOuPrevidencia,
		maisDeUmComprador,
		loteAlienado,
	}
```

  e `Simulacao.restore({ ...resto, perguntas, pdf: … })`;
  - `anexar`: só `await (tx ?? db).insert(tabela).values(paraLinha(s))` dentro do `try`, sem a transação própria (virou um insert só);
  - `ler`: devolve `linhas.map(daLinha)` sem a segunda consulta.

- [ ] **Step 6: rodar.**
  Run: `cd packages/api && bun test src/financiamento/repositories src/shared/db/drizzle/schema/financiamento.constraints.test.ts`
  Expected: PASS.

- [ ] **Step 7: commit.**

```bash
git add packages/api/src/shared/db/drizzle packages/api/src/financiamento/repositories
git commit -m "feat(financiamento): drop simulacao_proponente and the all-or-none questions check"
```

---

### Task 3: entrada, saída e o leitor do PDF

**Files:**
- Modify: `packages/api/src/financiamento/usecases/schemas.ts`
- Modify: `packages/api/src/financiamento/handlers/Financiamento.http.test.ts`
- Modify: `packages/api/src/financiamento/objects/leitor/lerItens.ts`, `LeitorDeSimulacaoCaixa.ts`, `lerItens.test.ts`
- Modify: `packages/api/tests/support/pdfDaSimulacao.ts`, `packages/api/scripts/seed-demo-correspondente.ts`

**Interfaces:**
- Consumes: `ValoresSimulacao` e `PerguntasDaSimulacao` da Task 1.
- Produces: `ValoresInput` com os oito opcionais `.nullable()`, perguntas `z.boolean().nullable()`, sem `proponentes`; `TOTAL_DE_CAMPOS = CAMPOS.length + PERGUNTAS.length`.

- [ ] **Step 1: testes que falham.**
  - `lerItens.test.ts`: apague o `it('participação do proponente vem com ponto')`; acrescente:

```ts
	it('não procura proponentes: nem nos campos, nem no que faltou', () => {
		const { campos, naoEncontrados } = lerItens(pagina({ str: 'Prazo:', x: 40, y: 700, largura: 30 }))
		expect('proponentes' in campos).toBe(false)
		expect(naoEncontrados).not.toContain('proponentes')
	})
```

  Se houver teste que confira `TOTAL_DE_CAMPOS` ou a lista inteira de `naoEncontrados`, tire `'proponentes'` dela.
  - `Financiamento.http.test.ts`: o caso das linhas ~105–114 manda `proponentes` com renda negativa e espera `campo: 'proponentes.0.renda'`. Troque por um valor opcional inválido, que continua recusado:

```ts
			cotaMaximaPct: '101',
```

  (no lugar da linha `proponentes: [...]`) e espere `body: { error: 'SIMULACAO_INVALIDA', campo: 'cotaMaximaPct' }`.

- [ ] **Step 2: rodar e ver falhar.**
  Run: `cd packages/api && bun test src/financiamento/objects/leitor src/financiamento/handlers`
  Expected: FAIL — `naoEncontrados` contém `'proponentes'`.

- [ ] **Step 3: implementar.**
  - `schemas.ts`: em `ValoresInput`, os oito (`valorAvaliacao`, `cotaMaximaPct`, `comprometimentoRendaPct`, `sistemaAmortizacao`, `jurosNominais`, `jurosEfetivos`, `itemProduto`, `dataSimulacao`) passam a `opcional(z.string())`; apague `proponentes`; `perguntas` vira `z.object({ fgtsTresAnos: z.boolean().nullable(), … })` nas sete. Em `SimulacaoOutput`, apague as oito linhas `.nullable()` repetidas (já vêm de `ValoresInput`) e a de `perguntas`. Atualize o comentário do `SimulacaoOutput` (a antiga tem as perguntas sem resposta, não "`proponentes` vazio e `perguntas` nulo").
  - `lerItens.ts`: apague `proponentesDe`, as três linhas que a chamam em `lerItens`, `'proponentes' |` do tipo `Escalar`, e o `+ 1` de `TOTAL_DE_CAMPOS` (e do comentário). Revise os comentários do topo do arquivo que citam a tabela de proponentes.
  - `LeitorDeSimulacaoCaixa.ts`: no comentário de `naoEncontrados`, troque `'proponentes'` por `'jurosNominais'`; o aviso "O PDF não identifica o cliente" fica, sem a menção a "nascimento e renda dos proponentes" como algo que a leitura devolve.
  - `tests/support/pdfDaSimulacao.ts`: tire `proponentes` do objeto de valores esperados (linha ~126). A tabela de proponentes desenhada no PDF de teste (linhas ~187–195) pode ficar: um PDF real a tem, e o leitor tem de ignorá-la.
  - `scripts/seed-demo-correspondente.ts`: apague a linha `proponentes: [...]` (~546).

- [ ] **Step 4: rodar a API inteira e o `tsc`.**
  Run: `cd packages/api && bun x tsc --noEmit && bun test`
  Expected: `tsc` limpo; todos passam. Se algum teste ainda falhar por proponente, `git grep -n -i proponente packages/api/src packages/api/tests` deve voltar só comentários que citam o PDF da Caixa.

- [ ] **Step 5: commit.**

```bash
git add packages/api
git commit -m "feat(financiamento): C04 input and the PDF reader without proponents; PDF fields nullable"
```

---

### Task 4: o formulário da C04 (`lib/hub/simulacao.ts`)

**Files:**
- Modify: `packages/site/lib/hub/simulacao.ts`
- Modify: `packages/site/lib/hub/simulacao.test.ts`

**Interfaces:**
- Produces: `FormularioDaSimulacao` = `Record<CampoDaSimulacao, string> & { perguntas: Record<PerguntaDaSimulacao, boolean | null> }` (sem `proponentes`); `ProponenteDoFormulario` deixa de existir; `corpoDoFormulario(f, pdf)` com a mesma assinatura.

- [ ] **Step 1: testes que falham.** Em `simulacao.test.ts`:
  - tire `proponentes` do objeto de leitura (linha ~42) e do objeto da linha ~105;
  - no `it('escreve os valores como a pessoa lê, …')`, apague o `expect(formulario.proponentes)…`;
  - troque o `it('pergunta sem resposta, proponente pela metade e nenhum proponente')` por:

```ts
	it('pergunta sem resposta vai como null, sem erro', () => {
		const { formulario: f } = formularioDaLeitura(leitura)
		const r = corpoDoFormulario({ ...f, perguntas: { ...f.perguntas, servidorPublico: null } }, 'k')
		expect('corpo' in r && (r.corpo.perguntas as Record<string, unknown>).servidorPublico).toBeNull()
	})

	it('os oito campos do PDF vazios vão como null; sem valor de base, não salva', () => {
		const { formulario: f } = formularioDaLeitura(leitura)
		const oito = [
			'valorAvaliacao',
			'cotaMaximaPct',
			'comprometimentoRendaPct',
			'sistemaAmortizacao',
			'jurosNominais',
			'jurosEfetivos',
			'itemProduto',
			'dataSimulacao',
		] as const
		const vazios = { ...f, ...Object.fromEntries(oito.map(c => [c, ''])) }
		const r = corpoDoFormulario(vazios, 'k')
		expect('corpo' in r).toBe(true)
		if ('corpo' in r) for (const c of oito) expect(r.corpo[c]).toBeNull()

		const semBase = corpoDoFormulario({ ...f, valorFinanciado: '' }, 'k')
		expect('erros' in semBase && semBase.erros).toEqual({ valorFinanciado: 'Preencha este campo.' })
	})
```

  - no `it('SIMULACAO_INVALIDA com o campo vira erro nele')`, troque `'proponentes.1.renda'` por `'cotaMaximaPct'` nos dois lugares;
  - no `it('diz o rótulo da tela, não a chave da API')`, apague a linha de `rotuloDoCampo('proponentes')`;
  - se o `it('o formulário vazio não passa')` conferir a lista de erros, ela passa a ter só os sete valores de base.

- [ ] **Step 2: rodar e ver falhar.**
  Run: `cd packages/site && bun test lib/hub/simulacao.test.ts`
  Expected: FAIL — pergunta nula ainda vira erro e `valorAvaliacao` vazio ainda é "Preencha este campo."

- [ ] **Step 3: implementar em `simulacao.ts`.**
  - Em `CAMPOS_DA_SIMULACAO`, `obrigatorio: false` nos oito: `valorAvaliacao`, `cotaMaximaPct`, `comprometimentoRendaPct`, `sistemaAmortizacao`, `jurosNominais`, `jurosEfetivos`, `itemProduto`, `dataSimulacao`.
  - Apague `ProponenteDoFormulario`, `proponentes` de `FormularioDaSimulacao`, de `CamposLidos` e de `formularioVazio`, o bloco `if (campos.proponentes?.length)` de `formularioDaLeitura`, e o bloco de proponentes de `corpoDoFormulario` (do `if (f.proponentes.length === 0)` até o `})` do `map`).
  - Em `corpoDoFormulario`, as perguntas ficam: `corpo.perguntas = Object.fromEntries(PERGUNTAS_DA_SIMULACAO.map(({ pergunta }) => [pergunta, f.perguntas[pergunta]]))`.
  - Em `rotuloDoCampo`, apague a linha de `'proponentes'`. No comentário de `corpoDoFormulario`, troque o exemplo `'proponentes.1.renda'` por `'cotaMaximaPct'`.

- [ ] **Step 4: rodar.**
  Run: `cd packages/site && bun test lib/hub/simulacao.test.ts`
  Expected: PASS. (O `tsc` do site fecha na Task 5.)

- [ ] **Step 5: commit.**

```bash
git add packages/site/lib/hub/simulacao.ts packages/site/lib/hub/simulacao.test.ts
git commit -m "feat(site): C04 form requires only the PDF and base values; no proponents"
```

---

### Task 5: a tela C04

**Files:**
- Modify: `packages/site/components/hub/correspondente/CadastrarSimulacao.tsx`
- Modify: `packages/site/components/hub/correspondente/conectadas/CadastrarSimulacaoConectada.tsx`
- Modify: `packages/site/components/hub/correspondente/CadastrarSimulacao.stories.tsx`

**Interfaces:**
- Consumes: `FormularioDaSimulacao` sem `proponentes` (Task 4).
- Produces: `CadastrarSimulacaoProps` sem `aoMudarProponente`, `aoAdicionarProponente`, `aoRemoverProponente`.

- [ ] **Step 1: componente.** Em `CadastrarSimulacao.tsx`: apague o `<Painel titulo="Proponentes" …>…</Painel>` inteiro de `Dados`; apague as três props de proponente da interface e `ProponenteDoFormulario` do import; tire os ícones que sobrarem sem uso (`Plus`, `Trash2` e os que o `tsc`/biome apontarem). O select de cada pergunta já tem a opção vazia ("Escolha"), que é o "sem resposta": não muda.

- [ ] **Step 2: conectada.** Em `CadastrarSimulacaoConectada.tsx`, apague as props `aoMudarProponente`, `aoAdicionarProponente` e `aoRemoverProponente` passadas ao componente.

- [ ] **Step 3: stories.** Em `CadastrarSimulacao.stories.tsx`, apague `proponentes` da leitura de exemplo (linha ~38) e tire "proponentes" do comentário (linha ~65).

- [ ] **Step 4: verificar.**
  Run: `cd packages/site && bun x tsc --noEmit && bun test lib` e, da raiz, `bun x biome check --diagnostic-level=error packages/site packages/api/src`
  Expected: `tsc` limpo, testes passam, lint sem erro. `git grep -n -i proponente packages/site` só pode voltar texto de pergunta do PDF ("proponente ou o imóvel").

- [ ] **Step 5: régua de fidelidade.** A C04 tem nó no pen, e o painel "Proponentes" sai da tela. Rodar `bun fidelity --group correspondente`: a story da C04 vai divergir no lugar do painel. O pen tem de perder o painel também — isso é com o Gabriel (Pen aberto no `dw-hub.pen`, salvar à mão). Registrar na PR se ficou pendente.

- [ ] **Step 6: commit.**

```bash
git add packages/site/components/hub/correspondente
git commit -m "feat(site): C04 without the proponents panel"
```

---

## Depois das tasks

- `/revisar-pr` sobre o diff contra a `main`; corrigir o que proceder em `fix: address the review of #N`.
- PR com a descrição dizendo: a migration `0043` vai à mão no banco de produção pelo pooler (o script de `aplicar-0040-0042.ts` é o modelo), e **apaga os proponentes já gravados**.
- Sem atribuição ao Claude na PR; o último commit do push com autor e committer Gabriel.
