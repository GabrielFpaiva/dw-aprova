# Hub sem admin · fase 1B Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o documento que o cliente manda pelo app antes de haver negociação (onboarding) passa a ser revisado pelo correspondente da negociação ativa do cliente, e não mais só pelo admin. O pedido de correção do correspondente ao corretor avisa o corretor e vira tarefa dele. A tarefa fecha quando o corretor reanexa.

**Architecture:** tudo acontece dentro dos módulos que já existem, sem módulo novo.
- `documento/objects/AcessoAoDocumento` ganha o correspondente da negociação ativa do cliente, lido só para documento sem negociação.
- As duas filas de `DocumentoRepository` passam a receber um recorte com dois ramos: negociações **e** clientes do onboarding.
  - A fila de revisão (`findPorSituacao`) recorta pelo correspondente.
  - A fila de correções (`findDevolvidosEmAberto`, que substitui `findDevolvidosDasNegociacoes`) recorta pelo corretor e ignora o devolvido que já foi reanexado.
- `NegociacaoRepository` ganha a lista de clientes com negociação ativa de um corretor ou correspondente, que alimenta o ramo do onboarding.
- As leituras do corretor no Hub (B01, B07, B08) seguem a mesma regra de "devolvido em aberto".
- Duas regras de notificação mudam: o documento do onboarding avisa o correspondente, e a devolução avisa o corretor.
- O "pedido de correção" é o que a C03 já chama de "Solicitar correção": `DevolverDocumento`, com o motivo que o pen desenhou.

**Tech Stack:** Bun, Hono, Drizzle, tsyringe-neo, zod 4, Postgres (schema próprio no Railway via `.env.test.local`). Não há migration nesta fase, e nada muda no site.

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md`. As partes que valem aqui:
- Decisões 3, 4 e 6.
- "O que muda no domínio" → Documento.
- Telas → Correspondente e o item "O corretor vê o pedido de correção do correspondente junto do documento".
- Fases → 1, lista 1A–1E.
- Testes → "Documento do onboarding de cliente com negociação atribuída aparece na fila do correspondente".

**Base de código:** `origin/integracao/2026-09-24` (`63d4463`, com o #64 dentro). Todos os nomes deste plano foram conferidos nessa base. A 1A (`feat/hub-sem-admin-fase-1a`) ainda não está nela. As duas fases se cruzam só em `shared/notificacao/regras.ts` e `derivar.test.ts`, onde cada uma acrescenta regras. No rebase, mantenha os dois lados.

## O pedido de correção, como o pen o desenhou

Os nós, lidos no `design/dw-hub.pen` (o da worktree do titular é igual ao da integração nestes nós):

| Tela | Nó | O que mostra |
|---|---|---|
| C03 · documento em revisão (`RB0YL`) | painel Decisão `thwrM` | "Aprovar documento", "Solicitar correção" (`k4QXCU`) e o campo `A56FF6`: **"Motivo da correção (vira tarefa para o corretor)"**; subtítulo do painel: "O corretor é avisado na hora" |
| B08 · negociação do corretor (`P8i5D`) | painel `ux82k` "Pendência com você" | "Criada por Rodrigo Caldas há 1 dia", o motivo, e "Anexar documento" |
| B09 · documentos do cliente (`UpAcZ`) | linha `H6sAK` | "Devolvido: ilegível · peça um novo ao cliente", selo "Corrigir", ação "Anexar" |

O botão "Solicitar correção" da C03 já chama `POST /documentos/:id/devolver` (`DocumentoConectada.tsx:80-86`) com o motivo do campo. Esse é o campo que a decisão 4 menciona. O código para desenhar a C03 já está pronto; o que falta está do lado do domínio:

1. **Ninguém é avisado.** `devolver_documento` não está em `REGRAS_POR_ACAO` (`shared/notificacao/regras.ts:330`). A C03 promete "o corretor é avisado na hora" e não cumpre.
2. **A tarefa não fecha.** `DEVOLVIDO` é terminal e o reenvio nasce como documento novo (`Documento.ts`, `TRANSICOES`). Três leituras mostram todo `DEVOLVIDO` sem olhar se já chegou um sucessor:
   - a fila de correções (`findDevolvidosDasNegociacoes`);
   - a "Pendência com você" da B08 (`DrizzleLeiturasDoCorretor.ts:585-590`);
   - a fila da B01 (`:94-100`) e o estado "Documentos" da B07 (`:280-282`).

   Depois de o corretor reanexar, a pendência fica lá para sempre.
3. **O documento do onboarding não chega a ninguém.**
   - O correspondente não o alcança (`AcessoAoDocumento.ts:79`).
   - A fila não o seleciona (`DrizzleDocumentoRepository.ts:114`).
   - O aviso de "documento para revisar" dele vai ao admin (`regras.ts:102-121`).
   - Devolvido, ele também não entra na fila de correções do corretor.
4. **"Em qualquer etapa".** Hoje só se devolve documento em `AGUARDANDO_REVISAO`. Um documento que o correspondente já aprovou e que a Caixa depois recusa não tem como voltar ao corretor. Ver a decisão 4 abaixo.

## Global Constraints

- Domínio em português, infraestrutura em inglês. Texto ao usuário em português.
- Teste antes da implementação em entidade e usecase.
- Todo import de token de DI leva, na linha de cima, `// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes`. Sem ele, o `biome check --write` troca o import por `import type` e a injeção quebra em runtime com `TypeInfo not known for "Object"`.
- Rode `biome check --write` **só nos arquivos que a task tocou**. Depois de cada `--write`, rode `git diff | grep "^+import type {"` e confira que nenhum token de DI apareceu.
- **`ListarParaRevisao.ts` tem um `biome-ignore` solto na linha 1**, acima de uma linha em branco. Não o "arrume": os imports de token do arquivo já têm o deles, nas linhas 4 e 6.
- **Sem migration.** Esta fase não muda schema nem enum: o aviso da correção usa o tipo `PENDENCIA_DO_CORRESPONDENTE`, que já existe (decisão 5 abaixo).
- Nenhum teste usa `.rejects`/`.resolves`. Nos arquivos que já usam `tryCatchAsync` (`Leituras.test.ts`, `Revisao.test.ts`), siga com ele; nos outros, use `erroDe()` de `@test/support/erro`.
- Os testes rodam de dentro de `packages/api`, pela bateria: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtro...>`. Nunca `bun test` puro, nunca `bun run test` na raiz (o `.env` da raiz aponta para o banco remoto).
- Commits em inglês, conventional, **sem** `Co-Authored-By`. Commite ao fim de cada task, como o passo manda.

## Decisões deste plano (revisar antes de executar)

1. **O correspondente alcança o documento do onboarding pela negociação *ativa* do cliente.** Não vale qualquer negociação que ele já teve com o cliente.
   - É o mesmo recorte de `EscopoDeClientes` (`ATRIBUIDOS`, `DrizzleClienteRepository.ts:79-96`): o correspondente alcança o cliente pelas negociações ativas atribuídas a ele.
   - Com o documento de negociação nada muda: vale o correspondente daquela negociação, mesmo depois de encerrada (`AcessoAoDocumento.ts:79`).
   - Consequência: cancelada ou entregue a negociação, o correspondente deixa de alcançar o documento do onboarding.
2. **A fila de revisão e a de correções recebem um recorte de dois ramos** (`RecorteDeDocumentos`). Os documentos das negociações listadas entram como hoje. Os sem negociação entram pelo cliente, se ele estiver na lista.
   - A lista de clientes vem de `NegociacaoRepository.findClienteIdsComNegociacaoAtiva`. Como `findIdsDoCorretor`, ela é um filtro de fila e não pagina.
   - O repositório de documento continua sem conhecer a tabela de negociação (nota em `ListarDevolvidosDoCorretor.ts:28-31`).
3. **"Devolvido em aberto" = nenhum documento do mesmo cliente e do mesmo tipo chegou depois dele.**
   - "Chegou" quer dizer `AGUARDANDO_REVISAO`, `APROVADO` ou `DEVOLVIDO`. `ENVIANDO` e `ABANDONADO` não fecham, porque o arquivo ainda não chegou.
   - A comparação é por cliente e tipo, não pelo par (cliente, tipo, negociação). O devolvido do onboarding volta anexado **na negociação**: o corretor só anexa por `IniciarAnexo`, que exige `negociacaoId`.
   - A mesma regra vale no repositório e nas três leituras SQL do corretor.
4. **"Em qualquer etapa" (decisão 4 da spec) = o correspondente pode pedir correção também de um documento que já aprovou.**
   - Nenhuma etapa do processo trava a devolução: isso já é verdade hoje, porque `DevolverDocumento` não olha o processo.
   - O que falta é o documento `APROVADO`. Ele ganha uma ação própria, `PedirCorrecaoDeDocumento` (`POST /documentos/:id/pedir-correcao`), com o mesmo efeito e o mesmo aviso da devolução.
   - `devolver` **não** passa a aceitar `APROVADO`: a revisão continua excludente, como `Decisoes.corrida.test.ts` afirma (ver a Task 8).
   - O índice `documento_tipo_vivo_unico` conta `APROVADO` como vivo e `DEVOLVIDO` não (migration `0019`), então a correção libera o reenvio.
   - **Esta é a leitura mais aberta do plano** (ponto em aberto 1). Se o P.O. disser que "qualquer etapa" é só a do processo, pule a Task 8 inteira: é a última, e nenhuma outra depende dela.
5. **O aviso da correção usa `PENDENCIA_DO_CORRESPONDENTE`.** O tipo já existe e já significa "tarefa do corretor que veio do correspondente": é o que `retornoDaCaixa` usa para a exigência (`regras.ts:139-146`).
   - Evita uma migration de enum e mais uma linha na G04. Quem desliga o e-mail desse tipo desliga os dois avisos juntos.
   - A G04 escreve esse tipo como "A Caixa pediu correção e a tarefa é sua" (pen `ANxCt`). O texto fica estreito para a correção de documento e vai para o pen na 1E (ponto em aberto 2).
6. **Quem recebe o aviso da correção:**
   - documento de negociação: o corretor dela;
   - documento do onboarding: o corretor da carteira do cliente;
   - corretor inativo: os administradores (`responsavelOuAdministradores`), como toda regra de `regras.ts`.
7. **`ADMIN_GERAL` continua em `AprovarDocumento`, `DevolverDocumento` e `ListarParaRevisao` nesta fase.** A spec, em "Fases → 1", manda tirar o admin só na fase 2, junto com o `DONO`. E até a 1D ("documentação anexada" atribui o correspondente), um cliente sem negociação ativa com correspondente só tem o admin para revisar o documento do onboarding.
8. **As leituras do correspondente no Hub (C02/C03) não mudam nesta fase.** Elas já mostram o documento do onboarding, por um recorte mais largo: qualquer negociação do cliente com ele (`DrizzleLeiturasDoCorrespondente.ts:285-288, 357-366`). Alinhar as duas regras fica como ponto em aberto 3.

## File Structure

Criado só um, e só se a Task 8 entrar: `packages/api/src/documento/usecases/PedirCorrecaoDeDocumento.ts`.

| Arquivo | O quê |
|---|---|
| `packages/api/src/documento/objects/AcessoAoDocumento.ts` | `correspondenteDoClienteId` no contexto; `doCorrespondente` |
| `packages/api/src/documento/objects/AcessoAoDocumento.test.ts` | os casos do onboarding |
| `packages/api/src/documento/usecases/carregarNoAlcance.ts` | `contextoDoDocumento` lê a negociação ativa do cliente quando o documento não tem negociação |
| `packages/api/src/documento/usecases/IniciarAnexo.ts` | o campo novo, nulo (sempre há negociação) |
| `packages/api/src/documento/repositories/ConcessoesDeAcessoAoDocumento.ts` | o campo novo, nulo |
| `packages/api/src/negociacao/repositories/NegociacaoRepository.ts` | `DonoDeNegociacoes`, `findClienteIdsComNegociacaoAtiva` |
| `packages/api/src/negociacao/repositories/DrizzleNegociacaoRepository.ts` | implementação |
| `packages/api/src/negociacao/repositories/MockNegociacaoRepository.ts` | implementação |
| `packages/api/src/negociacao/repositories/NegociacaoRepository.test.ts` | Drizzle e Mock |
| `packages/api/src/documento/repositories/DocumentoRepository.ts` | `RecorteDeDocumentos`; `findPorSituacao` com recorte; `findDevolvidosEmAberto` no lugar de `findDevolvidosDasNegociacoes` |
| `packages/api/src/documento/repositories/DrizzleDocumentoRepository.ts` | implementação |
| `packages/api/src/documento/repositories/MockDocumentoRepository.ts` | implementação |
| `packages/api/src/documento/repositories/DocumentoRepository.test.ts` | contrato das duas filas |
| `packages/api/src/documento/usecases/ListarParaRevisao.ts` | recorte do correspondente com o onboarding |
| `packages/api/src/documento/usecases/ListarDevolvidosDoCorretor.ts` | recorte do corretor com o onboarding; só em aberto |
| `packages/api/src/documento/usecases/Leituras.test.ts` | alcance, fila de revisão e fila de correções com o onboarding |
| `packages/api/src/documento/entities/Documento.ts` | `pedirCorrecao` (Task 8) |
| `packages/api/src/documento/entities/Documento.test.ts` | idem |
| `packages/api/src/documento/usecases/index.ts`, `documento/registry.ts`, `documento/handlers/internal.ts` | `PedirCorrecaoDeDocumento` e a rota (Task 8) |
| `packages/api/src/shared/auditoria/acoes.ts` | `pedir_correcao_de_documento` (Task 8) |
| `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx` | rótulo da ação nova (Task 8) |
| `packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts` | "devolvido em aberto" na B01, na B07 e na B08, com o onboarding |
| `packages/api/src/hub/usecases/NegociacaoDoCorretor.test.ts` | pendência fecha no reenvio; pendência do onboarding |
| `packages/api/src/hub/usecases/VisaoGeralCorretor.test.ts` | a fila da B01 larga o reanexado |
| `packages/api/src/shared/notificacao/regras.ts` | `documentoParaRevisar` com o onboarding; `documentoDevolvido` |
| `packages/api/src/shared/notificacao/derivar.test.ts` | as duas regras |

---

### Task 0: Worktree e schema de teste

**Files:** nenhum arquivo versionado.

- [ ] **Step 1: Criar a worktree a partir da integração**

```bash
git -C C:/Users/detup/Desktop/dw-aprova fetch -q origin
git -C C:/Users/detup/Desktop/dw-aprova worktree add C:/Users/detup/Desktop/dw-aprova-fase-1b -b feat/hub-sem-admin-fase-1b origin/integracao/2026-09-24
cd C:/Users/detup/Desktop/dw-aprova-fase-1b && bun install
```

- [ ] **Step 2: Schema próprio para esta branch**

Copie `packages/api/.env.test.local` de outra worktree para `C:/Users/detup/Desktop/dw-aprova-fase-1b/packages/api/.env.test.local` e troque **só** o `search_path` por `dw_aprova_fase_1b`. Duas baterias no mesmo schema truncam uma à outra. Depois, de dentro de `packages/api`:

```bash
bun --env-file=.env.test.local scripts/migrar-no-schema.ts < /dev/null
```

Expected: termina com `schema "dw_aprova_fase_1b" em dia`.

- [ ] **Step 3: Linha de base** (só com a vez da bateria dada pela orquestradora)

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento src/negociacao/repositories src/hub/usecases/NegociacaoDoCorretor src/hub/usecases/VisaoGeralCorretor src/shared/notificacao --timeout-arquivo 180
```

