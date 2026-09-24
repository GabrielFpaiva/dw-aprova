/**
 * O erro com que a promessa rejeita, esperado com um `await` comum. Resolver é falha do teste.
 *
 * Substitui `await expect(promessa).rejects` (e `.resolves`). No bun 1.3.4 o matcher espera a
 * promessa **de dentro** do `expect()`, reentrando no laço de eventos (`waitForPromise`), e ali a
 * resposta que o Postgres já mandou pelo socket do `pg` às vezes não é lida: os timers seguem
 * batendo, o `BEGIN` sai e a volta dele nunca chega ao cliente. O servidor fica com a conexão
 * `idle in transaction` (esperando `ClientRead`), sem trava nenhuma em `pg_locks`, o teste estoura
 * os 60 s e o processo não sai mais. Foi o que travou a negociação, o `AbrirProcessoCaixa.corrida`,
 * o Estoque (A10), a varredura de anexo e a unicidade do processo até 24/09/2026. Não é defeito
 * da transação: o mesmo caminho, esperado com `await`, faz `BEGIN`/`ROLLBACK` em ~100 ms.
 *
 * O `tests/sem-expect-assincrono.test.ts` impede a volta do matcher.
 */
export async function erroDe(promessa: Promise<unknown>): Promise<Error & { code?: string }> {
	try {
		await promessa
	} catch (erro) {
		return erro as Error & { code?: string }
	}
	throw new Error('a promessa resolveu, e o teste esperava que ela rejeitasse')
}
