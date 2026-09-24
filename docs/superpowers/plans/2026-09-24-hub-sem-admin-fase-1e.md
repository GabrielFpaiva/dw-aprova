# Hub sem admin · fase 1E (telas) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o corretor opera a negociação pela B08: troca de unidade, cancelamento e aviso ao Dono. Depois da 1D, também sinaliza a documentação e registra o contrato. Ele fala com o cliente pelo WhatsApp a partir da B08, da B04 e da B09. Cada pessoa escolhe os seus alertas por e-mail na G04, e o correspondente escolhe o aviso de processo novo na C06. As leituras e os textos que as fases 1A–1D deixaram para as telas ficam completos.

**Architecture:** duas PRs em sequência.
- **1E-a** entra depois do merge da 1B (#69) e não depende da 1D. Traz as leituras (B08, B04, B09, C02/C03), as funções puras do site (link do WhatsApp e texto de erro), a casca de diálogo compartilhada, os três diálogos da 1A na B08, o WhatsApp, a A06 e a G04.
- **1E-b** entra depois do merge da 1D. Traz os botões "Documentação anexada" e "Registrar contrato assinado" na B08, os textos de erro da 1D e o interruptor de `PROCESSO_ATRIBUIDO` na G04 e na C06.

Toda tela passa pelo pen antes do código. A task de pen lista o que o nó precisa ter; a task do componente lê o nó desenhado (`bun fidelity:pen node`), escreve a story com `parameters.fidelity = { pen }` e mede (`bun fidelity --pen`).

**Tech Stack:** Next 16 + React (site, Storybook), Bun/Hono/Drizzle (api), `bun test` para as funções puras do site, fidelity (`scripts/fidelity`).

**Spec:** `docs/superpowers/specs/2026-09-23-hub-sem-admin-design.md` (Telas → Corretor, Correspondente; Fases → 1, lista 1A–1E). Heranças:
- plano 1A: "Fora do escopo", 1D/1E;
- plano 1B: "Lista da 1E";
- plano 1C: "Fora do escopo";
- plano 1D: decisões 5, 7, 11, 14 e a lista da 1E.

**Base de código:** `origin/integracao/2026-09-24` depois do merge do #69 (1B). Os trechos de `DrizzleLeiturasDoCorretor.ts` abaixo são os da 1B, com `carteiraDe(corretorId, abertas)` e `devolucoesEmAbertoDe`. A 1E-b parte da integração depois do merge da 1D.

## Global Constraints

- **Pen antes do código, uma sessão por vez, com a vez dada pela orquestradora.** Só o `.pen` da worktree `dw-aprova-titular`, aberto no Pen app. O Pablo dá Ctrl+S na hora, e o dono daquela worktree commita, listando os nós. Nenhuma sessão edita ou commita o `design/dw-hub.pen` de outra worktree.
- **Fidelity:** o componente segue o nó lido com `bun fidelity:pen node <id> --depth 4`. A story traz dado fixo e `parameters: { fidelity: { pen: '<id>' } }`. A medição é `bun fidelity --pen <id>`, e a entrega fecha com `bun fidelity --group <g>` saindo com código 0. Divergência se resolve com token, nunca com valor arbitrário do Tailwind (`p-[18px]`); valor fora da escala no pen é achado contra o pen.
- **Pen no Windows:** exportar exige o Pen app aberto no `.pen` e `PENCIL_MCP_BIN="C:/Users/detup/AppData/Local/Programs/Pen/resources/app.asar.unpacked/out/mcp-server-windows-x64.exe"`.
- **API:**
  - Teste antes da implementação.
  - O import de token de DI leva o `biome-ignore` na linha de cima.
  - `biome check --write` só nos arquivos tocados. Depois dele, `git diff | grep "^+import type {"` não pode mostrar token de DI.
  - A bateria roda com `--sem-esperar`, de dentro de `packages/api`: `bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts <filtros> --timeout-arquivo 180 --sem-esperar`. Nunca `bun run test` na raiz.
- **Site:** as funções puras têm teste em `lib/hub/*.test.ts` (`bun test lib/hub`, de dentro de `packages/site`). Os componentes conectados seguem o padrão existente: `useLeitura`, `chamarApi`, `ErroDaApi`, e erro de ação no aviso flutuante `dwhub-erro dwhub-erro-flutuante` ou no `erro` do diálogo.
- **Textos ao usuário em português**, e os fixados abaixo vão como estão.
- Commits em inglês, conventional, sem `Co-Authored-By`, um por task.

## Decisões deste plano (aprovadas pela orquestradora em 24/09)

1. **A leitura da B08 ganha `etapa` (a etapa crua da negociação), `telefone` do cliente e `financiamento.processoId`.**
   - Hoje ela só traz a `situacao` derivada, que um pedido antigo pendente sobrepõe. Os botões dependem da etapa: troca e cancelamento em `INICIADA`/`FINANCIAMENTO_EM_ANDAMENTO`, aviso em `CONTRATO_ASSINADO`.
   - "Registrar contrato assinado" chama `/processos-caixa/:id/...`, que pede o id do processo.
   - O telefone vai completo: é a carteira dele (spec, decisão 14).
2. **A carteira do corretor (B04) ganha `telefone`.**
3. **WhatsApp na B08 (cabeçalho), na linha da B04 e no cabeçalho da B09.** O corretor não tem tela de cliente: `/dwhub/clientes/[id]` é só do `ADMIN_GERAL`. Essa tela fica para a fase 2 (registrado na spec).
   - O link é `https://wa.me/55<só dígitos>`, e sem telefone não há botão.
   - O telefone do cliente já vem com DDD (`CadastrarCliente` exige). Se alguém gravou com o 55, o link não o repete.
4. **A leitura da B09 ganha `negociacaoAtivaId`.** Hoje a B09 descobre a negociação do anexo pelos documentos que já existem (`itens.find(i => i.documento?.negociacaoId)`). Cliente só com documentos do onboarding não tem onde anexar a correção pedida. Com o id da negociação ativa, a linha "Devolvido: …" do onboarding ganha o "Anexar" certo (1B, lista da 1E).
5. **C02/C03 com o recorte de `AcessoAoDocumento`** (1B, ponto 3).
   - C03: a moldura só abre o documento da negociação atribuída ao correspondente, ou o do onboarding do cliente com negociação **ativa** dele.
   - C02: a lista de documentos do processo mostra os da negociação do processo e, se ela estiver ativa, os do onboarding.
   - A regra deixa de ser "qualquer negociação do cliente que passou por ele".
6. **"2ª tentativa" na C03** (1B, ponto 6). A tentativa exibida é 1 mais o número de devoluções do mesmo cliente e tipo feitas antes da criação do documento. "A anterior foi devolvida em" é a mais recente delas. Assim o reenvio do onboarding, que nasce como tentativa 1 no par da negociação, aparece como 2ª.
7. **A casca de diálogo vira componente compartilhado.** `Casca` (hoje privada em `admin/DialogosDoPedido.tsx`) vai para `components/hub/Dialogo.tsx` e passa a se chamar `Dialogo`. Os diálogos do titular passam a importá-la sem mudar nada visual: `bun fidelity --group titular` continua verde. Os diálogos da B08 usam a mesma casca.
8. **A escolha da unidade nova usa as rotas que o corretor já lê:** `GET /hub/admin/imoveis` (empreendimentos) e `GET /hub/admin/imoveis/:empreendimentoId?estado=DISPONIVEL` (unidades). O pen decide o formato. Por padrão são dois seletores no próprio diálogo: primeiro o empreendimento, depois a unidade.
9. **A A06 do administrador:**
   - "Avançar etapa" passa a mostrar o erro da API no aviso flutuante. Hoje a rejeição some calada.
   - "Cancelar negociação" passa a funcionar só em `CONTRATO_ASSINADO`, que é o que o Dono (hoje o admin) cancela, pela decisão 7a. Usa o mesmo diálogo de motivo da B08. Nas outras etapas o botão fica desligado.
10. **G04 nova no site**, a partir do pen `ANxCt`, na rota `/dwhub/alertas`, com "Alertas por e-mail" no menu do avatar para todo papel interno.
    - Os interruptores saem de um mapa de rótulos por tipo, que tem de cobrir `TIPOS_COM_PREFERENCIA` (há teste).
    - A G04 entra num grupo de fidelity novo, `perfil`.
11. **Os rótulos da G04 (1E-a):**
    - `PENDENCIA_DO_CORRESPONDENTE` → "O correspondente ou o banco pediu correção e a tarefa é sua" (1B, ponto 2);
    - `SOLICITACAO_ADMINISTRATIVA` → "Liberação de acesso esperando decisão" (1A: só a liberação sobrou);
    - `DESISTENCIA_AVISADA` → "Desistência avisada" / "O corretor avisou que o cliente quer desistir depois do contrato";
    - `NEGOCIACAO_CANCELADA` → "Negociação cancelada" / "Uma negociação sua foi cancelada";
    - o subtítulo "Os oito alertas previstos para o Hub" passa a "Os alertas do Hub", sem número, para não ficar velho a cada tipo novo.
12. **Textos de erro fixados.** Vivem num só mapa, `lib/hub/errosDaNegociacao.ts`, com teste:
    - `PEDIDO_ANTIGO_PENDENTE`: "Há um pedido antigo desta negociação esperando o administrador. Ele precisa decidi-lo antes."
    - `TROCA_COM_FINANCIAMENTO_VIVO`: "Com o processo aberto na Caixa, a troca de unidade não é possível."
    - `UNIDADE_INDISPONIVEL`: "Essa unidade não está mais disponível. Escolha outra."
    - `TROCA_PELA_MESMA_UNIDADE`: "Escolha uma unidade diferente da atual."
    - `ETAPA_NAO_ADMITE_TROCA`, `ETAPA_NAO_ADMITE_CANCELAMENTO`, `ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA`, `NEGOCIACAO_ENCERRADA`: "A negociação mudou de etapa. Atualize a página."
    - `PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO`: "O processo na Caixa foi aberto agora. Tente cancelar de novo."
    - `FINANCIAMENTO_SO_PELA_SINALIZACAO` (1D, decisão 14): "O financiamento começa quando o corretor sinaliza a documentação anexada."
    - `SEM_CORRESPONDENTE_DISPONIVEL` (1D, decisão 7): "Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o administrador."
    - `DOCUMENTACAO_INCOMPLETA` (orquestradora, 24/09): "Ainda faltam documentos obrigatórios (RG/CPF e comprovante de residência). Veja o que falta em Documentos do cliente."
    - `ENTRADA_INVALIDA`: "Escreva o motivo."
    - qualquer outro: "Não foi possível concluir. Tente de novo."
13. **Os botões da B08, pela etapa crua e pelo que a leitura já traz:**
    - "Trocar unidade": `etapa ∈ {INICIADA, FINANCIAMENTO_EM_ANDAMENTO}`, sem processo vivo (`financiamento === null`) e sem pedido antigo (`solicitacao === null`).
    - "Cancelar negociação": `etapa ∈ {INICIADA, FINANCIAMENTO_EM_ANDAMENTO}` e sem pedido antigo.
    - "Avisar o Dono que o cliente quer desistir": `etapa === CONTRATO_ASSINADO`.
    - 1E-b, "Documentação anexada": `etapa ∈ {INICIADA, FINANCIAMENTO_EM_ANDAMENTO}` e `financiamento === null`. Depois de um processo `RECUSADO`, o botão volta, como a 1D decidiu.
    - 1E-b, "Registrar contrato assinado": `financiamento?.etapa === 'CONTRATO_EMITIDO'`, que é o estado de onde `ProcessoCaixa` admite `CONTRATO_ASSINADO` (`TRANSICOES`).
    - Botão que não se aplica não aparece. Com pedido antigo pendente, troca e cancelamento aparecem desligados, com a dica do texto de `PEDIDO_ANTIGO_PENDENTE`.
14. **"Pedir ao admin" (B09, acesso depois do prazo) não muda nesta fase.** O pedido ainda vai ao admin, e o texto vira "Pedir ao Dono" na fase 2, junto com o papel.

## File Structure

**1E-a: API**

| Arquivo | O quê |
|---|---|
| `packages/api/src/hub/repositories/LeiturasDoHub.ts` | `etapa`, `telefone` em `NegociacaoDoCorretorLida`; `processoId` em `FinanciamentoDaNegociacaoLido`; `telefone` em `ClienteDoCorretorLido` |
| `packages/api/src/hub/repositories/DrizzleLeiturasDoCorretor.ts` | `etapaETelefone`; `processo_id` no financiamento; `telefone` na carteira |
| `packages/api/src/hub/repositories/DrizzleLeiturasDoHub.ts` | `negociacaoDoCorretor` junta `etapaETelefone` |
| `packages/api/src/hub/usecases/NegociacaoDoCorretor.ts`, `CarteiraDoCorretor.ts` | schemas |
| `packages/api/src/hub/usecases/NegociacaoDoCorretor.test.ts`, `CarteiraDoCorretor.test.ts` | testes |
| `packages/api/src/documento/usecases/ListarDocumentosDoCliente.ts` | `negociacaoAtivaId` |
| `packages/api/src/documento/usecases/Leituras.test.ts` | teste |
| `packages/api/src/hub/repositories/DrizzleLeiturasDoCorrespondente.ts` | recorte da C02/C03; tentativa da C03 |
| `packages/api/src/hub/usecases/DocumentoEmRevisao.test.ts`, `ProcessoDoCorrespondente.test.ts` | testes |

**1E-a: site**

| Arquivo | O quê |
|---|---|
| `packages/site/lib/hub/whatsapp.ts` (+ `.test.ts`) | `linkDoWhatsApp(telefone)` |
| `packages/site/lib/hub/errosDaNegociacao.ts` (+ `.test.ts`) | `mensagemDoErro(erro)` e o mapa da decisão 12 |
| `packages/site/lib/hub/acoesDaNegociacao.ts` (+ `.test.ts`) | `acoesDaNegociacao(leitura)`, a decisão 13 como função pura |
| `packages/site/lib/hub/alertas.ts` (+ `.test.ts`) | rótulos da G04 por tipo |
| `packages/site/components/hub/Dialogo.tsx` | a casca (movida de `admin/DialogosDoPedido.tsx`) |
| `packages/site/components/hub/admin/DialogosDoPedido.tsx` | importa `Dialogo` |
| `packages/site/components/hub/BotaoWhatsApp.tsx` (+ story) | o botão, pelo nó do pen |
| `packages/site/components/hub/corretor/DialogosDaNegociacao.tsx` (+ stories) | trocar, cancelar, avisar |
| `packages/site/components/hub/corretor/Negociacao.tsx` (+ story) | botões, WhatsApp, diálogos |
| `packages/site/components/hub/corretor/conectadas/NegociacaoConectada.tsx` | ligação |
| `packages/site/components/hub/corretor/Clientes.tsx`, `conectadas/ClientesConectada.tsx` (+ story) | WhatsApp na linha |
| `packages/site/components/hub/corretor/Documentos.tsx`, `conectadas/DocumentosConectada.tsx` (+ story) | WhatsApp no cabeçalho; anexo na negociação ativa |
| `packages/site/components/hub/admin/Negociacao.tsx`, `admin/conectadas/NegociacaoConectada.tsx` | erro do "Avançar etapa"; cancelar em `CONTRATO_ASSINADO` |
| `packages/site/components/hub/perfil/Alertas.tsx` (+ story), `perfil/conectadas/AlertasConectada.tsx` | G04 |
| `packages/site/app/dwhub/(protegido)/alertas/page.tsx` | rota |
| `packages/site/components/hub/menuDoPerfil.ts` | "Alertas por e-mail" |
| `packages/site/components/hub/catalogo.css` | o que o pen pedir (tokens) |
| `fidelity.config.json` | nós novos no grupo `corretor`; grupo `perfil` |

**1E-b** (depois da 1D): `corretor/Negociacao.tsx` e a conectada; `lib/hub/acoesDaNegociacao.ts`; `lib/hub/alertas.ts`; `correspondente/Disponibilidade.tsx` e a conectada.

---

## 1E-a

### Task 0: Worktree e schema

- [ ] **Step 1:** A partir da integração **depois do merge do #69**:

```bash
git -C C:/Users/detup/Desktop/dw-aprova fetch -q origin
git -C C:/Users/detup/Desktop/dw-aprova worktree add C:/Users/detup/Desktop/dw-aprova-fase1e -b feat/hub-sem-admin-fase-1e-a origin/integracao/2026-09-24
cd C:/Users/detup/Desktop/dw-aprova-fase1e && bun install
```

- [ ] **Step 2:** Copie `packages/api/.env.test.local` de outra worktree e troque **só** o `search_path` por `dw_aprova_fase_1e`. Depois, de dentro de `packages/api`, crie o schema com o script que confere o nome antes de agir (o mesmo usado nas fases anteriores, no scratchpad) e aplique as migrations:

```bash
bun --env-file=.env.test.local scripts/migrar-no-schema.ts < /dev/null
```

Expected: `schema "dw_aprova_fase_1e" em dia`.

- [ ] **Step 3: Linha de base** (com `--sem-esperar`):

```bash
bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/hub src/documento/usecases/Leituras --timeout-arquivo 180 --sem-esperar
```

Expected: verde, menos `ConfirmarAnexo.corrida` (Storage), se entrar no filtro. De `packages/site`: `bun test lib/hub`, verde.

---

### Task 1: A leitura da B08 e da B04 ganha etapa, telefone e processo

**Files:** os `hub/` da tabela da API (menos C02/C03).

- [ ] **Step 1: Testes**

Em `hub/usecases/NegociacaoDoCorretor.test.ts`, depois de `'documento devolvido vira a pendência com o corretor'`:

```ts
	it('traz a etapa crua da negociação e o telefone completo do cliente', async () => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos', telefone: '83999994821' })
		const negociacao = await criarNegociacao({
			clienteId: cliente.id,
			unidadeId: (await unidade()).id,
			corretorId: CORRETOR_ID,
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
		})

		const lida = await ler(negociacao.id)

		expect(lida.etapa).toBe('FINANCIAMENTO_EM_ANDAMENTO')
		expect(lida.telefone).toBe('83999994821')
	})

	it('o financiamento traz o id do processo vivo', async () => {
		const { negociacao } = await negociacaoDele()
		const processo = await criarProcesso({ negociacaoId: negociacao.id, abertoPor: CORRESPONDENTE_ID })

		const { financiamento } = await ler(negociacao.id)

		expect(financiamento?.processoId).toBe(processo.id)
	})
```

Em `hub/usecases/CarteiraDoCorretor.test.ts`, acrescente (use os helpers do arquivo, `ler` e `criarCliente`):

```ts
	it('a linha traz o telefone completo do cliente, para o WhatsApp', async () => {
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Ana Paula Santos', telefone: '83999994821' })
		await criarCliente({ corretorId: CORRETOR_ID, nome: 'Sem Telefone' })

		const { clientes } = await ler()

		expect(clientes.find(c => c.nome === 'Ana Paula Santos')?.telefone).toBe('83999994821')
		expect(clientes.find(c => c.nome === 'Sem Telefone')?.telefone).toBeNull()
	})
```

- [ ] **Step 2: Rodar e ver falhar**

`bun C:/Users/detup/Desktop/dw-aprova-ferramentas/bateria.ts src/hub/usecases/NegociacaoDoCorretor src/hub/usecases/CarteiraDoCorretor --timeout-arquivo 180 --sem-esperar`
Expected: FALHOU. `etapa`, `telefone` e `processoId` saem `undefined`, ou o `outputSchema` os corta.

- [ ] **Step 3: Tipos**

Em `hub/repositories/LeiturasDoHub.ts`:

```ts
import { etapaNegociacao } from '@shared/db/drizzle/schema'

/** A etapa crua da negociação — a B08 decide os botões por ela, não pela `situacao` derivada. */
export type EtapaDaNegociacaoLida = (typeof etapaNegociacao.enumValues)[number]
```

Acrescente os campos:
- em `ClienteDoCorretorLido`: `/** Completo: é a carteira dele (WhatsApp). */ telefone: string | null`;
- em `FinanciamentoDaNegociacaoLido`: `/** O processo vivo — "Registrar contrato assinado" chama por ele. */ processoId: string`;
- em `NegociacaoDoCorretorLida`: `etapa: EtapaDaNegociacaoLida` e `/** Completo, para o WhatsApp. */ telefone: string | null`.

- [ ] **Step 4: Consultas** (`DrizzleLeiturasDoCorretor.ts`)

1. Na CTE `carteira` de `carteiraDe`, acrescente `c.telefone,` depois de `c.cpf,`. No `select` final de `carteiraDoCorretor`, acrescente `carteira.telefone` e, no tipo da linha, `telefone: string | null`. No `map`, acrescente `telefone: linha.telefone`.
2. Em `financiamentoEPendencia`, acrescente `p.id as processo_id` ao `select` do processo, `processo_id: string` ao tipo e `processoId: p.processo_id` ao objeto `financiamento`.
3. Acrescente, depois de `negociacaoEhDele`:

```ts
/**
 * A etapa crua da negociação e o telefone do cliente — o que a B08 precisa para decidir os botões
 * e montar o WhatsApp (fase 1E). A negociação existe: `negociacaoEhDele` já respondeu.
 */
export async function etapaETelefone(
	negociacaoId: string,
): Promise<{ etapa: EtapaDaNegociacaoLida; telefone: string | null }> {
	const { rows } = await db.execute<{ etapa: EtapaDaNegociacaoLida; telefone: string | null }>(sql`
		select n.etapa::text as etapa, c.telefone
		from negociacao n join cliente c on c.id = n.cliente_id
		where n.id = ${negociacaoId}
	`)
	const linha = rows[0]
	if (!linha) throw new Error(`negociação ${negociacaoId} sumiu entre a checagem e a leitura`)
	return linha
}
```

(e `type EtapaDaNegociacaoLida` no import de `./LeiturasDoHub`).

Em `DrizzleLeiturasDoHub.ts`, `negociacaoDoCorretor` passa a ser:

```ts
	async negociacaoDoCorretor(corretorId: string, id: string) {
		if (!(await doCorretor.negociacaoEhDele(corretorId, id))) return null
		const base = await this.detalheDaNegociacao(id)
		if (!base) return null
		const { financiamento, pendencia } = await doCorretor.financiamentoEPendencia(id)
		const { etapa, telefone } = await doCorretor.etapaETelefone(id)
		return { ...base, etapa, telefone, financiamento, pendencia }
	}
```

- [ ] **Step 5: Schemas**

Em `NegociacaoDoCorretor.ts`, acrescente `import { etapaNegociacao } from '@shared/db/drizzle/schema'` e, dentro do `.extend({...})`:

```ts
	etapa: z.enum(etapaNegociacao.enumValues),
	telefone: z.string().nullable(),
```

E, no objeto `financiamento`, `processoId: z.string(),`.

Em `CarteiraDoCorretor.ts`, na linha do cliente: `telefone: z.string().nullable(),`.

- [ ] **Step 6: Rodar e ver passar**, com o mesmo filtro, mais `src/hub/usecases/VisaoGeralCorretor`.

- [ ] **Step 7:** biome nos arquivos tocados, `bun run tsc` (api), commit:

```bash
git commit -m "feat(hub): give the broker reads the raw stage, the client phone and the live process id"
```

---

### Task 2: A B09 sabe a negociação ativa do cliente

**Files:** `documento/usecases/ListarDocumentosDoCliente.ts`, `documento/usecases/Leituras.test.ts`.

- [ ] **Step 1: Teste**

Em `Leituras.test.ts`, dentro de `describe('ListarDocumentosDoCliente — B09', ...)`:

```ts
		/** Cliente só com documentos do onboarding: a B09 precisa saber onde anexar a correção. */
		it('traz a negociação ativa do cliente, e nula depois de encerrada', async () => {
			expect((await listarDoCliente(corretor)).negociacaoAtivaId).toBe(negociacaoId)

			await encerrarANegociacao()

			expect((await listarDoCliente(corretor)).negociacaoAtivaId).toBeNull()
		})
```

(`encerrarANegociacao` é o helper que a 1B criou neste arquivo.)

- [ ] **Step 2: Ver falhar** (`src/documento/usecases/Leituras`): `negociacaoAtivaId` é `undefined`.

- [ ] **Step 3:** Em `ListarDocumentosDoClienteOutputSchema`, acrescente:

```ts
	/**
	 * A negociação ativa do cliente, onde o anexo do corretor pendura. A B09 não pode deduzi-la dos
	 * documentos: o cliente que só tem documentos do onboarding não tem nenhum com negociação.
	 */
	negociacaoAtivaId: z.string().nullable(),
```

E, no `return` do `handle`:

```ts
			negociacaoAtivaId: (await this.negociacoes.findAtivaDoCliente(cliente.id.value, ctx.tx))?.id.value ?? null,
```

- [ ] **Step 4: Ver passar**, commit `feat(documento): tell the B09 which negotiation is active`.

---

### Task 3: C02/C03 com o recorte do acesso, e a 2ª tentativa na C03

**Files:** `hub/repositories/DrizzleLeiturasDoCorrespondente.ts`, `hub/usecases/DocumentoEmRevisao.test.ts`, `hub/usecases/ProcessoDoCorrespondente.test.ts`.

- [ ] **Step 1: Testes da C03** (em `DocumentoEmRevisao.test.ts`, com os helpers do arquivo):

```ts
	it(
		'documento de uma negociação antiga do cliente, de outro correspondente, não abre',
		async () => {
			const outro = await criarCorrespondente()
			const { c } = await criarProcessoCompleto({ correspondenteId: CORRESPONDENTE_ID, corretorId: CORRETOR_ID })
			const antiga = await criarNegociacao({
				clienteId: c.id,
				unidadeId: (await criarUnidade((await criarEmpreendimento()).id)).id,
				corretorId: CORRETOR_ID,
				correspondenteId: outro.id,
				etapa: 'CANCELADA',
				encerradaEm: diasAtras(30, AGORA),
				motivoEncerramento: 'cliente desistiu',
			})
			const daAntiga = await criarDocumento({
				clienteId: c.id,
				negociacaoId: antiga.id,
				tipo: 'RG_CPF',
				situacao: 'APROVADO',
			})

			expect(await erroDe(ler(daAntiga.id))).toMatchObject({ code: 'DOCUMENTO_NAO_ENCONTRADO' })
		},
		LENTO,
	)

	it(
		'documento do onboarding abre com a negociação dele ativa, e não depois de encerrada',
		async () => {
			const { c, n } = await criarProcessoCompleto({ correspondenteId: CORRESPONDENTE_ID, corretorId: CORRETOR_ID })
			const doOnboarding = await criarDocumento({ clienteId: c.id, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' })

			expect((await ler(doOnboarding.id)).id).toBe(doOnboarding.id)

			await db
				.update(negociacao)
				.set({ etapa: 'CANCELADA', encerradaEm: AGORA, acessoCorretorAte: AGORA, motivoEncerramento: 'desistiu' })
				.where(eq(negociacao.id, n.id))

			expect(await erroDe(ler(doOnboarding.id))).toMatchObject({ code: 'DOCUMENTO_NAO_ENCONTRADO' })
		},
		LENTO,
	)

	it(
		'o reenvio da correção do onboarding é a 2ª tentativa, com a data da devolução',
		async () => {
			const { c, n } = await criarProcessoCompleto({ correspondenteId: CORRESPONDENTE_ID, corretorId: CORRETOR_ID })
			await criarDocumento({
				clienteId: c.id,
				tipo: 'RG_CPF',
				situacao: 'DEVOLVIDO',
				revisadoEm: diasAtras(3, AGORA),
				revisadoPor: CORRESPONDENTE_ID,
				motivoDevolucao: 'foto cortada',
			})
			const reenvio = await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'RG_CPF',
				situacao: 'AGUARDANDO_REVISAO',
				anexadoPor: CORRETOR_ID,
				origem: 'WHATSAPP',
			})

			const lido = await ler(reenvio.id)

			expect(lido.tentativa).toBe(2)
			expect(lido.anteriorDevolvidaEm).toEqual(diasAtras(3, AGORA))
		},
		LENTO,
	)
```

Acrescente os imports que faltarem, sempre de `@test/support`, `@shared/db/drizzle` e `drizzle-orm`: `criarNegociacao`, `criarUnidade`, `criarEmpreendimento`, `db`, `negociacao` (schema), `eq`. O `erroDe` vem de `@test/support/erro`. Os casos antigos do arquivo continuam valendo.

Em `ProcessoDoCorrespondente.test.ts`:

```ts
	it(
		'a lista de documentos do processo não traz os de outra negociação do mesmo cliente',
		async () => {
			const { c, n, p } = await criarProcessoCompleto({ correspondenteId: CORRESPONDENTE_ID, corretorId: CORRETOR_ID })
			const antiga = await criarNegociacao({
				clienteId: c.id,
				unidadeId: (await criarUnidade((await criarEmpreendimento()).id)).id,
				corretorId: CORRETOR_ID,
				etapa: 'CANCELADA',
				encerradaEm: diasAtras(30),
				motivoEncerramento: 'cliente desistiu',
			})
			await criarDocumento({ clienteId: c.id, negociacaoId: antiga.id, tipo: 'FGTS', situacao: 'APROVADO' })
			await criarDocumento({ clienteId: c.id, negociacaoId: n.id, tipo: 'RG_CPF', situacao: 'APROVADO' })
			await criarDocumento({ clienteId: c.id, tipo: 'CONTRACHEQUE', situacao: 'AGUARDANDO_REVISAO' })

			const { documentos } = await ler(p.id)

			expect(documentos.map(d => d.tipo).sort()).toEqual(['CONTRACHEQUE', 'RG_CPF'])
		},
		LENTO,
	)
```

(`ler` aqui é o helper do arquivo para `ProcessoDoCorrespondente`; ajuste o nome se for outro.)

- [ ] **Step 2: Ver falhar** (`src/hub/usecases/DocumentoEmRevisao src/hub/usecases/ProcessoDoCorrespondente`).

- [ ] **Step 3: As consultas.** Em `DrizzleLeiturasDoCorrespondente.ts`:

1. Acrescente o import de `ETAPAS_ENCERRADAS` (`@shared/db/drizzle/schema`) e:

```ts
const ENCERRADAS = sql.raw(ETAPAS_ENCERRADAS.map(etapa => `'${etapa}'`).join(', '))
```

2. Em `processoDoCorrespondente`, o `select` do processo passa a trazer também `n.id as negociacao_id` e `n.etapa not in (${ENCERRADAS}) as negociacao_ativa` (com os campos no tipo da linha). Depois do `if (!p) return null`, acrescente:

```ts
	/**
	 * Os documentos que este processo mostra: os da negociação dele e, com ela ativa, os do
	 * onboarding do cliente — o mesmo recorte de `AcessoAoDocumento`. Documento de outra negociação
	 * do mesmo cliente não é deste processo.
	 */
	const doProcesso = sql`(d.negociacao_id = ${p.negociacao_id}${
		p.negociacao_ativa ? sql` or d.negociacao_id is null` : sql``
	})`
```

   As três consultas de documento da função passam a usar o alias `d` (`from documento d`) e o `and ${doProcesso}` junto de `d.cliente_id = ${p.cliente_id}`: a lista (`select distinct on (tipo) …`), a contagem e o "último anexado por".

3. Em `documentoEmRevisao`, troque o `exists` do fim por:

```sql
			and (
				exists (
					select 1 from negociacao n where n.id = d.negociacao_id and n.correspondente_id = ${correspondenteId}
				)
				or (
					d.negociacao_id is null and exists (
						select 1 from negociacao n
						where n.cliente_id = d.cliente_id and n.correspondente_id = ${correspondenteId}
							and n.etapa not in (${ENCERRADAS})
					)
				)
			)
```

   E troque a subconsulta `anterior_devolvida_em` e o uso de `d.tentativa` por:

```sql
					(select count(*) from documento ant
						where ant.cliente_id = d.cliente_id and ant.tipo = d.tipo and ant.id <> d.id
						and ant.situacao = 'DEVOLVIDO'
						and coalesce(ant.revisado_em, ant.created_at) <= d.created_at)::int + 1 as tentativa,
					(select max(coalesce(ant.revisado_em, ant.updated_at)) from documento ant
						where ant.cliente_id = d.cliente_id and ant.tipo = d.tipo and ant.id <> d.id
						and ant.situacao = 'DEVOLVIDO'
						and coalesce(ant.revisado_em, ant.created_at) <= d.created_at) as anterior_devolvida_em,
```

   Tire `d.tentativa` da lista de colunas. O comentário da subconsulta passa a dizer: "A tentativa conta as devoluções do mesmo cliente e tipo feitas antes deste documento — em qualquer par, porque a correção do onboarding volta anexada na negociação (fase 1E, decisão 6)." O retorno continua `tentativa: Number(d.tentativa)` e `anteriorDevolvidaEm: d.tentativa > 1 ? … : null`.

- [ ] **Step 4: Ver passar** (os dois arquivos, mais `src/hub/usecases/VisaoGeralCorrespondente`), commit `fix(hub): scope the correspondent document reads like document access`.

---

### Task 4: Funções puras do site

**Files:** `packages/site/lib/hub/whatsapp.ts`, `errosDaNegociacao.ts`, `acoesDaNegociacao.ts`, `alertas.ts`, cada um com `.test.ts`.

- [ ] **Step 1: Testes**

`lib/hub/whatsapp.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { linkDoWhatsApp } from './whatsapp'

describe('hub · link do WhatsApp', () => {
	it('monta wa.me com o 55 e só os dígitos', () => {
		expect(linkDoWhatsApp('(83) 99999-4821')).toBe('https://wa.me/5583999994821')
	})
	it('não repete o 55 de quem já gravou com ele', () => {
		expect(linkDoWhatsApp('+55 83 99999-4821')).toBe('https://wa.me/5583999994821')
	})
	it('sem telefone, ou curto demais para ter DDD, não há link', () => {
		expect(linkDoWhatsApp(null)).toBeNull()
		expect(linkDoWhatsApp('')).toBeNull()
		expect(linkDoWhatsApp('99994821')).toBeNull()
	})
})
```

`lib/hub/errosDaNegociacao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemDoErro } from './errosDaNegociacao'

describe('hub · texto do erro das ações da negociação', () => {
	it('os textos fixados pelas fases 1A–1D', () => {
		expect(mensagemDoErro(new ErroDaApi(409, 'FINANCIAMENTO_SO_PELA_SINALIZACAO'))).toBe(
			'O financiamento começa quando o corretor sinaliza a documentação anexada.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'SEM_CORRESPONDENTE_DISPONIVEL'))).toBe(
			'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o administrador.',
		)
		expect(mensagemDoErro(new ErroDaApi(409, 'DOCUMENTACAO_INCOMPLETA'))).toBe(
			'Ainda faltam documentos obrigatórios (RG/CPF e comprovante de residência). Veja o que falta em Documentos do cliente.',
		)
	})
	it('código sem texto próprio, ou erro que não é da API, cai no genérico', () => {
		expect(mensagemDoErro(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe('Não foi possível concluir. Tente de novo.')
		expect(mensagemDoErro(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})
})
```

`lib/hub/acoesDaNegociacao.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { acoesDaNegociacao } from './acoesDaNegociacao'

const base = { etapa: 'INICIADA' as const, financiamento: null, solicitacao: null }

describe('hub · ações da B08 pela etapa (fase 1E, decisão 13)', () => {
	it('em INICIADA sem processo: trocar e cancelar, sem aviso', () => {
		expect(acoesDaNegociacao(base)).toEqual({
			trocar: 'ligado',
			cancelar: 'ligado',
			avisarDesistencia: false,
		})
	})
	it('com processo vivo, a troca some; cancelar continua', () => {
		expect(acoesDaNegociacao({ ...base, etapa: 'FINANCIAMENTO_EM_ANDAMENTO', financiamento: { etapa: 'EM_ANALISE' } }))
			.toEqual({ trocar: 'oculto', cancelar: 'ligado', avisarDesistencia: false })
	})
	it('com pedido antigo pendente, troca e cancelamento aparecem desligados', () => {
		expect(acoesDaNegociacao({ ...base, solicitacao: { tipo: 'CANCELAMENTO' } })).toEqual({
			trocar: 'desligado',
			cancelar: 'desligado',
			avisarDesistencia: false,
		})
	})
	it('em CONTRATO_ASSINADO, só o aviso ao Dono', () => {
		expect(acoesDaNegociacao({ ...base, etapa: 'CONTRATO_ASSINADO' })).toEqual({
			trocar: 'oculto',
			cancelar: 'oculto',
			avisarDesistencia: true,
		})
	})
	it('encerrada, nada', () => {
		for (const etapa of ['IMOVEL_ENTREGUE', 'CANCELADA'] as const)
			expect(acoesDaNegociacao({ ...base, etapa })).toEqual({
				trocar: 'oculto',
				cancelar: 'oculto',
				avisarDesistencia: false,
			})
	})
})
```

`lib/hub/alertas.test.ts`:

```ts
import { describe, expect, it } from 'bun:test'
import { ALERTAS, TIPOS_DA_G04 } from './alertas'

describe('hub · G04', () => {
	/** Espelha `TIPOS_COM_PREFERENCIA` da API; um tipo novo lá sem rótulo aqui sumiria da tela. */
	it('todo tipo configurável tem rótulo', () => {
		for (const tipo of TIPOS_DA_G04) expect(ALERTAS[tipo]?.titulo).toBeTruthy()
	})
	it('o rótulo novo da pendência (fase 1B)', () => {
		expect(ALERTAS.PENDENCIA_DO_CORRESPONDENTE.detalhe).toBe(
			'O correspondente ou o banco pediu correção e a tarefa é sua',
		)
	})
})
```

- [ ] **Step 2: Ver falhar** (`bun test lib/hub`, de `packages/site`): os módulos não existem.

- [ ] **Step 3: Implementação**

`lib/hub/whatsapp.ts`:

```ts
/**
 * O link do WhatsApp do cliente (`https://wa.me/55…`), ou null sem telefone utilizável. O telefone
 * vem com DDD (`CadastrarCliente` exige); quem gravou com o 55 não ganha um segundo.
 */
export function linkDoWhatsApp(telefone: string | null | undefined): string | null {
	const digitos = (telefone ?? '').replace(/\D/g, '')
	const semPais = digitos.startsWith('55') && digitos.length > 11 ? digitos.slice(2) : digitos
	return semPais.length >= 10 ? `https://wa.me/55${semPais}` : null
}
```

`lib/hub/errosDaNegociacao.ts`:

```ts
import { ErroDaApi } from './api'

/** Fase 1E, decisão 12: os textos das ações da negociação, num lugar só. */
const MENSAGEM: Record<string, string> = {
	PEDIDO_ANTIGO_PENDENTE: 'Há um pedido antigo desta negociação esperando o administrador. Ele precisa decidi-lo antes.',
	TROCA_COM_FINANCIAMENTO_VIVO: 'Com o processo aberto na Caixa, a troca de unidade não é possível.',
	UNIDADE_INDISPONIVEL: 'Essa unidade não está mais disponível. Escolha outra.',
	TROCA_PELA_MESMA_UNIDADE: 'Escolha uma unidade diferente da atual.',
	ETAPA_NAO_ADMITE_TROCA: 'A negociação mudou de etapa. Atualize a página.',
	ETAPA_NAO_ADMITE_CANCELAMENTO: 'A negociação mudou de etapa. Atualize a página.',
	ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA: 'A negociação mudou de etapa. Atualize a página.',
	NEGOCIACAO_ENCERRADA: 'A negociação mudou de etapa. Atualize a página.',
	PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO: 'O processo na Caixa foi aberto agora. Tente cancelar de novo.',
	FINANCIAMENTO_SO_PELA_SINALIZACAO: 'O financiamento começa quando o corretor sinaliza a documentação anexada.',
	SEM_CORRESPONDENTE_DISPONIVEL:
		'Nenhum correspondente está disponível agora. A documentação continua anexada e nada foi alterado. Tente de novo mais tarde ou avise o administrador.',
	DOCUMENTACAO_INCOMPLETA:
		'Ainda faltam documentos obrigatórios (RG/CPF e comprovante de residência). Veja o que falta em Documentos do cliente.',
	ENTRADA_INVALIDA: 'Escreva o motivo.',
}

const GENERICA = 'Não foi possível concluir. Tente de novo.'

export function mensagemDoErro(erro: unknown): string {
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? GENERICA) : GENERICA
}
```

`lib/hub/acoesDaNegociacao.ts`:

```ts
export type EtapaDaNegociacao = 'INICIADA' | 'FINANCIAMENTO_EM_ANDAMENTO' | 'CONTRATO_ASSINADO' | 'IMOVEL_ENTREGUE' | 'CANCELADA'
export type EstadoDoBotao = 'ligado' | 'desligado' | 'oculto'