Expected: tudo OK, menos `ConfirmarAnexo.corrida.test.ts`, que falha no Railway com `FALHA_NO_ARMAZENAMENTO` (não há Storage; o CI cobre). Qualquer outra falha aqui não vem desta branch: pare e reporte.

---

### Task 1: O correspondente alcança o documento do onboarding

Primeiro a regra, depois quem monta o contexto. Os testes de usecase provam de ponta a ponta: aprovar, devolver e ler.

**Files:**
- Modify: `packages/api/src/documento/objects/AcessoAoDocumento.ts`
- Modify: `packages/api/src/documento/objects/AcessoAoDocumento.test.ts`
- Modify: `packages/api/src/documento/usecases/carregarNoAlcance.ts`
- Modify: `packages/api/src/documento/usecases/IniciarAnexo.ts`
- Modify: `packages/api/src/documento/repositories/ConcessoesDeAcessoAoDocumento.ts`
- Modify: `packages/api/src/documento/usecases/Leituras.test.ts`

- [ ] **Step 1: Testes da regra**

Em `AcessoAoDocumento.test.ts`:

1. Acrescente a constante junto das outras:

```ts
const OUTRO_CORRESPONDENTE = '5f8a2b61-9d3c-4e7a-8b15-6c2d4e9f1a37'
```

2. Em `contexto()`, acrescente o campo novo **depois** de `corretorDaCarteiraId`:

```ts
	corretorDaCarteiraId: CORRETOR,
	correspondenteDoClienteId: null,
	temConcessaoViva: false,
```

3. Acrescente, no fim do `describe`:

```ts
	/**
	 * Documento do onboarding: não tem negociação a comparar. Revisa quem está com a negociação
	 * **ativa** do cliente — o mesmo recorte de `EscopoDeClientes` (`ATRIBUIDOS`). Fase 1B da spec
	 * `2026-09-23-hub-sem-admin-design.md`: sem isto o documento que o cliente mandou pelo app não
	 * chega a correspondente nenhum.
	 */
	it('sem negociação, o correspondente alcança se está com a negociação ativa do cliente', () => {
		const correspondente = como(CORRESPONDENTE, Papel.CORRESPONDENTE)
		const semNegociacao = (correspondenteDoClienteId: string | null) =>
			contexto({ corretorDaNegociacaoId: null, correspondenteDaNegociacaoId: null, correspondenteDoClienteId })

		expect(alcanca(correspondente, semNegociacao(CORRESPONDENTE), AGORA)).toEqual({
			alcanca: true,
			porque: 'ATRIBUIDO',
		})
		expect(alcanca(correspondente, semNegociacao(OUTRO_CORRESPONDENTE), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
		expect(alcanca(correspondente, semNegociacao(null), AGORA)).toEqual({
			alcanca: false,
			porque: 'FORA_DE_ESCOPO',
		})
	})

	/**
	 * Documento de negociação continua regido pela negociação dele. Ser o correspondente da ativa não
	 * abre o documento de uma negociação antiga, que foi de outro.
	 */
	it('com negociação, vale o correspondente dela, não o da negociação ativa do cliente', () => {
		const r = alcanca(
			como(CORRESPONDENTE, Papel.CORRESPONDENTE),
			contexto({ correspondenteDaNegociacaoId: OUTRO_CORRESPONDENTE, correspondenteDoClienteId: CORRESPONDENTE }),
			AGORA,
		)
		expect(r).toEqual({ alcanca: false, porque: 'FORA_DE_ESCOPO' })
	})
```

- [ ] **Step 2: Testes de usecase**

Em `Leituras.test.ts`:

1. Acrescente a constante e o contexto:

```ts
const OUTRO_CORRESPONDENTE = '5f8a2b61-9d3c-4e7a-8b15-6c2d4e9f1a37'
```

```ts
const outroCorrespondente = {
	usuario: { id: OUTRO_CORRESPONDENTE, email: 'outro-correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
```

2. Dentro do `describe` principal, depois de `listarDevolvidos`, acrescente o helper:

```ts
	/**
	 * O documento que o cliente mandou pelo app antes de haver negociação: `negociacaoId` nulo, sem
	 * quem anexou. Direto no repositório, porque `EnviarDocumentoDoOnboarding` pede a jornada.
	 */
	const doOnboarding = async (tipo = TipoDocumento.RG_CPF) => {
		const documento = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: null,
			tipo,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1_000,
			anexadoPor: null,
			tentativa: 1,
		})
		documento.confirmarEnvio()
		await documentos.save(documento)
		return documento.id.value
	}

	const encerrarANegociacao = async () => {
		const negociacao = await negociacoes.findById(negociacaoId)
		negociacao?.cancelar('cliente desistiu', 30)
		if (negociacao) await negociacoes.save(negociacao)
	}
```

3. No fim do `describe` principal, acrescente o bloco:

```ts
	describe('documento do onboarding — fase 1B', () => {
		it('o correspondente da negociação ativa do cliente lê, aprova e devolve', async () => {
			const lido = await doOnboarding(TipoDocumento.RG_CPF)
			const aprovado = await doOnboarding(TipoDocumento.COMPROVANTE_RENDA)
			const devolvido = await doOnboarding(TipoDocumento.COMPROVANTE_RESIDENCIA)

			expect((await obter(lido)).id).toBe(lido)
			expect((await aprovar(aprovado)).situacao).toBe(SituacaoDocumento.APROVADO)
			expect((await devolver(devolvido, 'ilegível')).situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		})

		it('outro correspondente não alcança — responde como se não existisse', async () => {
			const id = await doOnboarding()

			const { error } = await tryCatchAsync(() => aprovar(id, outroCorrespondente))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})

		it('com a negociação encerrada, o correspondente deixa de alcançar', async () => {
			const id = await doOnboarding()
			await encerrarANegociacao()

			const { error } = await tryCatchAsync(() => aprovar(id))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})
	})
```

`obter` chama o `ObterDocumento`, cujo output é o `DocumentoResumoSchema` e, portanto, tem `id`.

- [ ] **Step 3: Rodar e ver falhar**

Run (de `packages/api`): `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/objects/AcessoAoDocumento src/documento/usecases/Leituras`
Expected: FALHOU. Os dois `it` novos de `AcessoAoDocumento` falham, e o `tsc` também acusa: `correspondenteDoClienteId` não existe em `ContextoDoDocumento`. Em `Leituras`, o primeiro caso do bloco novo falha com `DOCUMENTO_NAO_ENCONTRADO`.

- [ ] **Step 4: A regra**

Em `AcessoAoDocumento.ts`, acrescente o campo a `ContextoDoDocumento`, logo depois de `corretorDaCarteiraId`:

```ts
	/** Dono da carteira do cliente hoje. É o que rege o documento sem negociação. */
	corretorDaCarteiraId: string | null
	/**
	 * O correspondente da negociação **ativa** do cliente. Só é lido para documento sem negociação
	 * (onboarding), e vale o mesmo recorte de `EscopoDeClientes` (`ATRIBUIDOS`): o correspondente
	 * alcança o cliente pelas negociações ativas atribuídas a ele. Nulo quando o documento tem
	 * negociação, quando o cliente não tem negociação ativa ou quando ela ainda está sem correspondente.
	 */
	correspondenteDoClienteId: string | null
```

No `switch`, troque o caso do correspondente:

```ts
		case Papel.CORRESPONDENTE:
			return doCorrespondente(usuario, contexto)
```

E, logo depois de `doCorretor`, acrescente:

