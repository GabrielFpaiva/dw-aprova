# Hub sem admin · fase 1C Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o cadastro manual de cliente (A14) passa a responder o CPF repetido com o alcance de quem cadastra. Se o CPF é da carteira dele, o 409 traz o id do cliente e a tela o abre. Se é de outro corretor, o 409 diz só que o CPF já está cadastrado, sem id, sem nome, sem de quem é.

**Architecture:**
- A decisão fica dentro de `CadastrarCliente`, com as duas funções que já dizem o alcance por carteira: `escopoDe` e `alcanca`, de `cliente/objects`.
- O CPF repetido vira dois códigos:
  - `CLIENTE_JA_CADASTRADO`, no alcance, com `clienteId`;
  - `CLIENTE_FORA_DA_CARTEIRA`, fora dele, sem nada.
- Para o id chegar ao corpo do 409, o `BaseError` ganha um terceiro campo, `publicDetails`, que `toHttpResponse` junta ao `{ error }` só quando a rota mapeia o código. O `details` de hoje continua interno.
- Nenhuma rota nova: o corretor já chama `POST /clientes`, e as leituras `/hub/admin/clientes/...` continuam só do admin.
- No site, `ErroDaApi` passa a carregar o que veio além do código. `NovoClienteConectada` para de procurar o cliente pelo CPF e usa o id do 409.

