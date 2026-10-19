import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemDaRenda } from './rendaDoCliente'

/** O "Declarar renda" da B09 (`PUT /clientes/:id/renda`), item 5 da task 101 (A9). */
describe('hub · texto do erro de salvar a renda (B09)', () => {
	it('o cliente que saiu da carteira pede para atualizar a página', () => {
		expect(mensagemDaRenda(new ErroDaApi(404, 'CLIENTE_NAO_ENCONTRADO'))).toBe(
			'Este cliente não está mais na sua carteira. Atualize a página.',
		)
	})

	it('o resto cai no genérico da renda', () => {
		expect(mensagemDaRenda(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível salvar a renda. Tente de novo.',
		)
		expect(mensagemDaRenda(new Error('rede'))).toBe('Não foi possível salvar a renda. Tente de novo.')
	})

	it('sessão e permissão vêm antes do mapa', () => {
		expect(mensagemDaRenda(new ErroDaApi(401, 'NAO_AUTENTICADO'))).toBe(
			'A sua sessão expirou. Entre de novo.',
		)
		expect(mensagemDaRenda(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})
})