```ts
function doCorrespondente(usuario: AuthenticatedUser, contexto: ContextoDoDocumento): MotivoDeAcesso {
	/**
	 * Sem negociação, o documento é do onboarding: revisa quem está com a negociação ativa do
	 * cliente. Antes de existir correspondente, ele espera — é a sinalização "documentação
	 * anexada" (fase 1D) que entrega a leva.
	 */
	if (contexto.corretorDaNegociacaoId === null) {
		return usuario.id === contexto.correspondenteDoClienteId ? SIM('ATRIBUIDO') : NAO('FORA_DE_ESCOPO')
	}

	return usuario.id === contexto.correspondenteDaNegociacaoId ? SIM('ATRIBUIDO') : NAO('FORA_DE_ESCOPO')
}
```

"Sem negociação" é `corretorDaNegociacaoId === null`, a mesma pergunta que `doCorretor` faz: `Negociacao.corretorId` não é nulável, então a nulidade vem só da ausência da negociação.

- [ ] **Step 5: Quem monta o contexto**

Em `carregarNoAlcance.ts`, `contextoDoDocumento` passa a ser:

```ts
export async function contextoDoDocumento(
	negociacoes: NegociacaoRepository,
	acessos: AcessoDocumentoRepository,
	documento: Documento,
	corretorDaCarteiraId: string | null,
	usuarioId: string,
	tx?: Transaction,
): Promise<ContextoDoDocumento> {
	const negociacao = documento.negociacaoId
		? await negociacoes.findById(documento.negociacaoId.value, tx)
		: null

	/**
	 * Sem negociação, quem revisa é o correspondente da negociação ativa do cliente (fase 1B). Só
	 * se pergunta nesse caso: com negociação, vale o correspondente dela, e a leitura a mais seria
	 * desperdício em toda abertura de documento.
	 */
	const ativaDoCliente = documento.negociacaoId
		? null
		: await negociacoes.findAtivaDoCliente(documento.clienteId.value, tx)

	const temConcessaoViva = negociacao
		? await acessos.temConcessaoViva(negociacao.id.value, usuarioId, new Date(), tx)
		: false

	return {
		clienteId: documento.clienteId.value,
		acessoDoCorretorAte: negociacao?.acessoCorretorAte ?? null,
		corretorDaNegociacaoId: negociacao?.corretorId.value ?? null,
		correspondenteDaNegociacaoId: negociacao?.correspondenteId?.value ?? null,
		corretorDaCarteiraId,
		correspondenteDoClienteId: ativaDoCliente?.correspondenteId?.value ?? null,
		temConcessaoViva,
	}
}
```

Os outros dois lugares que montam o contexto à mão ganham o campo, nulo.

Em `IniciarAnexo.ts`, no objeto `contexto`, depois de `corretorDaCarteiraId`:

```ts
				corretorDaCarteiraId: cliente?.corretorId?.value ?? null,
				// Anexar parte sempre de uma negociação: o do onboarding não se aplica.
				correspondenteDoClienteId: null,
```

Em `ConcessoesDeAcessoAoDocumento.ts`, no objeto passado a `alcanca`, depois de `corretorDaCarteiraId: null,`:

```ts
				corretorDaCarteiraId: null,
				correspondenteDoClienteId: null,
```

- [ ] **Step 6: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/objects src/documento/usecases/Leituras src/documento/usecases/Revisao src/documento/usecases/Anexo src/documento/usecases/PedirLiberacaoDeAcesso`
Expected: tudo OK.

- [ ] **Step 7: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/documento/objects/AcessoAoDocumento.ts packages/api/src/documento/objects/AcessoAoDocumento.test.ts packages/api/src/documento/usecases/carregarNoAlcance.ts packages/api/src/documento/usecases/IniciarAnexo.ts packages/api/src/documento/repositories/ConcessoesDeAcessoAoDocumento.ts packages/api/src/documento/usecases/Leituras.test.ts
git diff | grep "^+import type {"   # nada de token de DI aqui
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/documento
git commit -m "feat(documento): let the correspondent reach onboarding documents of an active negotiation"
```

---

### Task 2: Os clientes com negociação ativa de um corretor ou correspondente

É o filtro que as duas filas usam para o ramo do onboarding.

**Files:**
- Modify: `packages/api/src/negociacao/repositories/NegociacaoRepository.ts`
- Modify: `packages/api/src/negociacao/repositories/DrizzleNegociacaoRepository.ts`
- Modify: `packages/api/src/negociacao/repositories/MockNegociacaoRepository.ts`
- Modify: `packages/api/src/negociacao/repositories/NegociacaoRepository.test.ts`

- [ ] **Step 1: Testes**

Em `NegociacaoRepository.test.ts`:

1. Troque `semearCorretores` por `semearEquipeCompleta`, no import de `@test/support` e no `beforeEach`. É um superconjunto que também semeia o correspondente, exigido pela FK de `negociacao.correspondente_id`. Acrescente `CORRESPONDENTE_ID` ao mesmo import.

2. Dentro do `describe('NegociacaoRepository', ...)`, depois do teste de `findIdsDoCorretor`, acrescente:

```ts
	/**
	 * O ramo do onboarding das filas de documento (fase 1B): o documento sem negociação entra pelo
	 * cliente, e o cliente conta só enquanto a negociação dele com aquela pessoa está ativa — o mesmo
	 * recorte de `EscopoDeClientes` (`ATRIBUIDOS`).
	 */
	it('lista os clientes com negociação ativa do corretor e do correspondente, e não os da encerrada', async () => {
		const outroCliente = await semearCliente(randomUUID(), '15350946056')

		const ativa = Negociacao.criar({
			clienteId: CLIENTE_ID,
			unidadeId: UNIDADE_A,
			corretorId: CORRETOR_ID,
			interesseId: await comInteresse(UNIDADE_A),
			correspondenteId: CORRESPONDENTE_ID,
		})
		await repository.save(ativa)

		const encerrada = Negociacao.criar({
			clienteId: outroCliente,
			unidadeId: UNIDADE_B,
			corretorId: CORRETOR_ID,
			interesseId: await comInteresse(UNIDADE_B, outroCliente),
			correspondenteId: CORRESPONDENTE_ID,
		})
		await repository.save(encerrada)
		encerrada.cancelar('cliente desistiu', 30)
		await repository.save(encerrada)

		expect(await repository.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID })).toEqual([
			CLIENTE_ID,
		])
		expect(
			await repository.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRESPONDENTE', correspondenteId: CORRESPONDENTE_ID }),
		).toEqual([CLIENTE_ID])
		expect(await repository.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRETOR', corretorId: OUTRO_CORRETOR })).toEqual(
			[],
		)
	})
```

3. No fim do arquivo, acrescente o mesmo contrato contra o Mock:

```ts
describe('MockNegociacaoRepository · findClienteIdsComNegociacaoAtiva', () => {
	it('conta só a ativa, pelo corretor ou pelo correspondente', async () => {
		const repo = new MockNegociacaoRepository()
		const cliente = randomUUID()
		const ativa = Negociacao.criar({
			clienteId: cliente,
			unidadeId: randomUUID(),
			corretorId: CORRETOR_ID,
			interesseId: randomUUID(),
			correspondenteId: CORRESPONDENTE_ID,
		})
		const encerrada = Negociacao.criar({
			clienteId: randomUUID(),
			unidadeId: randomUUID(),
			corretorId: CORRETOR_ID,
			interesseId: randomUUID(),
			correspondenteId: CORRESPONDENTE_ID,
		})
		encerrada.cancelar('cliente desistiu', 30)
		await repo.save(ativa)
		await repo.save(encerrada)

		expect(await repo.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRETOR', corretorId: CORRETOR_ID })).toEqual([cliente])
		expect(
			await repo.findClienteIdsComNegociacaoAtiva({ tipo: 'DO_CORRESPONDENTE', correspondenteId: CORRESPONDENTE_ID }),
		).toEqual([cliente])
	})
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/repositories`
Expected: FALHOU — `findClienteIdsComNegociacaoAtiva is not a function`.

- [ ] **Step 3: Contrato**

Em `NegociacaoRepository.ts`:

1. Troque o import de tipo de `@negociacao/objects` por:

```ts
import type { EscopoDeNegociacoes } from '@negociacao/objects'
```

(Ele já existe; confira que continua como está.)

2. Acrescente, antes da classe:

```ts
/** De quem são as negociações: o corretor ou o correspondente delas. */
export type DonoDeNegociacoes = Extract<EscopoDeNegociacoes, { tipo: 'DO_CORRETOR' | 'DO_CORRESPONDENTE' }>
```

3. Acrescente, depois de `findIdsDoCorrespondente`:

```ts
	/**
	 * Os clientes com negociação **ativa** do corretor ou do correspondente, sem paginação — como
	 * `findIdsDoCorretor`, é o filtro de uma fila, não a fila. Existe para o documento do
	 * onboarding (sem negociação) entrar na fila de revisão do correspondente e na de correções do
	 * corretor: sem negociação a comparar, o recorte é pelo cliente. Ativa, e não "qualquer uma",
	 * pelo mesmo motivo de `EscopoDeClientes` (`ATRIBUIDOS`): acabada a venda, quem trabalhou nela
	 * não segue com o cliente. O índice único de negociação ativa por cliente garante que não há
	 * repetição.
	 */
	abstract findClienteIdsComNegociacaoAtiva(dono: DonoDeNegociacoes, tx?: Transaction): Promise<string[]>
```

- [ ] **Step 4: Drizzle**

Em `DrizzleNegociacaoRepository.ts`:

1. No import de `./NegociacaoRepository`, traga o tipo:

```ts
import { type DonoDeNegociacoes, NegociacaoRepository } from './NegociacaoRepository'
```

2. Depois de `findIdsDoCorrespondente`, acrescente:

```ts
	async findClienteIdsComNegociacaoAtiva(dono: DonoDeNegociacoes, tx?: Transaction): Promise<string[]> {
		const conn = tx ?? db
		const rows = await conn
			.select({ clienteId: negociacaoTable.clienteId })
			.from(negociacaoTable)
			.where(
				and(
					dono.tipo === 'DO_CORRETOR'
						? eq(negociacaoTable.corretorId, dono.corretorId)
						: eq(negociacaoTable.correspondenteId, dono.correspondenteId),
					notInArray(negociacaoTable.etapa, TERMINAIS),
				),
			)

		return rows.map(row => row.clienteId)
	}
```

`and`, `eq` e `notInArray` já estão importados de `drizzle-orm`. `TERMINAIS` é a constante do topo do arquivo.

- [ ] **Step 5: Mock**

Em `MockNegociacaoRepository.ts`:

1. Traga o tipo junto do import de `./NegociacaoRepository`:

```ts
import { type DonoDeNegociacoes, NegociacaoRepository } from './NegociacaoRepository'
```

2. Depois de `findIdsDoCorrespondente`, acrescente:

```ts
	async findClienteIdsComNegociacaoAtiva(dono: DonoDeNegociacoes): Promise<string[]> {
		return [...this.registros.values()]
			.filter(
				n =>
					n.estaAtiva &&
					(dono.tipo === 'DO_CORRETOR'
						? n.corretorId.value === dono.corretorId
						: n.correspondenteId?.value === dono.correspondenteId),
			)
			.map(n => n.clienteId.value)
	}
```

- [ ] **Step 6: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/negociacao/repositories`
Expected: tudo OK.

- [ ] **Step 7: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/negociacao/repositories
git diff | grep "^+import type {"
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/negociacao/repositories
git commit -m "feat(negociacao): list the clients with an active negotiation of a broker or correspondent"
```

---

### Task 3: A fila de revisão do correspondente inclui o onboarding

**Files:**
- Modify: `packages/api/src/documento/repositories/DocumentoRepository.ts`
- Modify: `packages/api/src/documento/repositories/DrizzleDocumentoRepository.ts`
- Modify: `packages/api/src/documento/repositories/MockDocumentoRepository.ts`
- Modify: `packages/api/src/documento/repositories/DocumentoRepository.test.ts`
- Modify: `packages/api/src/documento/usecases/ListarParaRevisao.ts`
- Modify: `packages/api/src/documento/usecases/Leituras.test.ts`

