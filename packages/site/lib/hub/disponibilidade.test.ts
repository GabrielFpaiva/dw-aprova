import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { mensagemDaDisponibilidade } from './disponibilidade'

describe('mensagemDaDisponibilidade (C06)', () => {
	it('A17: DISPONIBILIDADE_NAO_SE_APLICA (422) diz que a pessoa não é mais correspondente', () => {
		expect(mensagemDaDisponibilidade(new ErroDaApi(422, 'DISPONIBILIDADE_NAO_SE_APLICA'))).toBe(
			'Você não é mais correspondente, e a disponibilidade só vale para correspondentes. Recarregue a página.',
		)
	})

	it('o resto: a frase de salvar, e o texto geral vem antes do mapa', () => {
		expect(mensagemDaDisponibilidade(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(
			'Não foi possível salvar. Tente de novo.',
		)
		expect(mensagemDaDisponibilidade(new ErroDaApi(403, 'NAO_AUTORIZADO'))).toBe(
			'Você não tem permissão para fazer isso.',
		)
	})
})
