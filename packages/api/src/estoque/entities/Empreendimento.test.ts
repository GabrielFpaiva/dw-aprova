import { describe, expect, it } from 'bun:test'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Empreendimento } from './Empreendimento'

const base = {
	nome: 'Residencial Atlântico',
	endereco: {
		logradouro: 'Av. Epitácio Pessoa',
		numero: '100',
		bairro: 'Tambaú',
		cidade: 'João Pessoa',
		uf: 'PB',
		cep: '58039-000',
	},
	descricao: 'Frente mar',
	caracteristicas: [],
	galeria: [],
}

/** Task 93 (reunião de 08/10): o valor do prédio, de onde saem a simulação, o VGV e a comissão. */
describe('Empreendimento · valor', () => {
	it('guarda o valor com duas casas', () => {
		expect(Empreendimento.criar({ ...base, valor: '289000' }).valor).toBe('289000.00')
	})

	it('o de antes, sem valor, continua valendo', () => {
		expect(Empreendimento.criar(base).valor).toBeNull()
	})

	it('recusa valor zero ou fora do formato', () => {
		for (const valor of ['0', '-1', 'abc']) {
			const { error } = tryCatch(() => Empreendimento.criar({ ...base, valor }))
			expect((error as BaseError).code).toBe('EMPREENDIMENTO_CORROMPIDO')
		}
	})
})