- [ ] **Step 1: Teste de contrato**

Em `DocumentoRepository.test.ts`:

1. Acrescente ao import de `@test/support` o `PAGINA_INTEIRA`, e ao import de `./DocumentoRepository` o tipo `RecorteDeDocumentos`:

```ts
import type { DocumentoRepository, RecorteDeDocumentos } from './DocumentoRepository'
```

2. Acrescente a constante:

```ts
const OUTRO_CLIENTE = '6d1e9f42-8a3b-4c75-9e20-5b7a3d1f8c46'
```

3. Na chamada `contrato('Drizzle', ...)`, acrescente ao `preparar`, depois de `semearCliente()`:

```ts
		await semearCliente(OUTRO_CLIENTE, '15350946056')
```

4. Dentro de `contrato`, acrescente:

```ts
		it('a fila de revisão recorta pela negociação e, sem negociação, pelo cliente', async () => {
			const repo = repositorio()
			const onboarding = (clienteId: string) =>
				criar({
					clienteId,
					negociacaoId: null,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.APP,
					anexadoPor: null,
				})
			const daNegociacao = criar()
			const doCliente = onboarding(CLIENTE_ID)
			const deOutroCliente = onboarding(OUTRO_CLIENTE)
			for (const documento of [daNegociacao, doCliente, deOutroCliente]) {
				documento.confirmarEnvio()
				await repo.save(documento)
			}

			const fila = async (recorte?: RecorteDeDocumentos) =>
				(await repo.findPorSituacao([SituacaoDocumento.AGUARDANDO_REVISAO], PAGINA_INTEIRA, undefined, recorte))
					.map(d => d.id.value)
					.sort()

			expect(await fila({ negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [CLIENTE_ID] })).toEqual(
				[daNegociacao.id.value, doCliente.id.value].sort(),
			)
			expect(await fila({ negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [] })).toEqual([
				daNegociacao.id.value,
			])
			// O cliente na lista não traz o documento da negociação dele: esse ramo é só do onboarding.
			expect(await fila({ negociacaoIds: [], clienteIdsDoOnboarding: [CLIENTE_ID] })).toEqual([doCliente.id.value])
			expect(await fila({ negociacaoIds: [], clienteIdsDoOnboarding: [] })).toEqual([])
			expect(await fila()).toHaveLength(3)
		})
```

- [ ] **Step 2: Teste de usecase**

Em `Leituras.test.ts`, dentro do bloco `describe('documento do onboarding — fase 1B', ...)` da Task 1, acrescente:

```ts
		it('entra na fila de revisão do correspondente da negociação ativa, e só na dele', async () => {
			const id = await doOnboarding()

			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).toContain(id)
			expect((await listarParaRevisao(outroCorrespondente)).documentos.map(d => d.id)).not.toContain(id)

			await encerrarANegociacao()
			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).not.toContain(id)
		})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/repositories/DocumentoRepository src/documento/usecases/Leituras`
Expected: FALHOU. O `tsc` acusa que `RecorteDeDocumentos` não existe. O teste de usecase falha: o documento do onboarding não está na fila.

- [ ] **Step 4: Contrato**

Em `DocumentoRepository.ts`, acrescente antes da classe:

```ts
/**
 * O recorte de uma fila de documentos: os das negociações listadas **e** os sem negociação
 * (onboarding) dos clientes listados. Documento do onboarding não tem negociação a comparar,
 * então entra pelo cliente — e só ele: o cliente na lista não traz os documentos das
 * negociações dele. As duas listas vêm prontas de `NegociacaoRepository`, porque este
 * repositório não conhece a tabela de negociação. Listas vazias recortam tudo fora.
 */
export interface RecorteDeDocumentos {
	readonly negociacaoIds: readonly string[]
	readonly clienteIdsDoOnboarding: readonly string[]
}
```

E troque a assinatura de `findPorSituacao`:

```ts
	/** Sem recorte, a fila inteira — a do administrador geral. */
	abstract findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]>
```

- [ ] **Step 5: Drizzle**

Em `DrizzleDocumentoRepository.ts`:

1. Acrescente `or` ao import de `drizzle-orm`:

```ts
import { and, desc, eq, inArray, isNull, max, notInArray, or } from 'drizzle-orm'
```

2. Acrescente `RecorteDeDocumentos` ao import de `./DocumentoRepository`:

```ts
import { DocumentoRepository, type RecorteDeDocumentos } from './DocumentoRepository'
```

3. Depois de `daNegociacao`, acrescente:

```ts
/** Recorte sem nenhum id: a fila é vazia, e não se pergunta ao banco. */
const recorteVazio = (recorte: RecorteDeDocumentos) =>
	recorte.negociacaoIds.length === 0 && recorte.clienteIdsDoOnboarding.length === 0

/**
 * Os dois ramos de `RecorteDeDocumentos`. O ramo sem ids fica de fora do `or` — `inArray` com
 * lista vazia não é o "nenhum" que a fila quer dizer em todas as versões do Drizzle.
 */
const noRecorte = (recorte: RecorteDeDocumentos) =>
	or(
		recorte.negociacaoIds.length > 0
			? inArray(documentoTable.negociacaoId, [...recorte.negociacaoIds])
			: undefined,
		recorte.clienteIdsDoOnboarding.length > 0
			? and(
					isNull(documentoTable.negociacaoId),
					inArray(documentoTable.clienteId, [...recorte.clienteIdsDoOnboarding]),
				)
			: undefined,
	)
```

4. Troque `findPorSituacao` por:

```ts
	/** A fila de revisão (C03). Sem recorte, a do administrador geral. */
	async findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]> {
		if (situacoes.length === 0 || (recorte && recorteVazio(recorte))) return []

		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(documentoTable)
			.where(and(inArray(documentoTable.situacao, situacoes), recorte ? noRecorte(recorte) : undefined))
			.orderBy(desc(documentoTable.createdAt), desc(documentoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(toEntity)
	}
```

- [ ] **Step 6: Mock**

Em `MockDocumentoRepository.ts`:

1. Traga o tipo:

```ts
import { DocumentoRepository, type RecorteDeDocumentos } from './DocumentoRepository'
```

2. Depois de `mesmaNegociacao`, acrescente:

```ts
/** O mesmo recorte de dois ramos do Drizzle: pela negociação, ou, sem ela, pelo cliente. */
const noRecorte = (documento: Documento, recorte: RecorteDeDocumentos): boolean =>
	documento.negociacaoId === null
		? recorte.clienteIdsDoOnboarding.includes(documento.clienteId.value)
		: recorte.negociacaoIds.includes(documento.negociacaoId.value)
```

3. Troque `findPorSituacao` por:

```ts
	async findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		_tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]> {
		const filtrados = [...this.registros.values()]
			.reverse()
			.filter(d => situacoes.includes(d.situacao) && (recorte === undefined || noRecorte(d, recorte)))

		return filtrados.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}
```

- [ ] **Step 7: O usecase**

Em `ListarParaRevisao.ts`:

1. Troque o comentário da classe:

```ts
/**
 * A fila do correspondente: o que aguarda revisão nas negociações atribuídas a ele e, sem
 * negociação (onboarding), nos clientes com negociação ativa dele — fase 1B da spec
 * `2026-09-23-hub-sem-admin-design.md`. O administrador geral vê a fila inteira até a fase 2.
 */
```

2. Troque o corpo de `handle`:

```ts
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const recorte =
			usuario.papel === Papel.ADMIN_GERAL
				? undefined
				: {
						negociacaoIds: await this.negociacoes.findIdsDoCorrespondente(usuario.id, ctx.tx),
						clienteIdsDoOnboarding: await this.negociacoes.findClienteIdsComNegociacaoAtiva(
							{ tipo: 'DO_CORRESPONDENTE', correspondenteId: usuario.id },
							ctx.tx,
						),
					}
		const encontrados = await this.documentos.findPorSituacao(
			[SituacaoDocumento.AGUARDANDO_REVISAO],
			input,
			ctx.tx,
			recorte,
		)

		return { documentos: encontrados.map(paraResumo), limite: input.limite, offset: input.offset }
	}
```

3. Acrescente o import de tipo:

```ts
import type { AuthenticatedUser } from '@shared/auth'
```

- [ ] **Step 8: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/repositories/DocumentoRepository src/documento/usecases/Leituras`
Expected: tudo OK. O teste antigo "filtra o correspondente antes da paginação e mantém a visão global do admin" continua verde.

- [ ] **Step 9: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/documento/repositories/DocumentoRepository.ts packages/api/src/documento/repositories/DrizzleDocumentoRepository.ts packages/api/src/documento/repositories/MockDocumentoRepository.ts packages/api/src/documento/repositories/DocumentoRepository.test.ts packages/api/src/documento/usecases/ListarParaRevisao.ts packages/api/src/documento/usecases/Leituras.test.ts
git diff | grep "^+import type {"   # só AuthenticatedUser e RecorteDeDocumentos; DocumentoRepository e NegociacaoRepository continuam imports de valor
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/documento
git commit -m "feat(documento): put onboarding documents in the correspondent review queue"
```

---

### Task 4: O documento do onboarding avisa o correspondente

**Files:**
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Modify: `packages/api/src/shared/notificacao/derivar.test.ts`

- [ ] **Step 1: Testes**

Em `derivar.test.ts`, dentro de `describe('documento para revisar', ...)`:

1. Renomeie o teste `'sem negociação, vai para os administradores e diz que veio do cliente'` para `'sem negociação e sem correspondente na ativa, vai para os administradores e diz que veio do cliente'`. O corpo não muda: a negociação semeada no `beforeEach` não tem correspondente.

2. Acrescente:

```ts
		it('sem negociação, vai para o correspondente da negociação ativa do cliente', async () => {
			await db.update(negociacao).set({ correspondenteId: CORRESPONDENTE_ID })
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([
				[CORRESPONDENTE_ID, 'DOCUMENTO_PARA_REVISAR'],
			])
			expect(linhas[0]?.descricao).toBe('Comprovante de residência de Thiago Souza, enviado pelo cliente')
		})

		it('sem negociação e com a do cliente encerrada, o correspondente dela não é avisado', async () => {
			await db.update(negociacao).set({
				correspondenteId: CORRESPONDENTE_ID,
				etapa: 'CANCELADA',
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: 'cliente desistiu',
			})
			const doc = await semearDocumento(null)
			await gravar(
				'confirmar_documento_do_onboarding',
				'documento',
				doc,
				{ ...dados, retomada: false },
				{ clienteId: CLIENTE_ID },
				true,
			)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})
```

O único `CHECK` de `negociacao` (`negociacao_acesso_do_corretor_no_encerramento`) exige `encerradaEm` e `acessoCorretorAte` juntos, e o `update` acima grava os dois.

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao/derivar`
Expected: FALHOU. O primeiro caso novo recebe `ADMIN_ID` no lugar de `CORRESPONDENTE_ID`.

- [ ] **Step 3: A regra**

Em `regras.ts`:

1. Acrescente `ETAPAS_ENCERRADAS` ao import de `@shared/db/drizzle/schema` e `notInArray` ao de `drizzle-orm`:

```ts
import { and, eq, inArray, notInArray } from 'drizzle-orm'
```

2. Depois de `unidadeDescrita`, acrescente:

```ts
/**
 * O correspondente da negociação **ativa** do cliente — o mesmo recorte que `AcessoAoDocumento`
 * usa para o documento sem negociação. `shared` não importa `@negociacao`, então "ativa" vem de
 * `ETAPAS_ENCERRADAS`, do schema, como em `DrizzleClienteRepository`.
 */
