import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { CreciSchema, DadosDoCorretor } from './DadosDoCorretor'

const VALIDOS = { creci: 'CRECI-PB 12345-F', whatsapp: '(83) 9 9912-4477', cpf: '529.982.247-25' }

const codigoDe = (fazer: () => unknown): string | undefined => {
	try {
		fazer()
	} catch (erro) {
		return (erro as BaseError).code
	}
	return undefined
}

describe('DadosDoCorretor', () => {
	it('guarda WhatsApp e CPF só com dígitos, e o CRECI em caixa alta', () => {
		const dados = new DadosDoCorretor({ ...VALIDOS, creci: ' creci-pb   12345-f ' })

		expect(dados.value).toEqual({ creci: 'CRECI-PB 12345-F', whatsapp: '83999124477', cpf: '52998224725' })
	})

	it('recusa CPF com dígito verificador errado', () => {
		expect(codigoDe(() => new DadosDoCorretor({ ...VALIDOS, cpf: '529.982.247-26' }))).toBe(
			'DADOS_DO_CORRETOR_INVALIDOS',
		)
	})

	it('recusa WhatsApp sem DDD', () => {
		expect(codigoDe(() => new DadosDoCorretor({ ...VALIDOS, whatsapp: '9 9912-4477' }))).toBe(
			'DADOS_DO_CORRETOR_INVALIDOS',
		)
	})

	it('recusa qualquer um dos três em branco', () => {
		for (const campo of ['creci', 'whatsapp', 'cpf'] as const) {
			expect(codigoDe(() => new DadosDoCorretor({ ...VALIDOS, [campo]: '  ' }))).toBe(
				'DADOS_DO_CORRETOR_INVALIDOS',
			)
		}
	})
})

describe('CreciSchema', () => {
	it('aceita número com UF e sufixo', () => {
		expect(CreciSchema.parse('12345-F')).toBe('12345-F')
		expect(CreciSchema.parse('CRECI/PB 12.345')).toBe('CRECI/PB 12.345')
	})

	it('recusa CRECI sem número', () => {
		expect(CreciSchema.safeParse('CRECI-PB').success).toBe(false)
	})

	it('recusa caractere fora de letra, número, espaço, ponto, hífen e barra', () => {
		expect(CreciSchema.safeParse('12345<script>').success).toBe(false)
	})

	it('recusa acima de 20 caracteres, contados depois de aparar', () => {
		expect(CreciSchema.safeParse(`  ${'1'.repeat(20)}  `).success).toBe(true)
		expect(CreciSchema.safeParse('1'.repeat(21)).success).toBe(false)
	})
})
