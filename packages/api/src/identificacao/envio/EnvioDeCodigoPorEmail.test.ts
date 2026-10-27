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

	it('põe o código no layout da DW, sem botão, e manda também o texto', async () => {
		const email = new MockEmailProvider()
		await new EnvioDeCodigoPorEmail(email).enviar(CanalDoCodigo.EMAIL, 'maria@gmail.com', '012345')
		const enviado = email.enviados[0]
		expect(enviado?.html).toContain('<table')
		expect(enviado?.html).toContain('font-size:32px')
		expect(enviado?.html).not.toContain('display:inline-block')
		expect(enviado?.texto).toContain('012345')
		expect(enviado?.texto).toContain('10 minutos')
		expect(enviado?.texto).not.toContain('<')
	})

	it('o primeiro número de 6 dígitos do html é o código (o percurso lê assim)', async () => {
		const email = new MockEmailProvider()
		await new EnvioDeCodigoPorEmail(email).enviar(CanalDoCodigo.EMAIL, 'maria@gmail.com', '012345')
		expect(/(\d{6})/.exec(email.enviados[0]?.html ?? '')?.[1]).toBe('012345')
	})
})