async function correspondenteDaNegociacaoAtiva(clienteId: string, tx: Transaction): Promise<string | null> {
	const [linha] = await tx
		.select({ id: negociacao.correspondenteId })
		.from(negociacao)
		.where(and(eq(negociacao.clienteId, clienteId), notInArray(negociacao.etapa, [...ETAPAS_ENCERRADAS])))
	return linha?.id ?? null
}
```

3. Troque `documentoParaRevisar` por:

```ts
/**
 * Quem revisa documento é quem `AprovarDocumento` aceita: o correspondente da negociação e, sem
 * negociação (onboarding), o correspondente da negociação ativa do cliente (fase 1B). Sem
 * correspondente, ou com ele inativo, sobra o administrador.
 * Pedido repetido (`retomada`) e anexo que não chegou à revisão não avisam.
 */
const documentoParaRevisar: Regra = async (evento, autor, tx) => {
	const { tipo, situacao, retomada } = evento.dados as { tipo: string; situacao: string; retomada?: boolean }
	if (situacao !== 'AGUARDANDO_REVISAO' || retomada === true) return null

	const [linha] = await tx
		.select({
			negociacaoId: documento.negociacaoId,
			clienteId: documento.clienteId,
			correspondenteId: negociacao.correspondenteId,
		})
		.from(documento)
		.leftJoin(negociacao, eq(negociacao.id, documento.negociacaoId))
		.where(eq(documento.id, evento.entidadeId))
	if (!linha) return null

	const correspondenteId = linha.negociacaoId
		? linha.correspondenteId
		: await correspondenteDaNegociacaoAtiva(linha.clienteId, tx)

	const quem =
		autor.tipo === 'USUARIO' ? `anexado por ${autor.nome ?? 'alguém da equipe'}` : 'enviado pelo cliente'
	return {
		tipo: 'DOCUMENTO_PARA_REVISAR',
		titulo: 'Documento para revisar',
		descricao: `${rotuloDocumento(tipo)} de ${await nomeDoCliente(evento.clienteId, tx)}, ${quem}`,
		destinatarios: await responsavelOuAdministradores(correspondenteId, tx),
	}
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao`
Expected: tudo OK.

- [ ] **Step 5: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/shared/notificacao/regras.ts packages/api/src/shared/notificacao/derivar.test.ts
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/shared/notificacao
git commit -m "feat(notificacao): send onboarding documents to the correspondent of the active negotiation"
```

---

### Task 5: A fila de correções do corretor fecha com o reenvio e inclui o onboarding

**Files:**
- Modify: `packages/api/src/documento/repositories/DocumentoRepository.ts`
- Modify: `packages/api/src/documento/repositories/DrizzleDocumentoRepository.ts`
- Modify: `packages/api/src/documento/repositories/MockDocumentoRepository.ts`
- Modify: `packages/api/src/documento/repositories/DocumentoRepository.test.ts`
- Modify: `packages/api/src/documento/usecases/ListarDevolvidosDoCorretor.ts`
- Modify: `packages/api/src/negociacao/repositories/NegociacaoRepository.ts` (comentário)
- Modify: `packages/api/src/documento/usecases/Leituras.test.ts`

- [ ] **Step 1: Testes de contrato**

Em `DocumentoRepository.test.ts`, dentro de `contrato`, acrescente:

```ts
		it('a fila de correções larga o devolvido que já foi reanexado', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [] }
			const devolvido = criar()
			devolvido.confirmarEnvio()
			devolvido.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(devolvido)

			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				devolvido.id.value,
			])

			// Upload começado não fecha: o arquivo ainda não chegou.
			const enviando = criar({ tentativa: 2 })
			await repo.save(enviando)
			expect(await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).toHaveLength(1)

			enviando.confirmarEnvio()
			await repo.save(enviando)
			expect(await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).toEqual([])
		})

		/**
		 * O corretor só anexa pela negociação (`IniciarAnexo`), então a correção do documento do
		 * onboarding volta em outro par. É por isso que "chegou depois" compara cliente e tipo, não o par.
		 */
		it('o devolvido do onboarding entra pelo cliente e fecha com o reenvio na negociação', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [CLIENTE_ID] }
			const doOnboarding = criar({ negociacaoId: null, origem: OrigemDocumento.APP, anexadoPor: null })
			doOnboarding.confirmarEnvio()
			doOnboarding.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(doOnboarding)

			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				doOnboarding.id.value,
			])
			expect(
				await repo.findDevolvidosEmAberto({ negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [] }, PAGINA_INTEIRA),
			).toEqual([])

			const reenvio = criar()
			reenvio.confirmarEnvio()
			await repo.save(reenvio)
			expect(await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).toEqual([])
		})
```

No Drizzle, "chegou depois" é `created_at` maior. Cada `save` aqui é uma instrução fora de transação, então o `now()` do Postgres difere. No Mock, é a ordem de inserção.

- [ ] **Step 2: Testes de usecase**

Em `Leituras.test.ts`, dentro de `describe('ListarDevolvidosDoCorretor', ...)`, acrescente:

```ts
		it('a correção reanexada sai da fila', async () => {
			const devolvido = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await devolver(devolvido, 'ilegível')
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([devolvido])

			await anexarEConfirmar(TipoDocumento.RG_CPF)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
		})
```

E no bloco `describe('documento do onboarding — fase 1B', ...)`:

```ts
		it('devolvido, vira tarefa do corretor e volta pela negociação', async () => {
			const id = await doOnboarding(TipoDocumento.RG_CPF)
			await devolver(id, 'foto cortada')
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])
			expect((await listarDevolvidos(outroCorretor)).documentos).toEqual([])

			const reenvio = await anexarEConfirmar(TipoDocumento.RG_CPF)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).toContain(reenvio)
		})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/repositories/DocumentoRepository src/documento/usecases/Leituras`
Expected: FALHOU. O `tsc` acusa que `findDevolvidosEmAberto` não existe. Se o `tsc` for pulado, os testes de usecase falham porque o devolvido reanexado continua na fila.

- [ ] **Step 4: Contrato**

Em `DocumentoRepository.ts`, troque `findDevolvidosDasNegociacoes` por:

```ts
	/**
	 * A fila de correções do corretor: `DEVOLVIDO` **em aberto** — nenhum documento do mesmo
	 * cliente e tipo chegou depois dele (`AGUARDANDO_REVISAO`, `APROVADO` ou outro `DEVOLVIDO`).
	 * Devolvido é terminal e o reenvio nasce documento novo, então sem essa condição a correção já
	 * reanexada ficaria na fila para sempre. Compara cliente e tipo, e não o par com a negociação:
	 * o devolvido do onboarding volta anexado na negociação. `ENVIANDO` não fecha — o arquivo ainda
	 * não chegou. Recebe o recorte pronto, como `findPorSituacao`.
	 */
	abstract findDevolvidosEmAberto(
		recorte: RecorteDeDocumentos,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Documento[]>
```

A interface `RecorteDeDocumentos`, criada na Task 3, precisa estar declarada antes da classe.

- [ ] **Step 5: Drizzle**

Em `DrizzleDocumentoRepository.ts`:

1. Acrescente `gt` e `notExists` ao import de `drizzle-orm`, e o `alias` de `drizzle-orm/pg-core`:

```ts
import { and, desc, eq, gt, inArray, isNull, max, notExists, notInArray, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
```

2. Depois de `noRecorte`, acrescente:

```ts
/** O que "chegou depois" e fecha a correção: o arquivo novo chegou à revisão, ou além dela. */
const FECHAM_A_CORRECAO = [
	SituacaoDocumento.AGUARDANDO_REVISAO,
	SituacaoDocumento.APROVADO,
	SituacaoDocumento.DEVOLVIDO,
]

const posterior = alias(documentoTable, 'posterior')
```

3. Troque `findDevolvidosDasNegociacoes` por:

```ts
	/** A fila de correções do Hub. O porquê de "em aberto" está no repositório abstrato. */
	async findDevolvidosEmAberto(
		recorte: RecorteDeDocumentos,
		pagina: Pagina,
		tx?: Transaction,
	): Promise<Documento[]> {
		if (recorteVazio(recorte)) return []

		const conn = tx ?? db
		const rows = await conn
			.select()
			.from(documentoTable)
			.where(
				and(
					eq(documentoTable.situacao, SituacaoDocumento.DEVOLVIDO),
					noRecorte(recorte),
					notExists(
						conn
							.select({ id: posterior.id })
							.from(posterior)
							.where(
								and(
									eq(posterior.clienteId, documentoTable.clienteId),
									eq(posterior.tipo, documentoTable.tipo),
									gt(posterior.createdAt, documentoTable.createdAt),
									inArray(posterior.situacao, FECHAM_A_CORRECAO),
								),
							),
					),
				),
			)
			.orderBy(desc(documentoTable.createdAt), desc(documentoTable.id))
			.limit(pagina.limite)
			.offset(pagina.offset)

		return rows.map(toEntity)
	}
```

- [ ] **Step 6: Mock**

Em `MockDocumentoRepository.ts`, troque `findDevolvidosDasNegociacoes` por:

```ts
	/**
	 * "Chegou depois" é a ordem de inserção no `Map` — `save` de um id que já existe mantém a
	 * posição, como o `created_at` de uma linha que o upsert atualiza.
	 */
	async findDevolvidosEmAberto(recorte: RecorteDeDocumentos, pagina: Pagina): Promise<Documento[]> {
		const todos = [...this.registros.values()]
		const fecham: SituacaoDocumento[] = [
			SituacaoDocumento.AGUARDANDO_REVISAO,
			SituacaoDocumento.APROVADO,
			SituacaoDocumento.DEVOLVIDO,
		]
		const emAberto = todos.filter(
			(d, i) =>
				d.situacao === SituacaoDocumento.DEVOLVIDO &&
				noRecorte(d, recorte) &&
				!todos
					.slice(i + 1)
					.some(p => p.clienteId.value === d.clienteId.value && p.tipo === d.tipo && fecham.includes(p.situacao)),
		)

		return emAberto.reverse().slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}
```

- [ ] **Step 7: O usecase**

Em `ListarDevolvidosDoCorretor.ts`, troque o comentário da classe e o `handle`:

```ts
/**
 * A fila de correções do corretor: documento `DEVOLVIDO` **em aberto** das negociações dele e,
 * sem negociação (onboarding), dos clientes com negociação ativa dele. Em aberto é o que ainda
 * não foi reanexado — ver `DocumentoRepository.findDevolvidosEmAberto`.
 *
 * O repositório de documento não conhece a tabela de negociação, então este usecase pergunta
 * primeiro a `NegociacaoRepository` quais são as negociações e os clientes do corretor, e só
 * depois passa o recorte adiante.
 *
 * `findIdsDoCorretor` não pagina — a fila é a promessa de que nada some em silêncio: um
 * corretor com muitas negociações na história não pode perder devolvido de fila sem erro
 * nenhum. O que pagina é `input`, na chamada ao repositório de documento.
 *
 * O aviso ativo, que este comentário antes dizia que não existia, nasceu na fase 1B:
 * `devolver_documento` avisa o corretor (`shared/notificacao/regras.ts`).
 */
```

```ts
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		const recorte = {
			negociacaoIds: await this.negociacoes.findIdsDoCorretor(usuario.id, ctx.tx),
			clienteIdsDoOnboarding: await this.negociacoes.findClienteIdsComNegociacaoAtiva(
				{ tipo: 'DO_CORRETOR', corretorId: usuario.id },
				ctx.tx,
			),
		}
		const devolvidos = await this.documentos.findDevolvidosEmAberto(recorte, input, ctx.tx)

		return { documentos: devolvidos.map(paraResumo), limite: input.limite, offset: input.offset }
	}
```

Em `NegociacaoRepository.ts`, no comentário de `findIdsDoCorretor`, troque `DocumentoRepository.findDevolvidosDasNegociacoes` por `DocumentoRepository.findDevolvidosEmAberto`.

- [ ] **Step 8: Nenhuma referência antiga**

Run (da raiz da worktree): `git grep -n findDevolvidosDasNegociacoes`
Expected: nada.

- [ ] **Step 9: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento src/negociacao/repositories --timeout-arquivo 180`
Expected: tudo OK, menos `ConfirmarAnexo.corrida` (Storage; ver Task 0).

- [ ] **Step 10: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/documento/repositories/DocumentoRepository.ts packages/api/src/documento/repositories/DrizzleDocumentoRepository.ts packages/api/src/documento/repositories/MockDocumentoRepository.ts packages/api/src/documento/repositories/DocumentoRepository.test.ts packages/api/src/documento/usecases/ListarDevolvidosDoCorretor.ts packages/api/src/documento/usecases/Leituras.test.ts packages/api/src/negociacao/repositories/NegociacaoRepository.ts
git diff | grep "^+import type {"
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/documento packages/api/src/negociacao
git commit -m "fix(documento): drop reattached corrections from the broker queue and include onboarding ones"
```

---

### Task 6: As leituras do corretor no Hub (B01, B07, B08) seguem "devolvido em aberto"

**Files:**
- Modify: `packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts`
- Modify: `packages/api/src/hub/usecases/NegociacaoDoCorretor.test.ts`
- Modify: `packages/api/src/hub/usecases/VisaoGeralCorretor.test.ts`

- [ ] **Step 1: Testes**

Em `NegociacaoDoCorretor.test.ts`, depois de `'documento devolvido vira a pendência com o corretor'`, acrescente os testes abaixo. Acrescente `diasAtras` ao import de `@test/support`: ele sai de `tests/support/hub.ts`, e o barrel já o reexporta.

```ts
	it('a correção reanexada fecha a pendência', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Comprovante de residência ilegível.',
			createdAt: diasAtras(2),
		})
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'AGUARDANDO_REVISAO',
			tentativa: 2,
		})

		const { pendencia } = await ler(negociacao.id)

		expect(pendencia).toBeNull()
	})

	it('o documento do onboarding devolvido também é pendência da negociação do cliente', async () => {
		const { cliente, negociacao } = await negociacaoDele()
		await criarDocumento({
			clienteId: cliente.id,
			negociacaoId: null,
			origem: 'APP',
			tipo: 'RG_CPF',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'Foto cortada.',
		})

		const { pendencia } = await ler(negociacao.id)

		expect(pendencia?.texto).toBe('Foto cortada.')
	})
```

Em `VisaoGeralCorretor.test.ts`, acrescente:

```ts
	it('a correção reanexada sai da fila', async () => {
		const bia = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Bia Souza' })
		const negociacao = await criarNegociacao({
			clienteId: bia.id,
			unidadeId: (
				await criarUnidade((await criarEmpreendimento({ nome: 'Vista Norte' })).id, { numero: '303' })
			).id,
			corretorId: CORRETOR_ID,
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'comprovante ilegível',
			createdAt: diasAtras(2),
		})
		await criarDocumento({
			clienteId: bia.id,
			negociacaoId: negociacao.id,
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'AGUARDANDO_REVISAO',
			tentativa: 2,
		})

		const { fila } = await ler()

		expect(fila.map(i => i.tipo)).not.toContain('DOCUMENTO_DEVOLVIDO')
	})
```

Use os helpers e imports que o arquivo já tem (`ler`, `criarCliente`, `criarNegociacao`, `criarUnidade`, `criarEmpreendimento`, `criarDocumento`). Acrescente só `diasAtras` ao import, se faltar.

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/hub/usecases/NegociacaoDoCorretor src/hub/usecases/VisaoGeralCorretor`
Expected: FALHOU. Os dois casos de reanexo ainda veem o devolvido, e a pendência do onboarding volta `null`.

- [ ] **Step 3: O fragmento comum**

Em `DrizzleLeiturasDoCorretor.ts`, acrescente ao import:

```ts
import { ETAPAS_ENCERRADAS } from '@shared/db/drizzle/schema'
```

E, depois de `const DIA_MS = ...`, acrescente:

```ts
/**
 * Devolvido **em aberto**, sobre um `documento` de alias `d`: nenhum documento do mesmo cliente e
 * tipo chegou depois dele. É a regra de `DocumentoRepository.findDevolvidosEmAberto` — o porquê
 * está lá. Sem ela, a pendência do corretor não fecha nunca: o reenvio é documento novo e o
 * devolvido fica `DEVOLVIDO`.
 */
const DEVOLVIDO_EM_ABERTO = sql`d.situacao = 'DEVOLVIDO' and not exists (
	select 1 from documento posterior
	where posterior.cliente_id = d.cliente_id and posterior.tipo = d.tipo
		and posterior.created_at > d.created_at
		and posterior.situacao in ('AGUARDANDO_REVISAO', 'APROVADO', 'DEVOLVIDO')
)`

const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))
```

- [ ] **Step 4: B01 — a fila**

Troque o ramo `DOCUMENTO_DEVOLVIDO` (hoje `:93-100`) por:

```ts
		union all
		select 'DOCUMENTO_DEVOLVIDO', c.id, c.nome,
			'Documento devolvido · ' || coalesce(d.motivo_devolucao, 'peça um novo ao cliente'), d.updated_at,
			'/dwhub/clientes/' || c.id || '/documentos'
		from documento d
			left join negociacao n on n.id = d.negociacao_id
			join cliente c on c.id = d.cliente_id
		where ${DEVOLVIDO_EM_ABERTO}
			and (
				n.corretor_id = ${corretorId}
				or (
					d.negociacao_id is null and exists (
						select 1 from negociacao na
						where na.cliente_id = d.cliente_id and na.corretor_id = ${corretorId}
							and na.etapa not in (${ENCERRADAS})
					)
				)
			)