**Tech Stack:** Bun, Hono, tsyringe-neo, zod 4, Postgres (schema próprio no Railway via `.env.test.local`), Next 16 no site. Sem migration.

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md`. As partes que valem aqui:
- Decisão 1 (o corretor faz o que o admin fazia, restrito à própria carteira).
- "Adotadas por padrão" → Dono: "O Dono não cadastra cliente. A14 é do corretor, e o cliente nasce na carteira de quem cadastrou."
- "Adotadas por padrão" → Consulta de crédito (o cadastro com consulta, do #65).
- Telas → Corretor, o item da A14 e do estado A14.1 ("CPF já cadastrado").
- Fases → 1, lista 1A–1E ("**1C** A14 com o 409 com alcance").
- Testes → "A14: CPF da própria carteira devolve o id; CPF de outro corretor não devolve dado nenhum."

**Base de código:** `origin/integracao/2026-09-24` (`ba14262`, com a 1A dentro, PR #68, e a consulta de crédito, #65). Todos os nomes deste plano foram conferidos nessa base. A 1B e a 1D não mexem em `cliente/`, `shared/types/BaseError.ts`, `shared/utils/HttpError.ts` nem na A14 do site. A tela A14 com consentimento do Gabriel (`2674e75`) está no histórico da base, mas foi desfeita por `e4dbf98` ("revert: take the A14 consent screen out of the spec PR"). O `NovoClienteConectada` da base é o anterior a ela, sem `consentimento` e sem `CampoDeConfirmacao`.

## Global Constraints

- Domínio em português, infraestrutura em inglês. Texto ao usuário em português. Por isso o campo novo do `BaseError` se chama `publicDetails` (fundação técnica) e o do site, `detalhes` (cliente HTTP do Hub, já em português).
- Teste antes da implementação em entidade, usecase e função pura do site.
- Todo import de token de DI leva, na linha de cima, `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. Sem ele, o `biome check --write` troca o import por `import type` e a injeção quebra em runtime com `TypeInfo not known for "Object"`. Esta fase não cria import de token novo; os de `CadastrarCliente.ts` já têm o comentário e **não podem perdê-lo**.
- Rode `biome check --write` **só nos arquivos que a task tocou** (ver CLAUDE.md: num caminho amplo ele reescreve `documento/usecases/ListarParaRevisao.ts` e quebra a injeção). Depois de cada `--write`, rode `git diff | grep "^+import type {"` e confira que nenhum token de DI apareceu.
- **Sem migration.** Se algum dia uma fase seguinte precisar, é só por `drizzle-kit generate`, e o número que um plano citar é ilustrativo: o drizzle-kit dá o próximo livre.
- Nenhum teste usa `.rejects`/`.resolves` (há um teste-guarda, `tests/sem-expect-assincrono.test.ts`). Em arquivo novo, o erro esperado sai de `erroDe()` de `@test/support/erro`. `CadastrarCliente.test.ts` já usa `tryCatchAsync`, e segue com ele, como a 1B fez nos arquivos dela.
- Os testes da API rodam de dentro de `packages/api`, pela bateria: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtro...> --sem-esperar`. Nunca `bun test` puro na API, nunca `bun run test` na raiz (o `.env` da raiz aponta para o banco remoto). `--sem-esperar` faz a bateria sair em vez de esperar a trava global, se outra worktree estiver rodando. Nesse caso, espere a vez dada pela orquestradora e rode de novo.
- Os testes do site são funções puras, sem banco: rodam de dentro de `packages/site` com `bun test <arquivo>` (o CI roda `bun test app lib` ali).
- Commits em inglês, conventional, **sem** `Co-Authored-By`. Commite ao fim de cada task, como o passo manda.

## Decisões deste plano (revisar antes de executar)

1. **O id vai no corpo do próprio 409, e não numa leitura separada.**
   - A spec diz "a resposta do 409 passa a dizer se o CPF é da carteira de quem cadastra: se for, traz o id".
   - Hoje o corpo de erro é só `{ error: código }` (`shared/utils/HttpError.ts`), e o `details` do `BaseError` nunca sai: ele leva contexto interno (`{ papel, usecase }` no `NAO_AUTORIZADO`, `{ de, para }` nas transições).
   - Nasce um campo separado e explícito, `BaseError.publicDetails` (`Readonly<Record<string, string>>`). `toHttpResponse` o junta ao corpo **só** quando a rota mapeia o código. O código vai por último no objeto, para que nenhum detalhe o sobrescreva. Erro não mapeado continua `ERRO_INESPERADO`, sem nada.
   - A alternativa considerada foi abrir ao corretor uma leitura com alcance (`GET /hub/corretor/clientes/por-cpf`), com o 409 continuando nu. Descartada por quatro motivos:
     - contradiz o texto da spec;
     - custa uma segunda ida à API;
     - repete a decisão de alcance num segundo lugar;
     - no caminho da corrida (`insertOrFind`), o usecase já tem na mão o cliente que ficou, e a leitura teria de procurá-lo de novo.
2. **Dois códigos, e não um código com id opcional.**
   - `CLIENTE_JA_CADASTRADO` (409) quer dizer "no seu alcance". Vem sempre com `publicDetails: { clienteId }`.
   - `CLIENTE_FORA_DA_CARTEIRA` (409) quer dizer "é cliente, mas não seu", e vem sem `publicDetails` nem `details`.
   - Com dois códigos, o ramo "sem dado nenhum" fica estrutural. Um teste afirma que ele não tem campo nenhum, e o site decide pelo código, como já faz com `CORRETOR_INVALIDO`.
3. **O alcance é `alcanca(escopoDe(ctx.usuario!), existente.corretorId?.value ?? null)`, e não `ClienteRepository.findNoEscopo`.**
   - `CadastrarCliente.papeis` é `[ADMIN_GERAL, CORRETOR]`, e os escopos desses dois papéis são `TODOS` e `CARTEIRA`: a pergunta é de carteira, que é exatamente a de `alcanca`.
   - A entidade já está na mão, vinda de `findByCpf` ou de `insertOrFind`.
   - `findNoEscopo` existe para o correspondente (`ATRIBUIDOS`), que alcança pela negociação e não entra neste usecase. Com ele, seria uma consulta a mais para a mesma resposta.
   - Na fase 2, quando `escopoDe` ganhar `DONO`, nada muda aqui: o Dono não entra em `papeis` (ele não cadastra cliente).
4. **Cliente sem corretor responde `CLIENTE_FORA_DA_CARTEIRA`.**
   - `alcanca({ tipo: 'CARTEIRA' }, null)` é `false` (`EscopoDeClientes.ts`). O cliente que entrou pelo app sem código de corretor não está na carteira de ninguém, e o corretor não o recebe por cadastrar o CPF dele.
   - O nome do código é neutro de propósito: "fora da carteira" vale para os dois casos.
   - O texto da tela segue o da spec, "CPF já cadastrado com outro corretor". Ele fica inexato só para o cliente sem corretor, que deixa de existir quando a fase 2 distribuir o cliente do app (decisão 5 da spec). Ver o ponto em aberto 4.
5. **O que o corretor ainda descobre, e o que não descobre.**
   - Ele continua sabendo que o CPF já é cliente, como já acontecia antes desta fase: o 409 `CLIENTE_JA_CADASTRADO` saía para qualquer um. Agora sabe também que o cliente não é dele, o que a lista da carteira já mostrava.
   - Não descobre id, nome, corretor, etapa nem data. É a diferença para o `ObterCliente`, que responde "não encontrado" fora do escopo: lá a pergunta é "me mostre este cliente", e aqui o cadastro precisa recusar de qualquer jeito. A spec decidiu dizer "com outro corretor".
6. **Nenhuma rota nova na API.**
   - O corretor já chama `POST /clientes` (`cliente/handlers/internal.ts`), e `CadastrarCliente` já o aceita.
   - A rota ganha só o mapeamento `CLIENTE_FORA_DA_CARTEIRA: 409`.
   - `GET /hub/admin/clientes/por-cpf` (`ClientePorCpf`) e `GET /hub/admin/clientes/:id` (`DetalheDoCliente`) continuam `[ADMIN_GERAL]`, como a spec pede ("abrir essas leituras a ele exporia clientes de outros corretores"). `ClientePorCpf` perde o chamador no site e fica como está, com o comentário atualizado (ver o ponto em aberto 3).
7. **`ADMIN_GERAL` continua em `CadastrarCliente.papeis` nesta fase.**
   - A spec, em "Fases → 1", manda tirar o admin dos usecases de cliente só na fase 2, junto com o `DONO`.
   - O admin alcança todos (`TODOS`), então o 409 dele sempre traz o id. A A14 do admin continua funcionando, agora sem `por-cpf`.
8. **O site, só o mínimo, sem desenho novo.**
   - `ErroDaApi` ganha `detalhes`, e `lib/hub/api.ts` ganha `detalhesDoErro(corpo)`.
   - `lib/hub/cadastroDeCliente.ts` ganha a função pura `cpfRepetido(codigo, detalhes)` e a mensagem `CPF_DE_OUTRA_CARTEIRA`.
   - `NovoClienteConectada` usa o `clienteId` do 409 no lugar de `GET /hub/admin/clientes/por-cpf`. O cartão da A14.1 continua saindo de `GET /hub/admin/clientes/:id`: a página só abre para o admin.
   - O `CLIENTE_FORA_DA_CARTEIRA` aparece como erro do campo CPF, no estado `invalido` que a A14.2 já tem, com o texto da spec. Não é um estado novo de tela.
   - **A entrada do corretor na A14 não é ligada nesta fase.** A página `clientes/novo` continua `ExigePapel papeis={['ADMIN_GERAL']}`, e o "Novo cliente" da B04 (`corretor/conectadas/ClientesConectada.tsx`) continua sem `aoClicar`, como já está na base. Ligar pediria tela, não fiação:
     - `NovoClienteConectada` lê `GET /equipe`, que é `[ADMIN_GERAL]` (`ListarEquipe`), e o corretor cairia no estado de erro;
     - o formulário tem o seletor de corretor, que a A14 do corretor não tem (spec: "sem seletor");
     - o cartão da A14.1 sai de uma leitura só do admin;
     - "Abrir cliente" leva a `/dwhub/clientes/:id`, que é `['ADMIN_GERAL']`. O corretor não tem página de detalhe do cliente no site: as linhas da B04 já apontam para ela e caem em sem-permissão.

     Tudo isso é a task da A14 (86e3cugk4), com o pen. Ver o ponto em aberto 1.
   - Nenhuma story nem componente de apresentação muda, então não há `bun fidelity` nesta fase.
9. **O site trata o 409 sem id** (`cpfRepetido` → `{ tipo: 'sem-id' }`). O site e a API sobem separados. Se o site novo chegar antes da API nova, o 409 antigo vem sem `clienteId`, e a tela diz que o CPF já tem cadastro mas não dá para abrir o cliente agora. É a mensagem que ela já usa quando a leitura do cartão falha, e é melhor do que "tente de novo", que falharia igual.
10. **Papéis: nenhuma constante nova.** O alcance vem de `escopoDe`, que já enumera cada papel sem `default`. Não há `Papel.ADMIN_GERAL` novo em código de produção. O `admin` dos testes já existe no arquivo.
11. **A consulta de crédito (#65) não muda.**
    - A ordem continua: corretor válido, depois CPF repetido, depois consentimento, depois bureau. Os dois 409 saem antes do bureau (teste novo para o "fora da carteira").
    - `CadastrarClienteInputSchema` e `CadastrarClienteOutputSchema` (`clienteId`, `resultado`, `leadId`) ficam iguais. O `consentimento` segue opcional, e obrigatório só com o bureau configurado.

## File Structure

**Criados**

| Arquivo | Responsabilidade |
|---|---|
| `packages/api/src/cliente/handlers/Cliente.http.test.ts` | o contrato HTTP do 409 com alcance, com Router e handler reais |

**Modificados**

| Arquivo | O quê |
|---|---|
| `packages/api/src/shared/types/BaseError.ts` | terceiro campo, `publicDetails` |
| `packages/api/src/shared/utils/HttpError.ts` | o corpo leva `publicDetails` quando o código é mapeado |
| `packages/api/src/shared/utils/HttpError.test.ts` | os quatro casos do corpo |
| `packages/api/src/cliente/errors/index.ts` | `CLIENTE_FORA_DA_CARTEIRA`; o comentário de `CLIENTE_JA_CADASTRADO` |
| `packages/api/src/cliente/usecases/CadastrarCliente.ts` | `cpfJaCadastrado` com `escopoDe`/`alcanca`, nos três pontos que recusam o CPF |
| `packages/api/src/cliente/usecases/CadastrarCliente.test.ts` | os casos da A14.1 com alcance, nos dois modos do bureau |
| `packages/api/src/cliente/handlers/internal.ts` | `CLIENTE_FORA_DA_CARTEIRA: 409` |
| `packages/api/src/hub/usecases/ClientePorCpf.ts` | só o comentário: a A14 não chama mais |
| `packages/site/lib/hub/api.ts` | `ErroDaApi.detalhes`, `detalhesDoErro` |
| `packages/site/lib/hub/api.test.ts` | `detalhesDoErro` |
| `packages/site/lib/hub/cadastroDeCliente.ts` | `cpfRepetido`, `CPF_DE_OUTRA_CARTEIRA` |
| `packages/site/lib/hub/cadastroDeCliente.test.ts` | `cpfRepetido` |
| `packages/site/components/hub/admin/conectadas/NovoClienteConectada.tsx` | usa o id do 409; mostra o "fora da carteira" no campo CPF |

---

### Task 0: Worktree e schema de teste

**Files:** nenhum arquivo versionado.

- [ ] **Step 1: Criar a worktree a partir da integração**

```bash
git -C C:/Users/detup/Desktop/dw-aprova fetch -q origin
git -C C:/Users/detup/Desktop/dw-aprova worktree add C:/Users/detup/Desktop/dw-aprova-fase-1c -b feat/hub-sem-admin-fase-1c origin/integracao/2026-09-24
cd C:/Users/detup/Desktop/dw-aprova-fase-1c && bun install
```

- [ ] **Step 2: Schema próprio para esta branch**

Copie `packages/api/.env.test.local` de outra worktree para `C:/Users/detup/Desktop/dw-aprova-fase-1c/packages/api/.env.test.local` e troque **só** o `search_path` por `dw_aprova_fase_1c`. Duas baterias no mesmo schema truncam uma à outra. Depois, de dentro de `packages/api`:

```bash
bun --env-file=.env.test.local scripts/migrar-no-schema.ts < /dev/null
```

Expected: termina com `schema "dw_aprova_fase_1c" em dia`.

- [ ] **Step 3: Linha de base** (com a vez da bateria dada pela orquestradora)

De `packages/api`:

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente src/shared/utils src/shared/http src/hub/usecases/ClientePorCpf src/hub/handlers --sem-esperar
```

