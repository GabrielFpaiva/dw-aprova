import { afterEach, describe, expect, it } from 'bun:test'
import { erroDe } from '@test/support/erro'
import { MockFotoStorage } from './MockFotoStorage'
import { SupabaseFotoStorage } from './SupabaseFotoStorage'

/**
 * O bucket público das fotos do empreendimento (decisão 16 da supertask de 29/09, task 74). A leitura
 * é por URL pública, sem assinatura e sem ida ao storage: montar a URL não pode depender de rede nem
 * de o objeto existir. O envio continua por URL assinada, que é o que barra quem não é da equipe.
 */
describe('FotoStorage · bucket público das fotos', () => {
	it('o mock monta a URL pública sem token, a mesma para a mesma chave', () => {
		const fotos = new MockFotoStorage()
		const url = fotos.urlPublica('fotos/abc.png')
		expect(url).toBe(fotos.urlPublica('fotos/abc.png'))
		expect(url).toContain('/empreendimentos/fotos/abc.png')
		expect(url).not.toContain('token')
	})

	it('o mock assina o envio da chave pedida, com prazo no futuro', async () => {
		const envio = await new MockFotoStorage().signedUploadUrl('fotos/abc.png')
		expect(envio.url).toContain('fotos/abc.png')
		expect(envio.expiresAt.getTime()).toBeGreaterThan(Date.now())
	})

	it('chave fora do que o storage aceita é recusada nos dois caminhos', async () => {
		const fotos = new MockFotoStorage()
		expect(() => fotos.urlPublica('fotos/março.png')).toThrow()
		expect((await erroDe(fotos.signedUploadUrl('fotos/março.png'))).code).toBe('CHAVE_INVALIDA')
	})

	describe('Supabase', () => {
		const antes = { url: process.env.SUPABASE_URL, bucket: process.env.SUPABASE_BUCKET_EMPREENDIMENTOS }
		const devolver = (nome: string, valor: string | undefined) => {
			if (valor === undefined) delete process.env[nome]
			else process.env[nome] = valor
		}
		afterEach(() => {
			devolver('SUPABASE_URL', antes.url)
			devolver('SUPABASE_BUCKET_EMPREENDIMENTOS', antes.bucket)
		})

		it('a URL pública é a rota `object/public` do bucket `empreendimentos`, sem ir à rede', () => {
			process.env.SUPABASE_URL = 'https://projeto.supabase.co/'
			delete process.env.SUPABASE_BUCKET_EMPREENDIMENTOS
			expect(new SupabaseFotoStorage().urlPublica('fotos/abc.png')).toBe(
				'https://projeto.supabase.co/storage/v1/object/public/empreendimentos/fotos/abc.png',
			)
		})

		it('nasce sem Supabase configurado: só a chamada falha', () => {
			delete process.env.SUPABASE_URL
			const fotos = new SupabaseFotoStorage()
			expect(() => fotos.urlPublica('fotos/abc.png')).toThrow()
		})
	})
})