export interface LeituraParaAcoes {
	etapa: EtapaDaNegociacao
	financiamento: { etapa: string } | null
	solicitacao: { tipo: string } | null
}

const ANTES_DO_CONTRATO: ReadonlySet<EtapaDaNegociacao> = new Set(['INICIADA', 'FINANCIAMENTO_EM_ANDAMENTO'])

/**
 * Os botões da B08 (fase 1E, decisão 13). A etapa é a crua: a `situacao` derivada esconde a etapa
 * quando há pedido antigo. Pedido antigo pendente desliga troca e cancelamento, que o domínio
 * recusaria (`PEDIDO_ANTIGO_PENDENTE`); processo vivo esconde a troca.
 */
export function acoesDaNegociacao(leitura: LeituraParaAcoes): {
	trocar: EstadoDoBotao
	cancelar: EstadoDoBotao
	avisarDesistencia: boolean
} {
	const antes = ANTES_DO_CONTRATO.has(leitura.etapa)
	const pedido = leitura.solicitacao !== null
	return {
		trocar: !antes || leitura.financiamento !== null ? 'oculto' : pedido ? 'desligado' : 'ligado',
		cancelar: !antes ? 'oculto' : pedido ? 'desligado' : 'ligado',
		avisarDesistencia: leitura.etapa === 'CONTRATO_ASSINADO',
	}
}
```

`lib/hub/alertas.ts`:

```ts
/** Espelho de `TIPOS_COM_PREFERENCIA` (api, `shared/notificacao/enums.ts`), na ordem do pen. */
export const TIPOS_DA_G04 = [
	'DOCUMENTO_PARA_REVISAR',
	'PENDENCIA_DO_CORRESPONDENTE',
	'INTERESSE_NOVO',
	'SOLICITACAO_ADMINISTRATIVA',
	'PROCESSO_PARADO',
	'RETORNO_DA_CAIXA',
	'CLIENTE_SEM_CONTATO',
	'CONSULTA_DE_CREDITO',
	'DESISTENCIA_AVISADA',
	'NEGOCIACAO_CANCELADA',
] as const
export type TipoDaG04 = (typeof TIPOS_DA_G04)[number]