De `packages/site`:

```bash
bun test lib/hub/api.test.ts lib/hub/cadastroDeCliente.test.ts
```

Expected: tudo OK. Se algo falhar aqui, pare e reporte: não é desta branch.

---

### Task 1: O corpo do erro leva os detalhes públicos

Mudança de infraestrutura, pequena e opt-in. Nenhum erro existente passa `publicDetails`, então nenhuma resposta de hoje muda.

**Files:**
- Modify: `packages/api/src/shared/types/BaseError.ts`
- Modify: `packages/api/src/shared/utils/HttpError.ts`
- Test: `packages/api/src/shared/utils/HttpError.test.ts`

- [ ] **Step 1: Os testes do corpo**

Em `packages/api/src/shared/utils/HttpError.test.ts`, acrescente, antes do `})` que fecha o `describe('toHttpResponse', ...)`, depois do teste `'devolve 500 para valores que nem são Error'`:

```ts
	/**
	 * O 409 da A14 (fase 1C da spec `2026-09-23-hub-sem-admin-design.md`) leva o id do cliente da
	 * carteira de quem cadastra: é o único jeito de a tela abrir o cliente sem uma leitura a mais.
	 */
	it('leva ao corpo os detalhes públicos do erro mapeado', () => {
		const resposta = toHttpResponse(
			new BaseError('CLIENTE_JA_CADASTRADO', undefined, { clienteId: 'c1' }),
			{ CLIENTE_JA_CADASTRADO: 409 },
		)

		expect(resposta).toEqual({ status: 409, body: { error: 'CLIENTE_JA_CADASTRADO', clienteId: 'c1' } })
	})

	it('um detalhe público não sobrescreve o código', () => {
		const resposta = toHttpResponse(
			new BaseError('CLIENTE_JA_CADASTRADO', undefined, { error: 'OUTRO_CODIGO' }),
			{ CLIENTE_JA_CADASTRADO: 409 },
		)

		expect(resposta.body.error).toBe('CLIENTE_JA_CADASTRADO')
	})

	/** `details` é contexto interno (papel, etapa, ids): nunca sai na resposta. */
	it('não leva `details` ao corpo', () => {
		const resposta = toHttpResponse(new BaseError('JORNADA_NAO_ENCONTRADA', { cpf: '52998224725' }), STATUS)

		expect(resposta.body).toEqual({ error: 'JORNADA_NAO_ENCONTRADA' })
	})

	it('erro não mapeado não leva nem os detalhes públicos', () => {
		const resposta = toHttpResponse(
			new BaseError('CODIGO_QUE_NINGUEM_MAPEOU', undefined, { clienteId: 'c1' }),
			STATUS,
		)

		expect(resposta).toEqual({ status: 500, body: { error: 'ERRO_INESPERADO' } })
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/utils/HttpError --sem-esperar`
Expected: FALHOU em `'leva ao corpo os detalhes públicos do erro mapeado'`. O corpo sai `{ error: 'CLIENTE_JA_CADASTRADO' }`, sem `clienteId`: em runtime o terceiro argumento do construtor é ignorado. Os outros três passam: são guardas do que não pode mudar.

- [ ] **Step 3: `BaseError` ganha `publicDetails`**

`packages/api/src/shared/types/BaseError.ts` passa a ser:

```ts
export class BaseError<TCode extends string = string> extends Error {
	constructor(
		readonly code: TCode,
		/** Contexto interno, para quem depura (papel, etapa, ids). Nunca vai para a resposta HTTP. */
		readonly details?: unknown,
		/**
		 * O que a resposta HTTP leva junto do código, quando a rota mapeia o erro (`toHttpResponse`).
		 *
		 * Separado de `details` de propósito: expor é uma escolha de quem lança, feita no ponto em que
		 * se sabe que o dado pode sair. O primeiro uso é o `clienteId` do 409 do cadastro manual, que
		 * só vai quando o cliente está no alcance de quem cadastra (`CadastrarCliente`, fase 1C da
		 * spec `2026-09-23-hub-sem-admin-design.md`).
		 */
		readonly publicDetails?: Readonly<Record<string, string>>,
	) {
		super(code)
		this.name = 'BaseError'
	}
}
```

- [ ] **Step 4: `toHttpResponse` junta os detalhes públicos**

`packages/api/src/shared/utils/HttpError.ts` passa a ser:

```ts
import { BaseError } from '@shared/types/BaseError'
import { ZodError } from 'zod'

export interface HttpErrorResponse {
	/** O código, e os `publicDetails` do erro quando a rota o mapeou. */
	body: { error: string } & Readonly<Record<string, string>>
	status: number
}

/**
 * Traduz um erro em resposta HTTP.
 *
 * Só um código de domínio explicitamente mapeado vira 4xx. Qualquer outra coisa é 500:
 * falha de banco, bug de programação e erro desconhecido são problema do servidor, e
 * devolvê-los como 400 esconderia a falha do monitoramento e impediria proxy e cliente
 * de aplicarem o retry que eles já fazem para 5xx.
 *
 * O erro mapeado leva ao corpo os `publicDetails` dele, e nunca o `details`, que é interno. O
 * código vai por último, para nenhum detalhe o sobrescrever.
 */
export function toHttpResponse(error: unknown, statusByCode: Record<string, number>): HttpErrorResponse {
	if (error instanceof ZodError) {
		return { body: { error: 'ENTRADA_INVALIDA' }, status: 400 }
	}

	if (error instanceof BaseError) {
		const status = statusByCode[error.code]
		if (status !== undefined) {
			return { body: { ...error.publicDetails, error: error.code }, status }
		}
	}

	return { body: { error: 'ERRO_INESPERADO' }, status: 500 }
}
```

`Router.ts` não muda: ele já devolve `c.json(body, status)` com o que `toHttpResponse` montou.

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/utils src/shared/http --sem-esperar
bun run tsc
```

Expected: bateria OK, inclusive `Router.test.ts`, cujos corpos `{ error: ... }` não mudam. `tsc` sem erro.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/shared/types/BaseError.ts src/shared/utils/HttpError.ts src/shared/utils/HttpError.test.ts
git diff | grep "^+import type {"
git add src/shared/types/BaseError.ts src/shared/utils/HttpError.ts src/shared/utils/HttpError.test.ts
git commit -m "feat(http): let a mapped domain error carry explicit public details in the response body"
```

Expected do `grep`: nada.

---

### Task 2: `CadastrarCliente` recusa o CPF repetido com o alcance de quem cadastra

**Files:**
- Modify: `packages/api/src/cliente/errors/index.ts`
- Modify: `packages/api/src/cliente/usecases/CadastrarCliente.ts`
- Test: `packages/api/src/cliente/usecases/CadastrarCliente.test.ts`

- [ ] **Step 1: Os testes da A14.1**

Em `packages/api/src/cliente/usecases/CadastrarCliente.test.ts`:

(a) No import de `@test/support`, acrescente `criarCliente`. O bloco passa a ser:

```ts
import {
	ADMIN_ID,
	BUREAU_MOCK_REGISTRY,
	BUREAU_NAO_CONFIGURADO_REGISTRY,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	eventosDe,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
```

(b) Depois da linha `const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }`, acrescente:

```ts
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
```

(c) Troque o teste `'CPF já cadastrado é recusado, e o cliente existente não muda'` inteiro por:

```ts
	it('CPF já cadastrado é recusado, e o cliente existente não muda', async () => {
		const { clienteId } = await usecase.execute(pedido(), admin)

		const { error } = await tryCatchAsync(() =>
			usecase.execute(pedido({ nome: 'Outro Nome', corretorId: OUTRO_CORRETOR }), admin),
		)

		expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		// O administrador alcança todos: a recusa leva o id, e a A14.1 abre o cliente.
		expect((error as BaseError).publicDetails).toEqual({ clienteId })
		const [linha] = await db.select().from(cliente).where(eq(cliente.id, clienteId))
		expect(linha?.nome).toBe('Thiago Souza')
		expect(linha?.corretorId).toBe(CORRETOR_ID)
	})
```

