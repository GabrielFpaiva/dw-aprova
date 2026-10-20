import { describe, expect, it } from 'bun:test'
import { DiditProvaDeVidaProvider } from './DiditProvaDeVidaProvider'

/**
 * Contra a Didit de verdade, só com uma chave e um workflow de teste no ambiente (nunca os de produção):
 * `DIDIT_API_KEY_DE_TESTE` e `DIDIT_WORKFLOW_ID_DE_TESTE`. Sem eles, pulado, como o do Serasa.
 */
const chave = process.env.DIDIT_API_KEY_DE_TESTE
const workflow = process.env.DIDIT_WORKFLOW_ID_DE_TESTE

describe.skipIf(!chave || !workflow)('Didit de verdade', () => {
	it('abre uma sessão, ela começa sem decisão, e apaga', async () => {
		const antes = { ...process.env }
		process.env.DIDIT_API_KEY = chave
		process.env.DIDIT_WORKFLOW_ID = workflow
		process.env.DIDIT_WEBHOOK_SECRET = 'nao-usado-aqui'
		try {
			const didit = new DiditProvaDeVidaProvider()
			const { sessaoId, url } = await didit.abrirSessao({
				clienteId: crypto.randomUUID(),
				cpf: '52998224725',
			})
			expect(url).toStartWith('https://')
			expect(await didit.decisao(sessaoId)).toEqual({ final: false })
			await didit.apagarSessao(sessaoId)
		} finally {
			process.env = antes
		}
	})
})