```

- [ ] **Step 5: B07 — o estado "Documentos" da carteira**

Em `carteiraDe`, troque a primeira metade de `espera_documento`:

```ts
			exists (
				select 1 from documento d
				where (d.negociacao_id = n.id or (d.negociacao_id is null and d.cliente_id = n.cliente_id))
					and ${DEVOLVIDO_EM_ABERTO}
			) or exists (
```

A segunda metade (o exigido que falta) não muda.

- [ ] **Step 6: B08 — a pendência**

Em `financiamentoEPendencia`, troque a consulta das pendências:

```ts
	const { rows: pendencias } = await db.execute<{
		id: string
		motivo_devolucao: string | null
		updated_at: string
		devolvido_por: string | null
	}>(sql`
		select d.id, d.motivo_devolucao, d.updated_at, u.nome as devolvido_por
		from documento d
			left join usuario u on u.id = d.revisado_por
		where (
				d.negociacao_id = ${negociacaoId}
				or (d.negociacao_id is null and d.cliente_id = (select cliente_id from negociacao where id = ${negociacaoId}))
			)
			and ${DEVOLVIDO_EM_ABERTO}
		order by d.updated_at desc
		limit 1
	`)
```

E o comentário da função passa a dizer:

```ts
/**
 * Os dois blocos que só a B08 mostra: o que o correspondente registrou no processo vivo, e a
 * pendência aberta com o corretor.
 *
 * Pendência é documento devolvido **em aberto** — da negociação ou, sem negociação, do onboarding
 * do cliente dela. É o "Solicitar correção" da C03, e a única coisa no domínio que espera uma ação
 * do corretor dentro da negociação. Quando houver outra fonte, ela entra aqui.
 */
```

- [ ] **Step 7: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/hub/usecases/NegociacaoDoCorretor src/hub/usecases/VisaoGeralCorretor src/hub/usecases/CarteiraDoCorretor`
Expected: tudo OK.

- [ ] **Step 8: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts packages/api/src/hub/usecases/NegociacaoDoCorretor.test.ts packages/api/src/hub/usecases/VisaoGeralCorretor.test.ts
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/hub
git commit -m "fix(hub): close the broker pending item when the correction is reattached"
```

---

### Task 7: O pedido de correção avisa o corretor

**Files:**
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Modify: `packages/api/src/shared/notificacao/derivar.test.ts`

- [ ] **Step 1: Testes**

Em `derivar.test.ts`, depois de `describe('documento para revisar', ...)`, acrescente:

```ts
	/**
	 * O "Solicitar correção" da C03 promete "o corretor é avisado na hora". Usa o tipo
	 * `PENDENCIA_DO_CORRESPONDENTE`, o mesmo da exigência da Caixa: é tarefa do corretor que veio
	 * do correspondente.
	 */
	describe('correção pedida pelo correspondente', () => {
		const dados = {
			tipo: 'COMPROVANTE_RESIDENCIA',
			situacao: 'DEVOLVIDO',
			motivo: 'Ilegível na parte do endereço.',
		}

		it('avisa o corretor da negociação, com o motivo', async () => {
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRETOR_ID, 'PENDENCIA_DO_CORRESPONDENTE']])
			expect(linhas[0]?.titulo).toBe('Correção pedida pelo correspondente')
			expect(linhas[0]?.descricao).toBe('Comprovante de residência de Thiago Souza · Ilegível na parte do endereço.')
		})

		it('documento do onboarding avisa o corretor da carteira', async () => {
			await db.update(cliente).set({ corretorId: CORRETOR_ID }).where(eq(cliente.id, CLIENTE_ID))
			const doc = await semearDocumento(null)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).toEqual([CORRETOR_ID])
		})

		it('corretor inativo: vai para os administradores', async () => {
			await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRETOR_ID))
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('devolver_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => l.destinatarioId)).toEqual([ADMIN_ID])
		})
	})
```

`semearDocumento` grava `AGUARDANDO_REVISAO`. A regra lê só as colunas de negociação e cliente do documento, não a situação, e o evento traz `situacao: 'DEVOLVIDO'` nos `dados`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao/derivar`
Expected: FALHOU. `notificacoes()` volta vazia, porque `devolver_documento` não tem regra.

- [ ] **Step 3: A regra**

Em `regras.ts`, depois de `documentoParaRevisar`, acrescente:

```ts
/**
 * O "Solicitar correção" da C03 (`DevolverDocumento`): o motivo vira tarefa do corretor, e a tela
 * promete que ele "é avisado na hora". Vai ao corretor da negociação do documento; sem negociação
 * (onboarding), ao da carteira do cliente. Corretor inativo passa o aviso aos administradores.
 *
 * O tipo é `PENDENCIA_DO_CORRESPONDENTE`, o mesmo da exigência da Caixa em `retornoDaCaixa`: é
 * tarefa do corretor que veio do correspondente, e um tipo novo pediria migration de enum e uma
 * linha a mais na G04 para dizer a mesma coisa.
 */
const documentoDevolvido: Regra = async (evento, _autor, tx) => {
	const { tipo, motivo } = evento.dados as { tipo: string; motivo: string }
	const [linha] = await tx
		.select({ corretorDaNegociacao: negociacao.corretorId, corretorDaCarteira: cliente.corretorId })
		.from(documento)
		.innerJoin(cliente, eq(cliente.id, documento.clienteId))
		.leftJoin(negociacao, eq(negociacao.id, documento.negociacaoId))
		.where(eq(documento.id, evento.entidadeId))
	if (!linha) return null

	return {
		tipo: 'PENDENCIA_DO_CORRESPONDENTE',
		titulo: 'Correção pedida pelo correspondente',
		descricao: `${rotuloDocumento(tipo)} de ${await nomeDoCliente(evento.clienteId, tx)} · ${motivo}`,
		destinatarios: await responsavelOuAdministradores(
			linha.corretorDaNegociacao ?? linha.corretorDaCarteira,
			tx,
		),
	}
}
```