/** Os rótulos da G04 (pen `ANxCt`; fase 1E, decisão 11). */
export const ALERTAS: Record<TipoDaG04, { titulo: string; detalhe: string }> = {
	DOCUMENTO_PARA_REVISAR: { titulo: 'Documento para revisar', detalhe: 'Um arquivo foi anexado e espera sua revisão' },
	PENDENCIA_DO_CORRESPONDENTE: {
		titulo: 'Pendência do correspondente',
		detalhe: 'O correspondente ou o banco pediu correção e a tarefa é sua',
	},
	INTERESSE_NOVO: { titulo: 'Interesse novo', detalhe: 'Um cliente marcou interesse numa unidade sua' },
	SOLICITACAO_ADMINISTRATIVA: { titulo: 'Solicitação administrativa', detalhe: 'Liberação de acesso esperando decisão' },
	PROCESSO_PARADO: { titulo: 'Processo parado', detalhe: 'Sem movimento há mais dias que o limite' },
	RETORNO_DA_CAIXA: { titulo: 'Retorno da Caixa', detalhe: 'Exigência, aprovação, recusa ou contrato' },
	CLIENTE_SEM_CONTATO: { titulo: 'Cliente sem contato', detalhe: 'Passou do prazo desde o último registro' },
	CONSULTA_DE_CREDITO: {
		titulo: 'Consulta de crédito',
		detalhe: 'Resultado da consulta de um cliente seu, quando sai depois do cadastro',
	},
	DESISTENCIA_AVISADA: {
		titulo: 'Desistência avisada',
		detalhe: 'O corretor avisou que o cliente quer desistir depois do contrato',
	},
	NEGOCIACAO_CANCELADA: { titulo: 'Negociação cancelada', detalhe: 'Uma negociação sua foi cancelada' },
}
```

A lista não importa a API (site e API sobem separados). O teste de `alertas` compara com esta lista. Quando a API ganhar tipo novo (`PROCESSO_ATRIBUIDO` na 1D), o `PUT` recusa um corpo sem ele (`z.record` exige todos). Por isso a 1E-b acrescenta a linha no mesmo PR que acompanha a 1D, e a conectada da G04 (Task 11) monta o corpo a partir do que o `GET` devolveu, não desta lista.

- [ ] **Step 4: Ver passar** (`bun test lib/hub`), `bun run tsc` (site), commit `feat(site): add the WhatsApp link, the negotiation error texts, the B08 action rules and the G04 labels`.

---

### Task 5: A casca de diálogo compartilhada

**Files:** `packages/site/components/hub/Dialogo.tsx` (novo), `admin/DialogosDoPedido.tsx`.

- [ ] **Step 1:** Mova `CascaProps` e `Casca` de `admin/DialogosDoPedido.tsx` para `components/hub/Dialogo.tsx`, exportando `DialogoProps` e `Dialogo`. O tipo de `topo` vira `number`: cada diálogo novo traz o seu, e o CSS de `data-topo` ganha o valor na Task 7. Imports: `AreaDeTexto` não; só `Botao`, `LucideIcon`, `ReactNode`.
- [ ] **Step 2:** Em `DialogosDoPedido.tsx`, troque `Casca` por `Dialogo` (import de `'../Dialogo'`) e remova a definição local.
- [ ] **Step 3:** `bun run tsc` (site); `bun fidelity --group titular` com saída 0 (nada visual muda). Commit `refactor(site): share the dialog shell`.

---

### Task 6: Pen: diálogos e botões da B08, WhatsApp, linhas da G04 (vez com a orquestradora)

**Files:** `design/dw-hub.pen` **da worktree `dw-aprova-titular`** (commit do dono daquela worktree, com Ctrl+S do Pablo na hora).

Peça a vez à orquestradora. O que cada nó precisa ter:

- [ ] **B08 (`P8i5D`), estados do cabeçalho:** "Trocar unidade" (secundário, `Repeat`) e "Cancelar negociação" (secundário, `CircleX`) no lugar dos dois "Pedir …". Mais uma variante da B08 em `CONTRATO_ASSINADO`, só com "Avisar o Dono que o cliente quer desistir" (secundário, ícone de aviso). O botão de WhatsApp fica no cabeçalho, ao lado dos outros.
- [ ] **Diálogo "Trocar unidade"** (sobre a B08, na casca `rH3fM`), com:
  - título "Trocar unidade" e subtítulo com a unidade atual;
  - dois seletores ("Empreendimento", "Unidade disponível");
  - área de texto "Motivo (fica na auditoria)";
  - a nota "Trocar de unidade não aprova o crédito para ela: a análise do banco continua valendo para a unidade nova" (spec, decisão 8);
  - rodapé "Cancelar" / "Trocar unidade";
  - um estado com erro (texto em `dwhub-erro`).
- [ ] **Diálogo "Cancelar negociação"**, com:
  - ícone `danger`, título "Cancelar negociação" e subtítulo com cliente e unidade;
  - motivo obrigatório;
  - a nota "A unidade volta a ficar disponível. Se houver processo aberto na Caixa, ele é encerrado e o correspondente é avisado.";
  - rodapé "Voltar" / "Cancelar negociação".
- [ ] **Diálogo "Avisar o Dono que o cliente quer desistir"**, com:
  - ícone `warn`;
  - motivo obrigatório;
  - a nota "O Dono é avisado e decide o cancelamento. Nada muda na negociação agora.";
  - rodapé "Voltar" / "Avisar o Dono".
- [ ] **WhatsApp:** o botão (ícone `MessageCircle`, rótulo "WhatsApp") na B08, na linha da B04 (`nHnV7`, coluna nova sem título, ou ícone na célula do nome, como o pen preferir) e no cabeçalho da B09 (`UpAcZ`).
- [ ] **G04 (`ANxCt`):**
  - linhas novas "Desistência avisada" e "Negociação cancelada", com os textos da decisão 11;
  - detalhe de "Pendência do correspondente" e de "Solicitação administrativa" trocados;
  - subtítulo "Os alertas do Hub".
- [ ] **Depois do Ctrl+S:** exporte os alvos (`bun fidelity:pen export <ids>`, com `PENCIL_MCP_BIN`) e anote os ids dos nós novos no PR e no `fidelity.config.json`: os nós da B08 e dos diálogos no grupo `corretor`, e o `ANxCt` num grupo novo, `perfil`.

---

### Task 7: Os componentes da B08, pelos nós da Task 6

**Files:** `components/hub/corretor/DialogosDaNegociacao.tsx` (+ `DialogosDaNegociacao.stories.tsx`), `corretor/Negociacao.tsx` (+ story), `components/hub/BotaoWhatsApp.tsx` (+ story), `catalogo.css`.

- [ ] **Step 1:** Leia cada nó: `bun fidelity:pen node <id> --depth 4`.
- [ ] **Step 2: `BotaoWhatsApp`.** Props `{ telefone: string | null }`. Sem link (`linkDoWhatsApp` nulo), não renderiza. Com link, é um `<a href target="_blank" rel="noopener noreferrer">` com as classes do botão secundário (`Botao` não tem `href`), ícone e rótulo do nó.
- [ ] **Step 3: `DialogosDaNegociacao.tsx`.** Três componentes sobre `Dialogo` (Task 5):
  - `TrocarUnidade` — props:
    - `unidadeAtual: string`
    - `empreendimentos: { id: string; nome: string }[]`
    - `empreendimentoId: string | null`
    - `unidades: { id: string; rotulo: string }[]`
    - `unidadeNovaId: string | null`
    - `motivo: string`
    - `enviando?: boolean`
    - `erro?: string`
    - `aoEscolherEmpreendimento`, `aoEscolherUnidade`, `aoMudarMotivo`, `aoCancelar`, `aoConfirmar`

    O primário fica desligado sem unidade, sem motivo (`trim`) ou enviando.
  - `CancelarNegociacao` — props: `cliente: string`, `unidade: string`, `motivo`, `enviando?`, `erro?`, `aoMudarMotivo`, `aoVoltar`, `aoConfirmar`.
  - `AvisarDesistencia` — mesmas props da `CancelarNegociacao`.

  Textos, ícones, tons e `data-topo` saem do nó. O `data-topo` novo ganha regra em `catalogo.css`, ao lado dos existentes, com token. Uma story por diálogo, com dado fixo e `parameters: { fidelity: { pen: '<id do nó>' } }`.
- [ ] **Step 4: `Negociacao.tsx`.** Troque `podePedir`, `aoPedirCancelamento` e `aoPedirTroca` por:

```ts
	acoes: { trocar: EstadoDoBotao; cancelar: EstadoDoBotao; avisarDesistencia: boolean }
	/** Dica do botão desligado (pedido antigo pendente). */
	dicaDesligado?: string
	telefone: string | null
	aoTrocar?: () => void
	aoCancelar?: () => void
	aoAvisarDesistencia?: () => void
	/** O diálogo aberto, desenhado por cima da tela. */
	dialogo?: ReactNode
