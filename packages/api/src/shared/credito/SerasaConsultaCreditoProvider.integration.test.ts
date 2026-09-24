import { describe, expect, it } from 'bun:test'
import { SerasaConsultaCreditoProvider } from './SerasaConsultaCreditoProvider'

/**
 * Contra o Serasa de verdade, como o `EmailProvider` tem para o Resend. Pulado enquanto a
 * credencial não existe (23/09: contrato não confirmado). O CPF de teste é o que o sandbox do
 * produto contratado indicar.
 */
describe.skipIf(!process.env.SERASA_CLIENT_ID)('SerasaConsultaCreditoProvider (integração)', () => {
	it('responde um veredito para o CPF de sandbox', async () => {
		const cpf = process.env.SERASA_CPF_DE_SANDBOX ?? ''
		expect(['LIBERADO', 'BLOQUEADO']).toContain(await new SerasaConsultaCreditoProvider().consultar(cpf))
	})
})