E, em `REGRAS_POR_ACAO`, depois de `confirmar_documento_do_onboarding`:

```ts
	devolver_documento: documentoDevolvido,
```

- [ ] **Step 4: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/shared/notificacao src/notificacao src/documento/usecases/Revisao src/documento/usecases/Leituras`
Expected: tudo OK. Os testes de `documento` gravam `devolver_documento` pelo `Handler`, e a derivação da notificação roda na mesma transação. Com repositórios Mock, a linha do documento não existe no banco, e a regra devolve `null` (`if (!linha) return null`).

- [ ] **Step 5: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/shared/notificacao/regras.ts packages/api/src/shared/notificacao/derivar.test.ts
cd packages/api && bun run tsc && cd ../..
git add packages/api/src/shared/notificacao
git commit -m "feat(notificacao): tell the broker when the correspondent asks for a correction"
```

---

### Task 8: Pedir correção de um documento já aprovado

**Só execute se a decisão 4 estiver confirmada** (ponto em aberto 1). Nenhuma outra task depende desta, e ela depende da 5 (fila de correções) e da 7 (a regra `documentoDevolvido`).

**Por que uma ação própria, e não `devolver` aceitando `APROVADO`.** `Decisoes.corrida.test.ts:72-101` afirma que aprovar e devolver ao mesmo tempo resulta em uma decisão vencedora e uma perda com `TRANSICAO_DE_DOCUMENTO_INVALIDA`. Se `devolver` aceitasse `APROVADO`, o devolver que espera a trava do aprovar venceria também. Dois cliques simultâneos na C03 virariam "aprovado e em seguida devolvido". A revisão (`AGUARDANDO_REVISAO` → aprovar **ou** devolver) continua excludente. O pedido de correção depois da aprovação é outro gesto, com outra rota, e só parte de `APROVADO`. As duas coisas não se sobrepõem.

**Files:**
- Create: `packages/api/src/documento/usecases/PedirCorrecaoDeDocumento.ts`
- Modify: `packages/api/src/documento/entities/Documento.ts`
- Modify: `packages/api/src/documento/entities/Documento.test.ts`
- Modify: `packages/api/src/documento/usecases/index.ts`
- Modify: `packages/api/src/documento/registry.ts`
- Modify: `packages/api/src/documento/handlers/internal.ts`
- Modify: `packages/api/src/shared/auditoria/acoes.ts`
- Modify: `packages/api/src/shared/notificacao/regras.ts`
- Modify: `packages/api/src/shared/notificacao/derivar.test.ts`
- Modify: `packages/api/src/documento/usecases/Leituras.test.ts`
- Modify: `packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx`

- [ ] **Step 1: Testes da entidade**

Em `Documento.test.ts`, depois de `'documento devolvido não volta para revisão — o reenvio é documento novo'`, acrescente:

```ts
	/**
	 * "Em qualquer etapa" (decisão 4 da spec do Hub sem admin): o correspondente aprovou, a Caixa
	 * recusou depois — o documento precisa voltar ao corretor. É outro gesto que o de revisar:
	 * `devolver` continua só para o que aguarda revisão, para aprovar × devolver seguirem excludentes.
	 */
	it('pedir correção devolve o aprovado, com motivo', () => {
		const documento = pronto()
		documento.aprovar(REVISOR)
		documento.pedirCorrecao(REVISOR, 'A Caixa recusou: comprovante com mais de 90 dias.')

		expect(documento.situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		expect(documento.motivoDevolucao).toBe('A Caixa recusou: comprovante com mais de 90 dias.')
		expect(documento.estaVivo).toBe(false)
	})

	it('pedir correção só parte do aprovado, e devolver continua sem aceitar o aprovado', () => {
		const aguardando = pronto()
		expect(() => aguardando.pedirCorrecao(REVISOR, 'ilegível')).toThrow('TRANSICAO_DE_DOCUMENTO_INVALIDA')

		const aprovado = pronto()
		aprovado.aprovar(REVISOR)
		expect(() => aprovado.pedirCorrecao(REVISOR, '   ')).toThrow('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO')
		expect(() => aprovado.devolver(REVISOR, 'ilegível')).toThrow('TRANSICAO_DE_DOCUMENTO_INVALIDA')
		expect(aprovado.situacao).toBe(SituacaoDocumento.APROVADO)
	})
```

`toThrow('CODIGO')` casa com a mensagem do erro, e o `BaseError` passa o código como mensagem (`super(code)`, `shared/types/BaseError.ts`).

- [ ] **Step 2: Testes de usecase e de notificação**

Em `Leituras.test.ts`:

1. Acrescente `PedirCorrecaoDeDocumento` ao import de `./index`.

2. Depois de `devolver`, acrescente o helper:

```ts
	const pedirCorrecao = (id: string, motivo: string, ctx = correspondente) =>
		new PedirCorrecaoDeDocumento(documentos, negociacoes, clientes, acessos).execute({ id, motivo }, ctx)
```

3. Dentro do `describe` principal, acrescente:

```ts
	describe('pedir correção de documento aprovado — fase 1B', () => {
		it('o correspondente devolve o que já tinha aprovado, e vira tarefa do corretor', async () => {
			const id = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await aprovar(id)

			const { situacao, motivo } = await pedirCorrecao(id, 'A Caixa recusou: foto cortada.')

			expect(situacao).toBe(SituacaoDocumento.DEVOLVIDO)
			expect(motivo).toBe('A Caixa recusou: foto cortada.')
			expect((await eventosDe('pedir_correcao_de_documento'))[0]?.dados).toMatchObject({
				motivo: 'A Caixa recusou: foto cortada.',
			})
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])
		})

		it('o que ainda aguarda revisão se devolve pela revisão, não por aqui', async () => {
			const id = await anexarEConfirmar(TipoDocumento.RG_CPF)

			const { error } = await tryCatchAsync(() => pedirCorrecao(id, 'ilegível'))
			expect((error as BaseError).code).toBe('TRANSICAO_DE_DOCUMENTO_INVALIDA')
		})

		it('o corretor não pede correção', async () => {
			const id = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await aprovar(id)

			const { error } = await tryCatchAsync(() => pedirCorrecao(id, 'ilegível', corretor))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
		})
	})
```

Em `derivar.test.ts`, dentro de `describe('correção pedida pelo correspondente', ...)` (Task 7), acrescente:

```ts
		it('o pedido de correção do aprovado avisa do mesmo jeito', async () => {
			const doc = await semearDocumento(NEGOCIACAO_ID)
			await gravar('pedir_correcao_de_documento', 'documento', doc, dados, correspondente)

			const linhas = await notificacoes()
			expect(linhas.map(l => [l.destinatarioId, l.tipo])).toEqual([[CORRETOR_ID, 'PENDENCIA_DO_CORRESPONDENTE']])
		})
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento/entities/Documento src/documento/usecases/Leituras src/shared/notificacao/derivar`
Expected: FALHOU. O `tsc` acusa que `pedirCorrecao` e `PedirCorrecaoDeDocumento` não existem; `derivar` não gera notificação para a ação nova.

- [ ] **Step 4: A entidade**

Em `Documento.ts`, depois de `devolver`, acrescente:

```ts
	/**
	 * O pedido de correção de um documento **já aprovado** — "em qualquer etapa" (decisão 4 da spec
	 * do Hub sem admin): a Caixa pode recusar depois o que o correspondente aprovou. O efeito é o de
	 * `devolver` (fica `DEVOLVIDO`, com motivo, e o reenvio é documento novo), mas não passa por
	 * `TRANSICOES`: lá mora a revisão, em que aprovar e devolver são excludentes
	 * (`Decisoes.corrida.test.ts`). Pôr `APROVADO → DEVOLVIDO` na tabela deixaria o devolver que
	 * espera a trava de um aprovar vencer também.
	 */
	pedirCorrecao(revisorId: string, motivo: string): void {
		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO', { documentoId: this.id.value })
		}
		if (this.situacaoAtual !== SituacaoDocumento.APROVADO) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_DOCUMENTO_INVALIDA', {
				de: this.situacaoAtual,
				para: SituacaoDocumento.DEVOLVIDO,
			})
		}

		this.situacaoAtual = SituacaoDocumento.DEVOLVIDO
		this.revisor = new Id(revisorId)
		this.revisadoData = new Date()
		this.motivo = motivo
	}
```

`TRANSICOES` não muda.

- [ ] **Step 5: O usecase**

`packages/api/src/documento/usecases/PedirCorrecaoDeDocumento.ts`:

```ts
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { carregarNoAlcance } from './carregarNoAlcance'

export const PedirCorrecaoDeDocumentoInputSchema = z.object({ id: z.uuid(), motivo: z.string() })
export const PedirCorrecaoDeDocumentoOutputSchema = z.object({
	situacao: z.enum(SituacaoDocumento),
	motivo: z.string(),
})

/**
 * O correspondente pede correção de um documento que ele já aprovou — a Caixa recusou depois
 * (decisão 4 da spec do Hub sem admin, "em qualquer etapa"). O motivo vira tarefa para o corretor,
 * como na devolução da revisão, e o aviso é o mesmo (`documentoDevolvido`, em
 * `shared/notificacao/regras.ts`). É uma ação separada de `DevolverDocumento` para aprovar ×
 * devolver seguirem excludentes — ver `Documento.pedirCorrecao`.
 *
 * `papeis` igual ao de `DevolverDocumento`: o `ADMIN_GERAL` sai dos dois na fase 2.
 */
@injectable()
export class PedirCorrecaoDeDocumento extends Handler<
	typeof PedirCorrecaoDeDocumentoInputSchema,
	typeof PedirCorrecaoDeDocumentoOutputSchema
> {
	readonly name = 'pedir_correcao_de_documento'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.ADMIN_GERAL] as const
	readonly inputSchema = PedirCorrecaoDeDocumentoInputSchema
	readonly outputSchema = PedirCorrecaoDeDocumentoOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly acessos: AcessoDocumentoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			const { documento } = await carregarNoAlcance(
				this.documentos,
				this.negociacoes,
				this.clientes,
				this.acessos,
				input.id,
				usuario,
				transaction,
				true,
			)

			documento.pedirCorrecao(usuario.id, input.motivo)
			await this.documentos.save(documento, transaction)
			await this.auditar(transaction, ctx, {
				entidade: 'documento',
				entidadeId: documento.id.value,
				clienteId: documento.clienteId.value,
				dados: {
					tipo: documento.tipo,
					situacao: documento.situacao,
					motivo: documento.motivoDevolucao as string,
				},
			})

			return { situacao: documento.situacao, motivo: documento.motivoDevolucao as string }
		})
	}
}
```

- [ ] **Step 6: Wiring, rota, auditoria, aviso e rótulo**

`documento/usecases/index.ts`, na ordem alfabética, depois de `ObterDocumento`:

```ts
export * from './PedirCorrecaoDeDocumento'
```

`documento/registry.ts`:
- acrescente `PedirCorrecaoDeDocumento` ao import de `./usecases`;
- acrescente a entrada `{ token: PedirCorrecaoDeDocumento, instance: PedirCorrecaoDeDocumento },` em `usecases`, depois de `ObterDocumento`.

`documento/handlers/internal.ts`:
- acrescente `PedirCorrecaoDeDocumento` ao import;
- depois da rota de `devolver`, acrescente:

```ts
	/** "Em qualquer etapa": a correção do documento que o correspondente já tinha aprovado. */
	rota.post('/documentos/:id/pedir-correcao', PedirCorrecaoDeDocumento, {
		erros: {
			DOCUMENTO_NAO_ENCONTRADO: 404,
			TRANSICAO_DE_DOCUMENTO_INVALIDA: 409,
			MOTIVO_DE_DEVOLUCAO_OBRIGATORIO: 400,
		},
	})
```

