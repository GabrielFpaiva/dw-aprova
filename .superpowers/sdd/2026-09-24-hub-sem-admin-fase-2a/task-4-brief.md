### Task 4: Escrita de operação perde o admin

**Files (papeis, conforme o Mapa):**
- `interesse/usecases/{EncerrarInteresse,AvancarInteresse,ListarInteresses}.ts`
- `visita/usecases/{ReagendarVisita,RegistrarDesfecho,CancelarVisita,AgendarVisita,ListarVisitas}.ts`
- `lead/usecases/{LiberarContinuacao,RegistrarContato,EncerrarSemPossibilidade,AbrirLead,ListarLeads}.ts`
- `cliente/usecases/CadastrarCliente.ts`
- `negociacao/usecases/{IniciarNegociacao,AvancarEtapa}.ts`
- `documento/usecases/{ConfirmarAnexo,IniciarAnexo}.ts`
- `financiamento/usecases/ListarPendencias.ts`
- Tests: os `.test.ts` desses módulos

**Interfaces:**
- Consumes: `Papel.DONO`, os escopos da Task 3.
- Produces: `CadastrarClienteInputSchema` sem `corretorId`; o erro `CORRETOR_INVALIDO` deixa de ser lançado pelo cadastro.

- [ ] **Step 1: Write the failing tests** — um por módulo, no arquivo de teste principal do módulo, no molde:

```ts
/** Hub sem admin: o Dono vê, não opera (decisão 11). */
it('o Dono não abre lead', async () => {
	const c = await criarCliente({ corretorId: CORRETOR_ID })
	expect(await erroDe(bed.resolve<AbrirLead>(AbrirLead).execute({ clienteId: c.id }, dono))).toMatchObject({
		code: 'NAO_AUTORIZADO',
	})
})
```

com `const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }`. Fazer o equivalente para `CadastrarCliente` (input do pen), `IniciarNegociacao`, `AgendarVisita`, `AvancarInteresse` e `IniciarAnexo` — um teste por módulo basta, porque a regra é a lista `papeis`, igual em todos. E nas leituras que ficam com o Dono, um teste de leitura:

```ts
it('o Dono lista as visitas de qualquer carteira', async () => {
	const lidas = await bed.resolve<ListarVisitas>(ListarVisitas).execute({}, dono)
	expect(Array.isArray(lidas.visitas)).toBe(true)
})
```

(ajustar o formato de saída ao `OutputSchema` de cada leitura).

**Os testes existentes que usam o admin como ator de escrita** (`grep -rln "ADMIN_GERAL" src/{interesse,visita,lead,cliente,negociacao,documento,financiamento} --include=*.test.ts`): trocar o ator para o corretor da carteira (`CORRETOR_ID` com `Papel.CORRETOR`). Onde o teste existia para provar "o admin alcança cliente de outro corretor", ele vira o teste de recusa do Dono acima. No `CadastrarCliente.test.ts`, apagar os casos de "admin escolhe corretor" e "admin sem corretor → `CORRETOR_INVALIDO`".

- [ ] **Step 2: Run to verify they fail**

Run: `bun test src/interesse src/visita src/lead src/cliente src/negociacao src/documento src/financiamento`
Expected: os testes novos de recusa FALHAM (o Dono ainda não está em lista nenhuma e cai em `NAO_AUTORIZADO`?) — **atenção:** como `DONO` não está em nenhuma lista ainda, a recusa já passa. O teste que prova a Task é o de leitura do Dono, que FALHA com `NAO_AUTORIZADO`. Confirmar que os testes de leitura falham antes de seguir.

- [ ] **Step 3: Implement** — aplicar a coluna "Depois" do Mapa em cada arquivo. No `CadastrarCliente.ts`:

```ts
	override readonly papeis = [Papel.CORRETOR] as const
```

tirar `corretorId` do `CadastrarClienteInputSchema` e trocar `corretorResponsavel` por:

```ts
	/** A14 é só do corretor (spec hub-sem-admin): o cliente nasce na carteira de quem cadastra. */
	private corretorResponsavel(ctx: ExecutionContext): string {
		return ctx.usuario!.id
	}
```

ajustando as duas chamadas. `CORRETOR_DE_OUTRA_CARTEIRA` e `CORRETOR_INVALIDO` saem do mapa de erros do handler de `POST /clientes` se só o cadastro os usava (`grep -rn "CORRETOR_INVALIDO\|CORRETOR_DE_OUTRA_CARTEIRA" packages/api/src`). Atualizar o comentário de `IniciarNegociacao.ts:92` ("para o Dono os dois divergem" deixa de valer: só o corretor inicia — o comentário passa a dizer que quem chama é o dono do interesse).

- [ ] **Step 4: Run to verify they pass**

Run: `bun test src/interesse src/visita src/lead src/cliente src/negociacao src/documento src/financiamento`
Expected: PASS, salvo testes de revisão de documento (Task 6).

- [ ] **Step 5: Commit**

```bash
git add packages/api/src/{interesse,visita,lead,cliente,negociacao,documento,financiamento}
git commit -m "feat(api): client operations are the broker's; the Dono reads, never operates"
```

---