(d) Troque o teste `'dois cadastros simultâneos do mesmo CPF: um entra, o outro recebe CPF já cadastrado'` inteiro por:

```ts
	it('dois cadastros simultâneos do mesmo CPF: um entra, o outro recebe CPF já cadastrado com o id de quem entrou', async () => {
		const resultados = await Promise.allSettled([
			usecase.execute(pedido(), admin),
			usecase.execute(pedido({ nome: 'Concorrente' }), admin),
		])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const entrou = resultados.find(r => r.status === 'fulfilled') as PromiseFulfilledResult<{ clienteId: string }>
		const recusa = resultados.find(r => r.status === 'rejected') as PromiseRejectedResult
		expect((recusa.reason as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		expect((recusa.reason as BaseError).publicDetails).toEqual({ clienteId: entrou.value.clienteId })
		expect(await db.select().from(cliente)).toHaveLength(1)
	})
```

(e) Depois do `describe('corretor responsável', ...)` (antes do teste `'correspondente não cadastra cliente'`), acrescente:

```ts
	/**
	 * A14.1 com alcance (fase 1C da spec `2026-09-23-hub-sem-admin-design.md`): o CPF da carteira de
	 * quem cadastra devolve o id; o de outra carteira não devolve dado nenhum.
	 */
	describe('CPF já cadastrado, com o alcance de quem cadastra', () => {
		it('na carteira do corretor: a recusa leva o id do cliente', async () => {
			const { clienteId } = await usecase.execute(pedido({ corretorId: undefined }), corretor)

			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ corretorId: undefined, nome: 'De novo' }), corretor),
			)

			expect((error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
			expect((error as BaseError).publicDetails).toEqual({ clienteId })
		})

		it('na carteira de outro corretor: CLIENTE_FORA_DA_CARTEIRA, sem dado nenhum', async () => {
			const { clienteId } = await usecase.execute(pedido({ corretorId: undefined }), corretor)

			const { error } = await tryCatchAsync(() =>
				usecase.execute(pedido({ corretorId: undefined, nome: 'Outro Nome' }), outroCorretor),
			)

			expect((error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect((error as BaseError).publicDetails).toBeUndefined()
			expect((error as BaseError).details).toBeUndefined()
			const [linha] = await db.select().from(cliente).where(eq(cliente.id, clienteId))
			expect(linha?.nome).toBe('Thiago Souza')
			expect(linha?.corretorId).toBe(CORRETOR_ID)
		})

		/** Quem entrou pelo app sem código de corretor não está na carteira de ninguém. */
		it('cliente ainda sem corretor também está fora da carteira', async () => {
			await criarCliente({ cpf: CPF_VALIDO, corretorId: null })

			const { error } = await tryCatchAsync(() => usecase.execute(pedido({ corretorId: undefined }), corretor))

			expect((error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
			expect((error as BaseError).publicDetails).toBeUndefined()
		})

		it('fora da carteira é recusado antes de ir ao bureau', async () => {
			await usecase.execute(pedido({ corretorId: undefined }), corretor)
			await tryCatchAsync(() => usecase.execute(pedido({ corretorId: undefined }), outroCorretor))

			expect(bureau.consultados).toHaveLength(1)
		})
	})
```

(f) No `describe('CadastrarCliente sem bureau configurado', ...)`, depois do teste `'valida como no modo com bureau: corretor e CPF repetido'`, acrescente:

```ts
	it('o CPF repetido tem o mesmo alcance: o da carteira leva o id, o de outra não leva nada', async () => {
		const { clienteId } = await usecase.execute(pedido(), corretor)

		const daCarteira = await tryCatchAsync(() => usecase.execute(pedido({ nome: 'De novo' }), corretor))
		expect((daCarteira.error as BaseError).code).toBe('CLIENTE_JA_CADASTRADO')
		expect((daCarteira.error as BaseError).publicDetails).toEqual({ clienteId })

		const deOutra = await tryCatchAsync(() =>
			usecase.execute(pedido({ corretorId: undefined }), outroCorretor),
		)
		expect((deOutra.error as BaseError).code).toBe('CLIENTE_FORA_DA_CARTEIRA')
		expect((deOutra.error as BaseError).publicDetails).toBeUndefined()
	})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente/usecases/CadastrarCliente --sem-esperar`

Expected: FALHOU em seis testes:
- os dois de `CLIENTE_FORA_DA_CARTEIRA` do `describe` novo (outro corretor, cliente sem corretor) recebem `CLIENTE_JA_CADASTRADO`;
- os três de id (o do administrador, o da corrida, o do corretor na própria carteira) esperam `{ clienteId }` e recebem `undefined`;
- o do modo sem bureau falha no primeiro `expect` de `publicDetails`.

O teste `'fora da carteira é recusado antes de ir ao bureau'` já passa: o CPF repetido já recusava antes do bureau. Ele fica como guarda da ordem.

- [ ] **Step 3: O código novo em `cliente/errors`**

`packages/api/src/cliente/errors/index.ts` passa a ser:

```ts
export type DomainErrors = 'CLIENTE_JA_TEM_CORRETOR'

/**
 * `CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO` é o fallback do `insertOrFind`: inalcançável em
 * READ COMMITTED, possível se alguém abrir a transação em REPEATABLE READ. Fica aqui, e não
 * como `Error` cru, para o Router traduzir sem vazar o CPF de ninguém na mensagem.
 */
export type ApplicationErrors =
	| 'CLIENTE_NAO_ENCONTRADO'
	| 'CLIENTE_NAO_INSERIDO_NEM_ENCONTRADO'
	/**
	 * O cadastro manual do Hub achou o CPF **no alcance** de quem cadastra: é o estado "CPF já
	 * cadastrado" da tela (A14.1). Leva o `clienteId` em `publicDetails`, e a tela abre o cliente.
	 */
	| 'CLIENTE_JA_CADASTRADO'
	/**
	 * O CPF já é cliente, mas fora da carteira de quem cadastra: de outro corretor, ou ainda sem
	 * corretor. Não leva nada além do código, nem id, nem nome, nem de quem é (fase 1C da spec
	 * `2026-09-23-hub-sem-admin-design.md`: "CPF já cadastrado com outro corretor", sem dado nenhum).
	 */
	| 'CLIENTE_FORA_DA_CARTEIRA'
	/** O responsável não existe, não está ativo ou não é corretor. */
	| 'CORRETOR_INVALIDO'
	/** O corretor tentou cadastrar na carteira de outro; isso é redistribuição, do administrador. */
	| 'CORRETOR_DE_OUTRA_CARTEIRA'
	/** Com o bureau configurado, o cadastro consulta o crédito, e isso exige a confirmação da tela. */
	| 'CONSENTIMENTO_OBRIGATORIO'
```

- [ ] **Step 4: `CadastrarCliente` decide pelo alcance**

Em `packages/api/src/cliente/usecases/CadastrarCliente.ts`:

(a) Depois da linha `import type { ApplicationErrors } from '@cliente/errors'`, acrescente:

```ts
import { alcanca, escopoDe } from '@cliente/objects'
```

(O `// biome-ignore` que vem logo abaixo continua colado em `import { ClienteRepository } from '@cliente/repositories'`.)

(b) No comentário da classe, troque as duas linhas

```ts
 * quem cadastra é alguém da equipe: CPF repetido **é** erro (`CLIENTE_JA_CADASTRADO`, o estado
 * "CPF já cadastrado" da tela), e nenhum token do app sai para o Hub.
```

por

```ts
 * quem cadastra é alguém da equipe: CPF repetido **é** erro, e nenhum token do app sai para o Hub.
 * O erro tem o alcance de quem cadastra (`cpfJaCadastrado`): da carteira dele, `CLIENTE_JA_CADASTRADO`
 * com o id, e a tela abre o cliente (A14.1); de outra, `CLIENTE_FORA_DA_CARTEIRA`, sem dado nenhum.
```