```

  Renderize os botões conforme `acoes` (oculto não renderiza; desligado com `desabilitado` e `title={dicaDesligado}`) e o `BotaoWhatsApp`. O `dialogo` entra depois de `Colunas`. A story `Padrao` continua medindo o `P8i5D`. As novas (`ContratoAssinado`, `ComPedidoAntigo`) medem os nós da Task 6.
- [ ] **Step 5:** `bun fidelity --pen P8i5D` e `--pen` de cada nó novo, com código 0. Commit `feat(site): draw the B08 actions, the three negotiation dialogs and the WhatsApp button`.

---

### Task 8: A B08 ligada

**Files:** `components/hub/corretor/conectadas/NegociacaoConectada.tsx`.

- [ ] **Step 1: O tipo da leitura** ganha `etapa: EtapaDaNegociacao`, `telefone: string | null` e `financiamento.processoId: string` (Task 1).
- [ ] **Step 2: Estado e chamadas**, no componente:

```ts
	type Aberto = 'trocar' | 'cancelar' | 'avisar' | null
	const [aberto, setAberto] = useState<Aberto>(null)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)
	const [erro, setErro] = useState<string | undefined>()
	const [empreendimentoId, setEmpreendimentoId] = useState<string | null>(null)
	const [unidadeNovaId, setUnidadeNovaId] = useState<string | null>(null)
	const empreendimentos = useLeitura<{ empreendimentos: { id: string; nome: string; publicado: boolean }[] }>(
		aberto === 'trocar' ? '/hub/admin/imoveis' : null,
	)
	const unidades = useLeitura<{ unidades: { id: string; bloco: string; numero: string }[] }>(
		aberto === 'trocar' && empreendimentoId ? `/hub/admin/imoveis/${empreendimentoId}?estado=DISPONIVEL` : null,
	)

	function abrir(qual: Exclude<Aberto, null>) {
		setAberto(qual)
		setMotivo('')
		setErro(undefined)
		setEmpreendimentoId(null)
		setUnidadeNovaId(null)
	}

	async function enviar(caminho: string, corpo: Record<string, string>) {
		setEnviando(true)
		setErro(undefined)
		try {
			await chamarApi(caminho, { metodo: 'POST', corpo })
			setAberto(null)
			leitura.recarregar()
		} catch (e) {
			setErro(mensagemDoErro(e))
		} finally {
			setEnviando(false)
		}
	}
