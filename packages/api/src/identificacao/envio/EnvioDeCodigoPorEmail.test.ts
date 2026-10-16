import { describe, expect, it } from 'bun:test'
import { CanalDoCodigo } from '@identificacao/enums'
import { MockEmailProvider } from '@shared/email'
import { EnvioDeCodigoPorEmail } from './EnvioDeCodigoPorEmail'

describe('envio do código por e-mail', () => {
	it('manda o código no corpo, para o destino, sem nome de banco', async () => {
		const email = new MockEmailProvider()
		await new EnvioDeCodigoPorEmail(email).enviar(CanalDoCodigo.EMAIL, 'maria@gmail.com', '012345')
		expect(email.enviados).toHaveLength(1)
		expect(email.enviados[0]?.para).toBe('maria@gmail.com')
		expect(email.enviados[0]?.html).toContain('012345')
		expect(email.enviados[0]?.assunto).toBe('Seu código de acesso à DW Imóveis')
		expect(email.enviados[0]?.html).not.toMatch(/caixa/i)
	})
})
