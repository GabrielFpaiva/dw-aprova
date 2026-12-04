/**
 * Roteiro da Duda contra o modelo de verdade (entrega 4). Roda conversas de exemplo pelo `ReceberMensagem` e pelo
 * `Responder` reais, com a `ClaudeLlm`, e marca o que fugiu das regras da spec. O Instagram é o de mentira: nada sai.
 *
 * Precisa de `ANTHROPIC_API_KEY` e de um Postgres local migrado num schema próprio (nunca o `public`), de dentro de
 * `packages/api`:
 *
 *   ANTHROPIC_API_KEY=... DATABASE_URL='postgres://postgres:postgres@127.0.0.1:5437/postgres?options=-c%20search_path%3D<schema>' \
 *     bun scripts/atendimento/roteiro.ts [nome-do-roteiro]
 *
 * Cria as próprias conversas e empreendimentos e apaga no fim. Sai 1 se faltar algo ou se um roteiro fugir da regra.
 */
import { hostNaoLocal } from '../../tests/travaDeBanco'

function exigirAmbiente(): void {
	const faltas: string[] = []
	if (!process.env.ANTHROPIC_API_KEY) faltas.push('defina ANTHROPIC_API_KEY')
	const url = process.env.DATABASE_URL
	if (!url) faltas.push('defina DATABASE_URL (Postgres local, schema próprio)')
	else {
		const host = hostNaoLocal(url)
		const schema = decodeURIComponent(url).match(/search_path=([a-z_][a-z0-9_]*)/)?.[1]
		if (host !== undefined) faltas.push(`DATABASE_URL aponta para ${host || '(sem host)'}, que não é local`)
		if (!schema || schema === 'public')
			faltas.push('DATABASE_URL precisa de search_path num schema próprio, nunca o public')
	}
	if (faltas.length) {
		console.error(`roteiro da Duda: ${faltas.join('; ')}.`)
		process.exit(1)
	}
}

// o cliente do banco lê a DATABASE_URL ao ser importado: o roteiro só entra depois da conferência
exigirAmbiente()
const { rodarRoteiros } = await import('./rodarRoteiros')
await rodarRoteiros()