```

  `useLeitura` com caminho `null` não busca nada. Se hoje ele não aceita `null`, acrescente isso a `lib/hub/api.ts` (`useLeitura<T>(caminho: string | null)`, estado `'carregando'` enquanto nulo), com teste em `api.test.ts`.

  As três chamadas:
  - `enviar(\`/negociacoes/${id}/troca-de-unidade\`, { unidadeNovaId, motivo: motivo.trim() })`
  - `enviar(\`/negociacoes/${id}/cancelamento\`, { motivo: motivo.trim() })`
  - `enviar(\`/negociacoes/${id}/aviso-de-desistencia\`, { motivo: motivo.trim() })`

  O aviso de desistência não muda a negociação, mas fechar o diálogo e recarregar é inofensivo.
- [ ] **Step 3: As props:**
  - `acoes={acoesDaNegociacao(leitura.dados)}`
  - `dicaDesligado={mensagemDoErro(new ErroDaApi(409, 'PEDIDO_ANTIGO_PENDENTE'))}`
  - `telefone={leitura.dados.telefone}`
  - os três `ao…` com `abrir(...)`
  - `dialogo` com o componente do diálogo aberto; a unidade é rotulada `${bloco} · ${numero}`, e só os empreendimentos `publicado`
  - apague o comentário "Desligado sempre, por ora" e o `podePedir`
- [ ] **Step 4:** `bun run tsc` (site). Verifique no Storybook que a story conectada não existe (o padrão do projeto é story só no componente puro). Commit `feat(site): wire the B08 swap, cancel and withdrawal warning`.

---

### Task 9: B04 e B09, WhatsApp e a correção do onboarding

**Files:** `corretor/Clientes.tsx`, `corretor/conectadas/ClientesConectada.tsx`, `corretor/Documentos.tsx`, `corretor/conectadas/DocumentosConectada.tsx` (+ stories).

- [ ] **Step 1: B04.** `ClienteDoCorretor` ganha `telefone: string | null`. A linha renderiza o `BotaoWhatsApp`, na forma do nó da Task 6. A conectada passa `telefone: c.telefone`. A story ganha o telefone nos dados fixos e continua medindo `nHnV7`.
- [ ] **Step 2: B09, cabeçalho.** `DocumentosDoClienteProps` ganha `telefone: string | null`, e o `Cabecalho` recebe o `BotaoWhatsApp` como filho.
  - A leitura `GET /clientes/:id/documentos` não traz telefone. A conectada busca junto `GET /hub/corretor/clientes` e acha o cliente pelo id.
  - A carteira tem teto de 50 linhas (`limit 50`, `DrizzleLeiturasDoCorretor.ts`). Um cliente fora das 50 mais recentes fica sem WhatsApp na B09, e a tela continua funcionando.
  - A alternativa limpa é `telefone` no próprio `ListarDocumentosDoCliente`. Se o executor preferir, faça assim, com teste em `Leituras.test.ts`: o telefone vem de `cliente.telefone` e só vai para quem passou no gate `findNoEscopo`, que já existe. Registre a escolha no commit.
- [ ] **Step 3: B09, anexo.** Em `DocumentosConectada.tsx`, a negociação do anexo passa a ser `leitura.dados.negociacaoAtivaId` (Task 2), no lugar de `itens.find(i => i.documento?.negociacaoId)?.documento?.negociacaoId`.
  - O `fimDoAcesso` e o texto de prazo continuam usando o documento da negociação, como hoje.
  - Sem negociação ativa, "Anexar" fica desligado, com a dica "Sem negociação ativa, não há onde anexar".
  - A linha do onboarding devolvido já mostra "Devolvido: <motivo>" com "Anexar" (`situacaoDaLinha` → `CORRIGIR`). O que muda é que o anexo agora tem destino.
- [ ] **Step 4:** `bun fidelity --pen nHnV7` e `--pen UpAcZ`; commit `feat(site): WhatsApp on the client list and documents, and attach corrections to the active negotiation`.

---

### Task 10: A06: erro do "Avançar etapa" e cancelamento em `CONTRATO_ASSINADO`

**Files:** `admin/conectadas/NegociacaoConectada.tsx`, `admin/Negociacao.tsx`.

- [ ] **Step 1:** Em `NegociacaoConectada.tsx`:

```ts
	const [erro, setErro] = useState<string | undefined>()
	const [cancelando, setCancelando] = useState(false)
	const [motivo, setMotivo] = useState('')
	const [enviando, setEnviando] = useState(false)

	async function avancar() {
		setErro(undefined)
		try {
			await chamarApi(`/negociacoes/${id}/etapa`, { metodo: 'PATCH', corpo: {} })
			leitura.recarregar()
		} catch (e) {
			setErro(mensagemDoErro(e))
		}
	}

	async function cancelar() {
		setEnviando(true)
		try {
			await chamarApi(`/negociacoes/${id}/cancelamento`, { metodo: 'POST', corpo: { motivo: motivo.trim() } })
			setCancelando(false)
			leitura.recarregar()
		} catch (e) {
			setErro(mensagemDoErro(e))
		} finally {
			setEnviando(false)
		}
	}
```

  Depois da tela, renderize `{erro ? <p className="dwhub-erro dwhub-erro-flutuante" role="alert">{erro}</p> : null}`, o padrão de `correspondente/conectadas/DocumentoConectada.tsx`. Com `cancelando`, renderize o `CancelarNegociacao` da Task 7 (com o erro dentro dele enquanto aberto).
- [ ] **Step 2:** Em `admin/Negociacao.tsx`, "Cancelar negociação" recebe `desabilitado={props.negociacao.situacao !== 'CONTRATO_ASSINADO'}`, e a conectada passa `aoCancelar={() => { setMotivo(''); setCancelando(true) }}`. Tire o comentário "não tem usecase para o admin" do topo da conectada. Em `CONTRATO_ASSINADO`, o Dono (hoje o admin, `PAPEL_DO_DONO`) cancela, pela decisão 7a.
- [ ] **Step 3:** `bun fidelity --pen BPjFE`, com código 0 (a tela em repouso não muda). Commit `feat(site): show the A06 stage errors and let the owner cancel after the contract`.

---

### Task 11: G04

**Files:** `components/hub/perfil/Alertas.tsx` (+ `Alertas.stories.tsx`), `perfil/conectadas/AlertasConectada.tsx`, `app/dwhub/(protegido)/alertas/page.tsx`, `menuDoPerfil.ts`, `fidelity.config.json`.

- [ ] **Step 1:** Leia o `ANxCt` (`--depth 6`). `Alertas` recebe:

```ts
	iniciais: string
	linhas: { tipo: TipoDaG04; titulo: string; detalhe: string; ligado: boolean }[]
	frequencia: 'NA_HORA' | 'RESUMO_DIARIO'
	salvando?: boolean
	erro?: string
	aoAlternar?: (tipo: TipoDaG04) => void
	aoEscolherFrequencia?: (frequencia: 'NA_HORA' | 'RESUMO_DIARIO') => void
	aoSalvar?: () => void
```

  Os interruptores usam o padrão de `correspondente/Disponibilidade.tsx` (`label.dwhub-interruptor-linha > input[type=checkbox][role=switch].dwhub-interruptor`). Confirme os valores de `FREQUENCIAS_EMAIL` na API (`shared/notificacao/enums.ts`) e use os mesmos literais.
- [ ] **Step 2: Conectada.**
  - Lê `GET /notificacoes/preferencias`.
  - As linhas saem de `TIPOS_DA_G04`, filtradas às chaves que o `GET` devolveu em `emailPorTipo`. Chave que o `GET` traz e o site não conhece aparece com o próprio código como título, para não sumir.
  - "Salvar" manda `PUT /notificacoes/preferencias` com `{ emailPorTipo, frequencia }` completo, a partir do que o `GET` trouxe.
  - Erro vai para `erro`, por `mensagemDoErro`.
- [ ] **Step 3: Rota.** `app/dwhub/(protegido)/alertas/page.tsx`, no molde de `regras/page.tsx`. Todos os papéis internos entram (`ExigePapel` com `CORRETOR`, `CORRESPONDENTE`, `ADMIN_GERAL`, `ADMIN_IMOVEIS`), e o `CLIENTE` não.
- [ ] **Step 4: Menu.** Em `menuDoPerfil.ts`, `ALERTAS_POR_EMAIL = { rotulo: 'Alertas por e-mail', href: '/dwhub/alertas', icone: Bell }`, para todo papel interno, junto de "Pedidos do titular" onde couber. Teste em `components/hub` se o arquivo tiver; senão, confira no Storybook do menu (`cjkut`).
- [ ] **Step 5:** Story com dado fixo e `parameters: { fidelity: { pen: 'ANxCt' } }`. `fidelity.config.json` ganha `"perfil": ["ANxCt"]`. `bun fidelity --group perfil`, com código 0. Commit `feat(site): add the G04 alert preferences`.

---

### Task 12: Gate da 1E-a

- [ ] `bun run tsc` na api e no site; `bun run lint` na raiz.
- [ ] `bun test lib/hub` (site).
- [ ] Bateria (api, com `--sem-esperar`): `src/hub src/documento/usecases/Leituras src/documento/objects`.
- [ ] `bun fidelity --group corretor`, `--group admin`, `--group titular`, `--group perfil`: todos com código 0.
- [ ] Não anunciar conclusão sem os quatro verdes. Push e PR só quando a orquestradora pedir.

---

## 1E-b (depois do merge da 1D)

### Task 13: Pen: os botões da 1D e o `PROCESSO_ATRIBUIDO`

Vez com a orquestradora, no mesmo rito da Task 6:

- [ ] **B08:**
  - "Documentação anexada" (primário, `Paperclip` ou `FileCheck`), com a variante desligada e a dica;
  - "Registrar contrato assinado" (primário, `Stamp`), só com o processo em `CONTRATO_EMITIDO`;
  - um estado de erro com o texto de `SEM_CORRESPONDENTE_DISPONIVEL` e um com o de `DOCUMENTACAO_INCOMPLETA` (aviso flutuante).
- [ ] **G04:** a linha "Processo atribuído" / "Um processo novo ficou com você" (correspondente).
- [ ] **C06 (`JD0Ua`):** o interruptor "Avisar por e-mail a cada novo processo" passa a ser o `PROCESSO_ATRIBUIDO` da G04 (mesma preferência).

### Task 14: Os botões da 1D na B08

- [ ] **Step 1: Teste** em `lib/hub/acoesDaNegociacao.test.ts`. O retorno ganha `sinalizarDocumentacao: EstadoDoBotao` e `registrarContrato: boolean` (decisão 13):
  - `INICIADA` sem processo → `sinalizarDocumentacao: 'ligado'`;
  - com processo vivo → `'oculto'`;
  - `financiamento.etapa === 'CONTRATO_EMITIDO'` → `registrarContrato: true`;
  - nas outras etapas do processo → `false`.
- [ ] **Step 2:** Implemente em `acoesDaNegociacao`. `Negociacao.tsx` renderiza os dois botões pelo nó da Task 13. Na conectada:
  - `POST /negociacoes/${id}/documentacao-anexada` (201);
  - `POST /processos-caixa/${financiamento.processoId}/contrato-assinado`;
  - erro por `mensagemDoErro`, no aviso flutuante;
  - sucesso → `recarregar`.
- [ ] **Step 3:** `bun fidelity --group corretor`, com código 0. Commit.

### Task 15: `PROCESSO_ATRIBUIDO` na G04 e na C06

- [ ] **Step 1:** `TIPOS_DA_G04` e `ALERTAS` ganham `PROCESSO_ATRIBUIDO` ("Processo atribuído" / "Um processo novo ficou com você"); o teste de `alertas` cobre.
- [ ] **Step 2: C06.** `DisponibilidadeConectada` lê `GET /notificacoes/preferencias` e passa `avisarPorEmail={preferencias.emailPorTipo.PROCESSO_ATRIBUIDO ?? null}`. Alternar manda o `PUT` completo com a chave invertida. O comentário "lacuna 5" sai para esse interruptor. "Receber processos fora do horário" continua `null`: não tem fonte.
- [ ] **Step 3:** `bun fidelity --pen JD0Ua` e `--group perfil`, com código 0. Commit.

### Task 16: Gate da 1E-b

- [ ] O mesmo da Task 12, mais `--group correspondente`.

---

## Pontos para a execução

- **Telefone na B09 (Task 9, Step 2):** o plano prefere o telefone em `ListarDocumentosDoCliente` a buscar a carteira inteira. O executor decide pelo que o teste mostrar e registra a escolha.
- **`useLeitura` com caminho nulo (Task 8):** confira a assinatura antes. Se o hook não aceitar `null`, a mudança dele entra com teste.
- **Grupos de fidelity:** os ids dos nós novos só existem depois da Task 6. O `fidelity.config.json` é atualizado na própria Task 6, e cada task de componente usa os ids que ela anotou.

## Self-Review

**Cobertura:**

| Pedido | Task |
|---|---|
| Diálogos trocar, cancelar e avisar o Dono na B08 (spec, Telas; 1A) | 6, 7, 8 |
| WhatsApp: B08, linha da B04 e cabeçalho da B09; só com telefone (decisão 3) | 1, 4, 6, 7, 9 |
| G04: `DESISTENCIA_AVISADA`, `NEGOCIACAO_CANCELADA`, rótulo de `PENDENCIA_DO_CORRESPONDENTE` | 4, 6, 11 |
| `PROCESSO_ATRIBUIDO` na G04 e na C06 (1D, decisão 11) | 13, 15 |
| Erro do "Avançar etapa" da A06 (1D, decisão 14) | 4, 10 |
| Cancelar na A06 em `CONTRATO_ASSINADO` (1A, fora do escopo) | 10 |
| Textos da 1D: decisões 7 e 14, e `DOCUMENTACAO_INCOMPLETA` | 4, 14 |
| Botões "Documentação anexada" e "Registrar contrato assinado" (1D) | 13, 14 |
| Lista da 1E da 1B: rótulo G04; C02/C03 com `AcessoAoDocumento`; 2ª tentativa; linha do onboarding devolvido na B09 | 4/11; 3; 3; 2 e 9 |
| Leitura da B08 com etapa, telefone e processo; carteira com telefone | 1 |
| Pen antes de toda tela | 6, 13 |

**Placeholders:** o código de API, das funções puras e das conectadas está escrito. As tasks de componente (7, 9, 11, 14) dependem do nó que a Task 6 ou 13 desenha: o plano fixa as props, a ligação e os textos, e o JSX segue o nó, como a régua de fidelidade manda. Não é um "TBD": a fonte do visual é o pen, e ele vem antes.

**Nomes:**
- `etapaETelefone`, `EtapaDaNegociacaoLida`, `processoId`, `negociacaoAtivaId`, `doProcesso`, `ENCERRADAS`;
- `linkDoWhatsApp`, `mensagemDoErro`, `acoesDaNegociacao` (`trocar`/`cancelar`/`avisarDesistencia`, e na 1E-b `sinalizarDocumentacao`/`registrarContrato`), `EstadoDoBotao`;
- `TIPOS_DA_G04`, `ALERTAS`, `Dialogo`, `BotaoWhatsApp`, `TrocarUnidade`/`CancelarNegociacao`/`AvisarDesistencia` (site), `Alertas`, `ALERTAS_POR_EMAIL`.

**Base conferida** em `origin/integracao/2026-09-24` (`58ad554`) e na 1B (`feat/hub-sem-admin-fase-1b`):
- as rotas da 1A (`/negociacoes/:id/troca-de-unidade`, `/cancelamento`, `/aviso-de-desistencia`, com entradas e erros);
- `/hub/admin/imoveis` e `/hub/admin/imoveis/:empreendimentoId?estado=`, que o corretor lê;
- `GET/PUT /notificacoes/preferencias` (`PreferenciasSchema`), `TIPOS_COM_PREFERENCIA`, `Casca` em `DialogosDoPedido.tsx`;
- `ErroDaApi`/`chamarApi`/`useLeitura` em `lib/hub/api.ts`;
- `TRANSICOES` do `ProcessoCaixa` (`CONTRATO_EMITIDO → CONTRATO_ASSINADO`);
- os nós `P8i5D`, `nHnV7`, `UpAcZ`, `BPjFE`, `ANxCt`, `JD0Ua` e os grupos de `fidelity.config.json`.

**Fora do escopo:** a tela de cliente do corretor (fase 2, spec); "Pedir ao Dono" na B09 (fase 2); a fila de liberações e as telas do Dono (fase 2).