(c) Troque

```ts
		if (await this.clientes.findByCpf(input.cpf)) {
			throw new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO')
		}
```

por

```ts
		const existente = await this.clientes.findByCpf(input.cpf)
		if (existente) throw this.cpfJaCadastrado(existente, ctx)
```

(d) Troque as **duas** ocorrências (em `handle`, dentro do `withTransaction`, e em `cadastrarSemConsulta`) de

```ts
			if (gravado.id.value !== novo.id.value) {
				throw new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO')
			}
```

por

```ts
			if (gravado.id.value !== novo.id.value) throw this.cpfJaCadastrado(gravado, ctx)
```

(e) Logo antes do comentário de `corretorResponsavel` (o que começa com "O corretor só cadastra na própria carteira"), acrescente o método:

```ts
	/**
	 * O CPF repetido, com o alcance de quem cadastra (fase 1C da spec
	 * `2026-09-23-hub-sem-admin-design.md`, estado A14.1).
	 *
	 * A pergunta é de carteira: os papéis deste usecase são o administrador (`TODOS`) e o corretor
	 * (`CARTEIRA`), e `alcanca` responde exatamente isso, com o cliente já na mão. O
	 * `findNoEscopo` do repositório existe para o correspondente, que alcança pela negociação e não
	 * cadastra.
	 *
	 * No alcance, o 409 leva o id em `publicDetails` e a tela abre o cliente. Fora dele (cliente de
	 * outro corretor, ou ainda sem corretor), o 409 diz só que o CPF já é cliente. Isso quem cadastra
	 * já sabia antes desta fase; o que não sai é id, nome, corretor ou etapa.
	 */
	private cpfJaCadastrado(existente: Cliente, ctx: ExecutionContext): BaseError<ApplicationErrors> {
		if (alcanca(escopoDe(ctx.usuario!), existente.corretorId?.value ?? null)) {
			return new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO', undefined, {
				clienteId: existente.id.value,
			})
		}
		return new BaseError<ApplicationErrors>('CLIENTE_FORA_DA_CARTEIRA')
	}

```

`Cliente` já é importado como valor na linha 1 (`import { Cliente } from '@cliente/entities'`), e `ExecutionContext` como tipo. Nenhum import de token muda.

- [ ] **Step 5: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente --sem-esperar
bun run tsc
```

Expected: bateria OK, inclusive os testes da consulta de crédito (`'CPF já cadastrado é recusado antes de ir ao bureau'`, `'sem consentimento não consulta nem cadastra'`) e os do modo sem bureau. `tsc` sem erro.

- [ ] **Step 6: Commit**

```bash
bun x biome check --write src/cliente/errors/index.ts src/cliente/usecases/CadastrarCliente.ts src/cliente/usecases/CadastrarCliente.test.ts
git diff | grep "^+import type {"
git add src/cliente/errors/index.ts src/cliente/usecases/CadastrarCliente.ts src/cliente/usecases/CadastrarCliente.test.ts
git commit -m "feat(cliente): answer a duplicate CPF with the caller's reach, returning the id only for their own portfolio"
```

Expected do `grep`: nada. Confira também no diff que os cinco `// biome-ignore lint/style/useImportType` de `CadastrarCliente.ts` continuam em cima dos imports de token.

---

### Task 3: A rota traduz o 409 com alcance

**Files:**
- Create: `packages/api/src/cliente/handlers/Cliente.http.test.ts`
- Modify: `packages/api/src/cliente/handlers/internal.ts`

- [ ] **Step 1: O teste HTTP**

`packages/api/src/cliente/handlers/Cliente.http.test.ts`:

```ts
import 'reflect-metadata'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { INSTANCE_REGISTRY as CLIENTE_REGISTRY } from '@cliente/registry'
import { ClienteRepository } from '@cliente/repositories'
import { INSTANCE_REGISTRY as CREDITO_REGISTRY } from '@credito/registry'
import { Usuario } from '@equipe/entities'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { UsuarioRepository } from '@equipe/repositories'
import { INSTANCE_REGISTRY as JORNADA_REGISTRY } from '@jornada/registry'
import { INSTANCE_REGISTRY as LEAD_REGISTRY } from '@lead/registry'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth'
import type { HonoEnv } from '@shared/http/HonoEnv'
import { createRouter } from '@shared/http/Router'
import { registerAll } from '@shared/types/Registry'
import { ADMIN_ID, BUREAU_NAO_CONFIGURADO_REGISTRY, CORRETOR_ID, OUTRO_CORRETOR } from '@test/support'
import { Hono } from 'hono'
import { container } from 'tsyringe-neo'
import { rotasInternas } from './index'

const CPF = '52998224725'

const corretor: AuthenticatedUser = { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR }
const outroCorretor: AuthenticatedUser = { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR }
const admin: AuthenticatedUser = { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL }

/**
 * O contrato do 409 da A14 (fase 1C da spec `2026-09-23-hub-sem-admin-design.md`), com o Router e
 * o `CadastrarCliente` reais. Os repositórios são os Mock: o CPF repetido recusa antes de qualquer
 * transação, então nada aqui toca o banco.
 */
describe('cliente · POST /clientes com CPF já cadastrado (A14.1)', () => {
	let app: Hono<HonoEnv>
	let usuarioAtual: AuthenticatedUser | undefined
	let existenteId: string

	beforeAll(async () => {
		for (const registry of [
			CLIENTE_REGISTRY,
			EQUIPE_REGISTRY,
			JORNADA_REGISTRY,
			LEAD_REGISTRY,
			CREDITO_REGISTRY,
			BUREAU_NAO_CONFIGURADO_REGISTRY,
		])
			registerAll(container, registry.mock)

		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		const usuarios = container.resolve(UsuarioRepository as any) as UsuarioRepository
		for (const [id, nome] of [
			[CORRETOR_ID, 'Corretor'],
			[OUTRO_CORRETOR, 'Outro'],
		] as const)
			await usuarios.save(
				Usuario.restore({
					id,
					nome,
					email: `${nome.toLowerCase()}@dw.com`,
					papel: Papel.CORRETOR,
					codigoCorretor: null,
					ativo: true,
					disponivel: true,
				}),
			)

		// biome-ignore lint/suspicious/noExplicitAny: token abstrato aceito pelo container em runtime
		const clientes = container.resolve(ClienteRepository as any) as ClienteRepository
		const existente = Cliente.create({ cpf: CPF, corretorId: CORRETOR_ID, origem: 'HUB' })
		await clientes.save(existente)
		existenteId = existente.id.value

		app = new Hono<HonoEnv>()
		app.use('*', async (c, next) => {
			if (usuarioAtual) c.set('usuario', usuarioAtual)
			await next()
		})
		rotasInternas(createRouter(app))
	})

	afterAll(() => {
		container.clearInstances()
	})

	const cadastrar = async (quem: AuthenticatedUser, extra: Record<string, unknown> = {}) => {
		usuarioAtual = quem
		const resposta = await app.request('/clientes', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				nome: 'Thiago Souza',
				cpf: CPF,
				telefone: '83998765432',
				email: 'thiago@exemplo.com',
				...extra,
			}),
		})
		return { status: resposta.status, body: await resposta.json() }
	}

	it('da própria carteira: 409 com o id, para a tela abrir o cliente', async () => {
		expect(await cadastrar(corretor)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_JA_CADASTRADO', clienteId: existenteId },
		})
	})

	it('da carteira de outro corretor: 409 só com o código', async () => {
		expect(await cadastrar(outroCorretor)).toEqual({
			status: 409,
			body: { error: 'CLIENTE_FORA_DA_CARTEIRA' },
		})
	})

	it('o administrador alcança todos: 409 com o id', async () => {
		expect(await cadastrar(admin, { corretorId: OUTRO_CORRETOR })).toEqual({
			status: 409,
			body: { error: 'CLIENTE_JA_CADASTRADO', clienteId: existenteId },
		})
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente/handlers --sem-esperar`
Expected: FALHOU em `'da carteira de outro corretor: 409 só com o código'`, com `{ status: 500, body: { error: 'ERRO_INESPERADO' } }`: a rota ainda não mapeia `CLIENTE_FORA_DA_CARTEIRA`. Os outros dois passam (Tasks 1 e 2).