`shared/auditoria/acoes.ts`, depois de `devolver_documento`:

```ts
	pedir_correcao_de_documento: z.object({ tipo: z.string(), situacao: z.string(), motivo: z.string() }),
```

`shared/notificacao/regras.ts`, em `REGRAS_POR_ACAO`, depois de `devolver_documento`:

```ts
	pedir_correcao_de_documento: documentoDevolvido,
```

`packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx`, depois da linha de `devolver_documento`:

```ts
	pedir_correcao_de_documento: { titulo: 'Correção pedida em documento aprovado', tipo: 'ACESSO_NEGADO' },
```

(O mesmo `tipo` visual de `devolver_documento`.)

- [ ] **Step 7: Rodar e ver passar**

Run: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento src/shared/auditoria src/shared/notificacao --timeout-arquivo 180`
Expected: tudo OK, menos `ConfirmarAnexo.corrida` (Storage). `Decisoes.corrida` fica verde sem mudança nenhuma: é a prova de que a revisão continua excludente. `shared/auditoria/cobertura.test.ts` enxerga a ação nova pelo `name` e pelo `DADOS_POR_ACAO`.

- [ ] **Step 8: Biome, tipos e commit**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b
bun x biome check --write packages/api/src/documento/entities/Documento.ts packages/api/src/documento/entities/Documento.test.ts packages/api/src/documento/usecases/PedirCorrecaoDeDocumento.ts packages/api/src/documento/usecases/index.ts packages/api/src/documento/registry.ts packages/api/src/documento/handlers/internal.ts packages/api/src/shared/auditoria/acoes.ts packages/api/src/shared/notificacao/regras.ts packages/api/src/shared/notificacao/derivar.test.ts packages/api/src/documento/usecases/Leituras.test.ts packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git diff | grep "^+import type {"   # os três tokens de PedirCorrecaoDeDocumento continuam imports de valor
cd packages/api && bun run tsc && cd ../site && bun run tsc && cd ../..
git add packages/api/src packages/site/components/hub/admin/conectadas/AuditoriaConectada.tsx
git commit -m "feat(documento): let the correspondent ask for a correction of an approved document"
```

---

### Task 9: Gate final

- [ ] **Step 1: Tipos e lint**

```bash
cd C:/Users/detup/Desktop/dw-aprova-fase-1b/packages/api && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1b/packages/site && bun run tsc
cd C:/Users/detup/Desktop/dw-aprova-fase-1b && bun run lint
git diff origin/integracao/2026-09-24 | grep "^+import type {"
```

Expected: nenhum erro. No `grep`, só aparecem tipos (`AuthenticatedUser`, `RecorteDeDocumentos`, `DonoDeNegociacoes`), nunca um token de DI. `bun run lint` na raiz é só `biome check --diagnostic-level=error .`: não lê `.env` nem toca o banco.

- [ ] **Step 2: Bateria das áreas afetadas** (com a vez dada pela orquestradora)

De `packages/api`:

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/documento src/negociacao src/hub src/shared/notificacao src/notificacao --timeout-arquivo 180
```

Expected: tudo OK, menos o que já falha nesse ambiente também na base: `ConfirmarAnexo.corrida` (Storage) e, em `src/hub`, o que depender de Storage ou `pg_cron`. Qualquer outra falha é desta branch. A suíte inteira é o CI (verify).

- [ ] **Step 3: Não anunciar conclusão sem os dois passos acima verdes.** Push e PR só quando a orquestradora pedir; a PR vai para `integracao/2026-09-24`.

---

## Pontos em aberto (para o P.O. / orquestradora)

1. **"Em qualquer etapa" quer dizer pedir correção também do documento já aprovado?** A Task 8 lê assim, e é a única task que depende dessa leitura.
   - A outra leitura é "em qualquer etapa do processo". Ela já vale hoje, porque `DevolverDocumento` não olha o processo. Nesse caso a Task 8 sai inteira.
   - Se a Task 8 entrar, a C03 precisa oferecer "Solicitar correção" para o documento `APROVADO`, chamando `/pedir-correcao` e não `/devolver`. Hoje `podeDecidir` só vale em `AGUARDANDO_REVISAO` (`DocumentoConectada.tsx`). Isso vai para o pen e para a 1E.
2. **O aviso reaproveita `PENDENCIA_DO_CORRESPONDENTE`** (decisão 5). Na G04, o texto desse tipo é "A Caixa pediu correção e a tarefa é sua" (pen `ANxCt`). O texto precisa cobrir também a correção de documento, e isso muda no pen, na 1E. Se o P.O. quiser uma preferência separada, entra um tipo novo, com migration de enum, e a G04 ganha uma linha.
3. **As leituras do correspondente no Hub (C02/C03) usam um recorte mais largo que o do módulo `documento`.**
   - `documentoEmRevisao` e a lista de documentos de `processoDoCorrespondente` aceitam o documento de qualquer negociação do cliente que tenha passado por ele (`DrizzleLeiturasDoCorrespondente.ts:285-288, 357-366`).
   - `AcessoAoDocumento` aceita só o da negociação atribuída a ele e, no onboarding, só o da negociação ativa.
   - Resultado: a C03 pode abrir a moldura de um documento cujo "Aprovar" responde 404.
   - Isso já era verdade antes desta fase (documento de negociação antiga de outro correspondente). A proposta é alinhar as duas regras numa task pequena, na 1E ou logo depois dela.
4. **O correspondente perde o documento do onboarding quando a negociação encerra** (decisão 1). Com o documento da negociação, ele continua alcançando depois do fim, pela regra de hoje. A diferença é de propósito, porque segue `EscopoDeClientes`, mas vale o P.O. saber.
5. **`ADMIN_GERAL` continua aprovando e devolvendo na fase 1** (decisão 7). Até a 1D, cliente sem correspondente atribuído só tem o admin para revisar o documento do onboarding. A spec tira o admin na fase 2.
6. **A reapresentação do documento do onboarding devolvido começa na tentativa 1**, porque o reenvio vai para o par da negociação. A C03 não vai escrever "2ª · a 1ª foi devolvida em…" nesse caso: `anterior_devolvida_em` compara o mesmo par. É menor, e fica para a 1E se o P.O. quiser o texto.
7. **O estado "Documentos" da B07** conta os exigidos que faltam só entre os documentos da negociação, sem o onboarding, e isso já era assim antes. Esta fase só corrige a metade do "devolvido". A outra metade é leitura da B07, fora do escopo aqui.

## Self-Review

**Cobertura da spec (fase 1B):**

| Requisito | Task |
|---|---|
| Decisão 3: aprovar e devolver documento é do correspondente, inclusive o que o cliente enviou pelo app | 1, 3, 4 |
| Domínio → Documento: `AcessoAoDocumento` deixa o correspondente alcançar o documento sem negociação do cliente de uma negociação atribuída a ele | 1 |
| Domínio → Documento: `ListarParaRevisao` seleciona por negociação atribuída **ou** por cliente dessas negociações com `negociacaoId` nulo; `findPorSituacao` deixa de filtrar só por negociação | 2, 3 |
| Domínio → Documento: antes da sinalização (1D) o documento espera, sem correspondente | 1 (comentário em `doCorrespondente`), 4 (sem correspondente, admins) |
| Decisão 4: pedido de correção pelo campo já desenhado (C03 `A56FF6`), com aviso ao corretor | 7 |
| Decisão 4: "em qualquer etapa", inclusive o documento já aprovado | 8 (condicional ao ponto em aberto 1) |
| Decisão 4 / Telas: o corretor vê o pedido de correção junto do documento, e ele fecha quando o corretor reanexa | 5, 6 |
| Notificações: `DOCUMENTO_PARA_REVISAR` continua indo ao correspondente, agora também no onboarding | 4 |
| Testes: documento do onboarding de cliente com negociação atribuída aparece na fila do correspondente | 3 |
| Testes: corretor não aprova documento | já coberto em `Revisao.test.ts` ("o corretor não revisa o próprio anexo"); esta fase não mexe em `papeis` |

**Varredura de placeholder:** nenhum "TBD" nem "similar à Task N"; todo passo de código traz o código. Não sobra nenhum "se": o nome do campo do `ObterDocumento`, o `CHECK` de negociação encerrada e a mensagem do `BaseError` foram conferidos na base.

**Consistência de nomes:**
- `ContextoDoDocumento.correspondenteDoClienteId`;
- `doCorrespondente`;
- `DonoDeNegociacoes`;
- `NegociacaoRepository.findClienteIdsComNegociacaoAtiva(dono, tx?)`;
- `RecorteDeDocumentos { negociacaoIds, clienteIdsDoOnboarding }`;
- `DocumentoRepository.findPorSituacao(situacoes, pagina, tx?, recorte?)`;
- `DocumentoRepository.findDevolvidosEmAberto(recorte, pagina, tx?)`, que substitui `findDevolvidosDasNegociacoes`;
- `Documento.pedirCorrecao(revisorId, motivo)`, `PedirCorrecaoDeDocumento(documentos, negociacoes, clientes, acessos)`, ação `pedir_correcao_de_documento`, rota `POST /documentos/:id/pedir-correcao` (Task 8);
- `noRecorte` e `recorteVazio` (Drizzle), `noRecorte` (Mock);
- `FECHAM_A_CORRECAO`;
- `DEVOLVIDO_EM_ABERTO` e `ENCERRADAS` (leituras do corretor);
- `correspondenteDaNegociacaoAtiva` e `documentoDevolvido` (regras).

**Nomes da base conferidos em `origin/integracao/2026-09-24`:**
- `alcanca`, `SIM`/`NAO`, `doCorretor`;
- `contextoDoDocumento(negociacoes, acessos, documento, corretorDaCarteiraId, usuarioId, tx?)`;
- `NegociacaoRepository.findAtivaDoCliente`, `findIdsDoCorretor`, `findIdsDoCorrespondente`;
- `EscopoDeNegociacoes` (`DO_CORRETOR`/`DO_CORRESPONDENTE`);
- `ETAPAS_ENCERRADAS` (`shared/db/drizzle/schema/negociacao.ts`);
- `TERMINAIS` (`DrizzleNegociacaoRepository`);
- `Negociacao.estaAtiva`, `cancelar(motivo, prazo)`;
- `Documento.criar`/`confirmarEnvio`/`aprovar`/`devolver`/`estaVivo`, `TRANSICOES`;
- `paraResumo`, `DocumentoResumoSchema.id`, `PAGINA_INTEIRA`, `semearEquipeCompleta`, `CORRESPONDENTE_ID`;
- `criarDocumento`, `diasAtras`;
- `responsavelOuAdministradores`, `nomeDoCliente`, `rotuloDocumento`, `REGRAS_POR_ACAO`;
- `devolver_documento: { tipo, situacao, motivo }` (`shared/auditoria/acoes.ts:66`).

**Fora do escopo desta fase:**
- **1C:** A14 do corretor com o 409 com alcance.
- **1D:** `AvancarEtapa.peloFinanciamento` aceitando o corretor, `AbrirProcessoCaixa`/`RegistrarContratoAssinado` com o corretor, e "documentação anexada", que atribui o correspondente e entrega a leva do onboarding.
- **1E:** telas.
  - C03 com "Solicitar correção" para documento aprovado, pela rota `/pedir-correcao` (se a Task 8 entrar).
  - Texto da G04 para `PENDENCIA_DO_CORRESPONDENTE`.
  - B09 escrevendo a linha do onboarding devolvido.
  - Alinhamento das leituras C02/C03 (ponto em aberto 3).
- **Fase 2:** tirar `ADMIN_GERAL` de `AprovarDocumento`, `DevolverDocumento` e `ListarParaRevisao`.