- [ ] **Step 3: O mapeamento na rota**

`packages/api/src/cliente/handlers/internal.ts` passa a ser:

```ts
import { CadastrarCliente, ListarClientes, ObterCliente } from '@cliente/usecases'
import type { RouteRegistrar } from '@shared/http/App'

/**
 * Rotas que o Hub chama. `POST /clientes` é o cadastro manual (botão `Novo cliente`); o app
 * continua entrando por `POST /clientes/identificacao`, em `external.ts`.
 *
 * O CPF repetido responde 409 com o alcance de quem cadastra: `CLIENTE_JA_CADASTRADO` leva o
 * `clienteId` no corpo; `CLIENTE_FORA_DA_CARTEIRA` não leva nada além do código.
 */
export const rotasInternas: RouteRegistrar = rota => {
	rota.post('/clientes', CadastrarCliente, {
		status: 201,
		erros: {
			CLIENTE_JA_CADASTRADO: 409,
			CLIENTE_FORA_DA_CARTEIRA: 409,
			CORRETOR_INVALIDO: 422,
			CORRETOR_DE_OUTRA_CARTEIRA: 403,
			CONSENTIMENTO_OBRIGATORIO: 422,
		},
	})
	rota.get('/clientes', ListarClientes)
	rota.get('/clientes/:id', ObterCliente, {
		erros: { CLIENTE_NAO_ENCONTRADO: 404 },
	})
}
```

- [ ] **Step 4: Rodar e ver passar**

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente --sem-esperar
bun run tsc
```

Expected: OK.

- [ ] **Step 5: Commit**

```bash
bun x biome check --write src/cliente/handlers/internal.ts src/cliente/handlers/Cliente.http.test.ts
git diff | grep "^+import type {"
git add src/cliente/handlers/internal.ts src/cliente/handlers/Cliente.http.test.ts
git commit -m "feat(cliente): map the out-of-portfolio duplicate CPF to 409 on the new-client route"
```

Expected do `grep`: só os tipos (`AuthenticatedUser`, `HonoEnv`), nunca um token de DI.

---

### Task 4: O site usa o id do 409

Só a fiação da A14 do administrador, que é a única ligada hoje. A entrada do corretor fica para a task da A14 (86e3cugk4), com o pen (decisão 8).

**Files:**
- Modify: `packages/site/lib/hub/api.ts`
- Test: `packages/site/lib/hub/api.test.ts`
- Modify: `packages/site/lib/hub/cadastroDeCliente.ts`
- Test: `packages/site/lib/hub/cadastroDeCliente.test.ts`
- Modify: `packages/site/components/hub/admin/conectadas/NovoClienteConectada.tsx`
- Modify: `packages/api/src/hub/usecases/ClientePorCpf.ts` (só o comentário)

- [ ] **Step 1: Os testes das duas funções puras**

Em `packages/site/lib/hub/api.test.ts`, troque a linha de import por

```ts
import { codigoDoErro, detalhesDoErro, reviverDatas } from './api'
```

e acrescente, no fim do arquivo:

```ts
describe('hub · o que o erro da API traz além do código', () => {
	/** A API junta ao código os `publicDetails` do erro (`toHttpResponse`): o `clienteId` do 409 da A14. */
	it('devolve os campos que não são o código', () => {
		expect(detalhesDoErro({ error: 'CLIENTE_JA_CADASTRADO', clienteId: 'c1' })).toEqual({ clienteId: 'c1' })
	})

	it('corpo só com o código, ou que não é objeto, não tem detalhe', () => {
		expect(detalhesDoErro({ error: 'CLIENTE_FORA_DA_CARTEIRA' })).toEqual({})
		expect(detalhesDoErro(null)).toEqual({})
		expect(detalhesDoErro('erro')).toEqual({})
		expect(detalhesDoErro([1, 2])).toEqual({})
	})
})
```

Em `packages/site/lib/hub/cadastroDeCliente.test.ts`, troque a linha de import por

```ts
import {
	CPF_DE_OUTRA_CARTEIRA,
	cpfRepetido,
	mascararCpf,
	mascararTelefone,
	somenteDigitos,
	validarCadastro,
} from './cadastroDeCliente'
```

e acrescente, no fim do arquivo:

```ts
describe('cadastro de cliente · CPF já cadastrado (A14.1)', () => {
	it('da carteira de quem cadastra: abre o cliente pelo id que veio no 409', () => {
		expect(cpfRepetido('CLIENTE_JA_CADASTRADO', { clienteId: 'c1' })).toEqual({
			tipo: 'na-carteira',
			clienteId: 'c1',
		})
	})

	it('de outro corretor: o texto da spec, sem dado nenhum', () => {
		expect(cpfRepetido('CLIENTE_FORA_DA_CARTEIRA', {})).toEqual({ tipo: 'fora-da-carteira' })
		expect(CPF_DE_OUTRA_CARTEIRA.mensagem).toBe('CPF já cadastrado com outro corretor.')
	})

	/** A API de antes da fase 1C, se o site subir primeiro: o 409 vem sem id. */
	it('409 sem id: a tela não tem o que abrir', () => {
		expect(cpfRepetido('CLIENTE_JA_CADASTRADO', {})).toEqual({ tipo: 'sem-id' })
		expect(cpfRepetido('CLIENTE_JA_CADASTRADO', { clienteId: 42 })).toEqual({ tipo: 'sem-id' })
	})

	it('outro código não é CPF repetido', () => {
		expect(cpfRepetido('CORRETOR_INVALIDO', {})).toBeNull()
		expect(cpfRepetido(null, {})).toBeNull()
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run (de `packages/site`): `bun test lib/hub/api.test.ts lib/hub/cadastroDeCliente.test.ts`
Expected: FAIL. `detalhesDoErro`, `cpfRepetido` e `CPF_DE_OUTRA_CARTEIRA` não existem: `SyntaxError: Export named 'detalhesDoErro' not found in module` (e o mesmo para `cadastroDeCliente`).

- [ ] **Step 3: `ErroDaApi` carrega os detalhes**

Em `packages/site/lib/hub/api.ts`:

(a) Troque a classe `ErroDaApi` inteira por:

```ts
export class ErroDaApi extends Error {
	constructor(
		readonly status: number,
		readonly codigo: string | null,
		/**
		 * O que a resposta de erro trouxe além do código: os `publicDetails` do erro na API
		 * (`toHttpResponse`). Hoje só o 409 da A14 manda algo aqui, o `clienteId`.
		 */
		readonly detalhes: Readonly<Record<string, unknown>> = {},
	) {
		super(`API respondeu ${status}${codigo ? ` (${codigo})` : ''}`)
	}
}
```

(b) Logo depois da função `codigoDoErro`, acrescente:

```ts
/**
 * O corpo de erro sem o código: o que a API mandou junto (`publicDetails`). Corpo que não é objeto
 * não tem detalhe.
 */
export function detalhesDoErro(corpo: unknown): Readonly<Record<string, unknown>> {
	if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) return {}
	const { error: _codigo, ...detalhes } = corpo as Record<string, unknown>
	return detalhes
}
```

(c) Em `chamarApi`, troque

```ts
	if (!resposta.ok) throw new ErroDaApi(resposta.status, codigoDoErro(corpo))
```

por

```ts
	if (!resposta.ok) throw new ErroDaApi(resposta.status, codigoDoErro(corpo), detalhesDoErro(corpo))
```

(`baixarArquivo` fica como está: o download da C07 não tem erro com detalhe.)

- [ ] **Step 4: `cpfRepetido` e a mensagem**

Em `packages/site/lib/hub/cadastroDeCliente.ts`, acrescente no fim do arquivo:

```ts
/**
 * O erro do campo CPF quando ele é de outra carteira. O texto é o da spec
 * (`2026-09-23-hub-sem-admin-design.md`, A14.1): nenhum dado do cliente, nem de quem é. O estado
 * desenhado no pen chega com a A14 do corretor (86e3cugk4); até lá, a tela usa o erro de campo da
 * A14.2.
 */
export const CPF_DE_OUTRA_CARTEIRA: ErroDoCampo = {
	mensagem: 'CPF já cadastrado com outro corretor.',
	pendencia: 'CPF de outra carteira',
}

/** O que a A14 faz com o CPF repetido: abrir o cliente, dizer que é de outra carteira, ou avisar que não dá. */
export type CpfRepetido =
	| { tipo: 'na-carteira'; clienteId: string }
	| { tipo: 'fora-da-carteira' }
	| { tipo: 'sem-id' }

/**
 * Lê o 409 do cadastro (fase 1C). `CLIENTE_JA_CADASTRADO` é o CPF no alcance de quem cadastra, e
 * traz o `clienteId`; `CLIENTE_FORA_DA_CARTEIRA` não traz nada. Sem `clienteId` no primeiro, a API
 * é a de antes da 1C, e a tela não tem o que abrir. Outro código não é CPF repetido.
 */
export function cpfRepetido(
	codigo: string | null,
	detalhes: Readonly<Record<string, unknown>>,
): CpfRepetido | null {
	if (codigo === 'CLIENTE_FORA_DA_CARTEIRA') return { tipo: 'fora-da-carteira' }
	if (codigo !== 'CLIENTE_JA_CADASTRADO') return null
	return typeof detalhes.clienteId === 'string'
		? { tipo: 'na-carteira', clienteId: detalhes.clienteId }
		: { tipo: 'sem-id' }
}
```

(`ErroDoCampo` já é importado como tipo na primeira linha do arquivo.)

- [ ] **Step 5: Rodar e ver passar**

Run (de `packages/site`): `bun test lib/hub/api.test.ts lib/hub/cadastroDeCliente.test.ts`
Expected: PASS.

- [ ] **Step 6: `NovoClienteConectada` usa o id do 409**

Em `packages/site/components/hub/admin/conectadas/NovoClienteConectada.tsx`:

(a) Troque o bloco de import de `@/lib/hub/cadastroDeCliente` por:

```ts
import {
	CPF_DE_OUTRA_CARTEIRA,
	cpfRepetido,
	mascararCpf,
	mascararTelefone,
	somenteDigitos,
	type ValoresDoCadastro,
	validarCadastro,
} from '@/lib/hub/cadastroDeCliente'
```

(b) Troque a função `mostrarExistente` inteira, que hoje procura por `/hub/admin/clientes/por-cpf`, por:

```ts
	/**
	 * A14.1 · o cartão do cliente que já tem o CPF. O id vem no próprio 409 do cadastro (fase 1C),
	 * e a tela não procura mais pelo CPF. O cartão ainda sai da A04 (`/hub/admin/clientes/:id`), que
	 * é do administrador, e esta página só abre para ele.
	 */
	const mostrarExistente = async (id: string) => {
		const detalhe = await chamarApi<DetalheLido>(`/hub/admin/clientes/${id}`)
		setExistenteId(id)
		setEstado({ tipo: 'cpf-existente', existente: cartaoDoExistente(detalhe, valores.cpf) })
	}
```

(c) No `catch` de `criar`, troque

```ts
			const codigo = e instanceof ErroDaApi ? e.codigo : null
			if (codigo === 'CLIENTE_JA_CADASTRADO') {
				await mostrarExistente().catch(() => {
					setEstado({ tipo: 'formulario' })
					setErro('Esse CPF já tem cadastro, mas não deu para abrir o cliente agora.')
				})
				return
			}
```

por

```ts
			const codigo = e instanceof ErroDaApi ? e.codigo : null
			const repetido = cpfRepetido(codigo, e instanceof ErroDaApi ? e.detalhes : {})
			if (repetido?.tipo === 'na-carteira') {
				await mostrarExistente(repetido.clienteId).catch(() => {
					setEstado({ tipo: 'formulario' })
					setErro('Esse CPF já tem cadastro, mas não deu para abrir o cliente agora.')
				})
				return
			}
			// O administrador alcança todos e não recebe este; o ramo é do corretor, quando a tela for dele.
			if (repetido?.tipo === 'fora-da-carteira') {
				setEstado({ tipo: 'invalido', erros: { cpf: CPF_DE_OUTRA_CARTEIRA } })
				return
			}
			if (repetido?.tipo === 'sem-id') {
				setEstado({ tipo: 'formulario' })
				setErro('Esse CPF já tem cadastro, mas não deu para abrir o cliente agora.')
				return
			}
```

O resto do arquivo não muda. O `mudar` já tira a pendência do CPF quando ele é corrigido (`estado.tipo === 'invalido' && estado.erros[campo]`).

- [ ] **Step 7: O comentário de `ClientePorCpf`**

Em `packages/api/src/hub/usecases/ClientePorCpf.ts`, troque o comentário da classe (de `/**` até ` */`, acima de `@injectable()`) por:

```ts
/**
 * Cliente pelo CPF, para o administrador geral. Devolve só o id.
 *
 * Nasceu para a A14.1: o cadastro manual recebia `CLIENTE_JA_CADASTRADO` e a tela procurava o
 * cliente por aqui. Desde a fase 1C da spec `2026-09-23-hub-sem-admin-design.md`, o próprio 409
 * leva o `clienteId` quando o CPF está no alcance de quem cadastra, e a A14 não chama mais esta
 * leitura. Ela fica porque a spec a lista entre as que passam ao Dono na fase 2; se seguir sem
 * chamador, sai com as leituras órfãs dessa fase.
 *
 * Só o administrador geral, como a A04: dizer se um CPF é cliente é informação sobre a pessoa, e o
 * corretor só enxerga a própria carteira.
 */
```

- [ ] **Step 7b: Nenhum chamador sobrou**

Run (da raiz da worktree): `git grep -n "clientes/por-cpf" -- packages/site`
Expected: nada.

- [ ] **Step 8: Tipos**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1c/packages/site && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1c/packages/api && bun run tsc
```

Expected: sem erro.

- [ ] **Step 9: Commit**

De `packages/api`:

```bash
bun x biome check --write ../site/lib/hub/api.ts ../site/lib/hub/api.test.ts ../site/lib/hub/cadastroDeCliente.ts ../site/lib/hub/cadastroDeCliente.test.ts ../site/components/hub/admin/conectadas/NovoClienteConectada.tsx src/hub/usecases/ClientePorCpf.ts
git diff | grep "^+import type {"
git add ../site/lib/hub/api.ts ../site/lib/hub/api.test.ts ../site/lib/hub/cadastroDeCliente.ts ../site/lib/hub/cadastroDeCliente.test.ts ../site/components/hub/admin/conectadas/NovoClienteConectada.tsx src/hub/usecases/ClientePorCpf.ts
git commit -m "feat(site): open the existing client from the id in the duplicate-CPF 409 instead of looking it up by CPF"
```

Expected do `grep`: nada. Confira no diff de `ClientePorCpf.ts` que o `// biome-ignore` de `LeiturasDoHub` continua na linha 1.

---

### Task 5: Gate final

- [ ] **Step 1: Tipos e lint (o que o CI roda)**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1c/packages/api && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1c/packages/site && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1c && bun run lint
git diff origin/integracao/2026-09-24 | grep "^+import type {"
```

Expected: nenhum erro. No `grep`, só tipos (`AuthenticatedUser`, `HonoEnv`), nunca um token de DI. `bun run lint` na raiz é só `biome check --diagnostic-level=error .`: não lê `.env` nem toca o banco.

- [ ] **Step 2: Testes do site**

De `packages/site` (o que o CI roda no projeto `site`):

```bash
bun test app lib
```

Expected: tudo OK.

- [ ] **Step 3: Bateria das áreas afetadas** (com a vez dada pela orquestradora)

De `packages/api`:

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/cliente src/shared/utils src/shared/http src/hub/usecases/ClientePorCpf src/hub/handlers src/lead src/jornada --sem-esperar
```

Expected: tudo OK. `src/lead` e `src/jornada` entram porque montam `CadastrarCliente` ou dependem do cliente do Hub. Qualquer falha é desta branch. A suíte inteira é o CI (verify).

- [ ] **Step 4: Não anunciar conclusão sem os três passos acima verdes.** Push e PR só quando a orquestradora pedir; a PR vai para `integracao/2026-09-24`.

---

## Self-Review

**Cobertura da spec (fase 1C):**

| Requisito | Task |
|---|---|
| Telas → Corretor: a resposta do 409 diz se o CPF é da carteira de quem cadastra | 2, 3 |
| … se for, traz o id e o cartão leva ao cliente dele | 1 (corpo), 2 (`publicDetails`), 3 (rota), 4 (site abre pelo id) |
| … se não, "CPF já cadastrado com outro corretor", sem nenhum dado | 2 (`CLIENTE_FORA_DA_CARTEIRA`, sem `publicDetails` nem `details`), 3 (corpo só com o código), 4 (texto no campo CPF) |
| Telas → Corretor: o 409 não leva mais `NovoClienteConectada` a `/hub/admin/clientes/por-cpf` | 4 (Step 6 e o `git grep` do Step 7b) |
| … sem abrir ao corretor as leituras `/hub/admin/clientes/...` | decisão 6: nenhuma rota muda de papel |
| Decisão 1: o corretor age só na própria carteira | 2 (`alcanca` com `CARTEIRA`) |
| Adotadas → Dono: "O Dono não cadastra cliente"; o cliente nasce na carteira de quem cadastrou | já vale (`corretorResponsavel`); decisão 3 (o Dono não entra em `papeis`); decisão 7 (`ADMIN_GERAL` sai na fase 2) |
| Adotadas → Consulta de crédito: o cadastro com consulta não quebra | 2 (a ordem e os schemas ficam; teste "fora da carteira antes do bureau"; o modo sem bureau coberto) |
| Testes: "A14: CPF da própria carteira devolve o id; CPF de outro corretor não devolve dado nenhum" | 2 (usecase, com e sem bureau), 3 (HTTP) |
| Fases → 1: tirar `ADMIN_GERAL` é da fase 2 | decisão 7 |

**Varredura de placeholder:** nenhum "TBD" nem "similar à Task N"; todo passo de código traz o código ou a troca exata (texto de antes e de depois). Não há migration.

**Consistência de nomes:**
- `BaseError.publicDetails` (Task 1), lido em `toHttpResponse` (Task 1) e nos testes das Tasks 2 e 3;
- `CLIENTE_FORA_DA_CARTEIRA` (Tasks 2, 3 e 4);
- `CadastrarCliente.cpfJaCadastrado(existente, ctx)` (Task 2);
- no site: `ErroDaApi.detalhes`, `detalhesDoErro`, `cpfRepetido`, `CpfRepetido` (`na-carteira` / `fora-da-carteira` / `sem-id`) e `CPF_DE_OUTRA_CARTEIRA` (Task 4).

**Nomes da base conferidos em `origin/integracao/2026-09-24`:**
- `escopoDe`, `alcanca`, `EscopoDeClientes` (`TODOS`, `CARTEIRA`, `ATRIBUIDOS`, `NENHUM`), em `cliente/objects/EscopoDeClientes.ts`;
- `ClienteRepository.findByCpf`, `insertOrFind`, `findNoEscopo`, `save`;
- `Cliente.create({ cpf, corretorId, origem })`, `Cliente.corretorId: Id | null`, `OrigemCliente = 'APP' | 'HUB'`;
- `CadastrarCliente` (papéis `[ADMIN_GERAL, CORRETOR]`, `corretorResponsavel`, `cadastrarSemConsulta`, `bureau.configurado`, `CadastrarClienteOutputSchema` com `clienteId`/`resultado`/`leadId`);
- `ClientePorCpf` (`hub_cliente_por_cpf`, `[ADMIN_GERAL]`) e a rota `/hub/admin/clientes/por-cpf` em `hub/handlers/internal.ts`;
- `toHttpResponse`, `HttpErrorResponse`, `createRouter`, `registerAll`;
- `Usuario.restore` (`id, nome, email, papel, codigoCorretor, ativo, disponivel`), `UsuarioRepository.save`;
- os registries `INSTANCE_REGISTRY` de `cliente`, `equipe`, `jornada`, `lead` e `credito`, e `BUREAU_NAO_CONFIGURADO_REGISTRY`;
- no suporte de teste: `criarCliente`, `CORRETOR_ID`, `OUTRO_CORRETOR`, `ADMIN_ID`, `semearEquipeCompleta`, `tryCatchAsync`;
- `ListarEquipe` (`[ADMIN_GERAL]`);
- no site: `ErroDaApi`, `codigoDoErro`, `chamarApi`, `ExigePapel`, `ErroDoCampo`, `EstadoDoCadastro`, e as páginas `clientes/novo`, `clientes/[id]` (as duas `['ADMIN_GERAL']`) e `clientes/[id]/documentos` (`['CORRETOR']`).

## Pontos em aberto (para a orquestradora)

1. **A entrada do corretor na A14 não é ligada nesta fase** (decisão 8). O brief pedia a fiação mínima das entradas do admin e do corretor. A do corretor não fecha sem tela:
   - `GET /equipe` é só do admin;
   - o formulário tem o seletor, que a A14 do corretor não tem;
   - o cartão da A14.1 sai de uma leitura do admin;
   - o corretor não tem página de detalhe do cliente no site. `/dwhub/clientes/:id` é `['ADMIN_GERAL']`, e as linhas da B04 já caem em sem-permissão.

   Proposta: tudo isso entra na task da A14 (86e3cugk4), depois do pen. A API desta fase já responde certo ao corretor, e o 409 dele já traz o id.
2. **Para onde "Abrir cliente" leva o corretor, e de onde sai o cartão dele na A14.1.**
   - O destino: a única página por cliente que ele tem hoje é a B09 (`/dwhub/clientes/:id/documentos`).
   - O cartão: se o pen desenhar nome, etapa e interesses, precisa de uma leitura com alcance de carteira (uma `GET /hub/corretor/clientes/:id` nova, por exemplo), que não existe.

   Os dois dependem do desenho. Decidir com a 86e3cugk4.
3. **`ClientePorCpf` fica sem chamador depois desta fase.** A spec o lista entre as leituras que passam ao Dono (`[DONO]`) na fase 2, mas também diz que o Dono não cadastra cliente. Esta fase só atualiza o comentário. Manter ou remover é da fase 2 ("remoção das telas e leituras órfãs").
4. **Cliente sem corretor responde "CPF já cadastrado com outro corretor".** O texto é inexato para o cliente do app sem código de corretor, que não é de ninguém. Com a decisão 5 da spec ("Cliente sempre tem corretor"), a fase 2 elimina o caso. Se o P.O. quiser que o corretor possa assumir esse cliente ao cadastrar o CPF, é regra nova, com distribuição e auditoria, e não cabe na 1C.

## Fora do escopo

- **A14 do corretor no site (86e3cugk4):** a página aberta ao corretor, sem seletor, e o estado "CPF já cadastrado com outro corretor" desenhado no pen. Entram também o cartão e o destino do corretor (pontos em aberto 1 e 2) e a caixa de consentimento (`CampoDeConfirmacao`, que nunca foi commitado). Fecha com `bun fidelity --group corretor`.
- **1D:** `AvancarEtapa.peloFinanciamento` aceitando o corretor, `AbrirProcessoCaixa`/`RegistrarContratoAssinado` com o corretor, e "documentação anexada".
- **1E:** as telas da fase 1 depois do pen (diálogos da B08, WhatsApp, as listas da 1B).
- **Fase 2:**
  - tirar `ADMIN_GERAL` de `CadastrarCliente.papeis`;
  - o caso `DONO` em `escopoDe`;
  - decidir o destino de `ClientePorCpf`;
  - a A14 do admin sair com as telas do admin.
