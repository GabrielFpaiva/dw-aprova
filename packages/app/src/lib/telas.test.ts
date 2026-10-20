import { describe, expect, it } from 'bun:test'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { ROTA_DA_TELA, rotaDaTela } from './telas'

describe('mapa de telas', () => {
	it('toda TelaId da API tem rota no app', () => {
		for (const tela of Object.values(TelaId)) expect(ROTA_DA_TELA[tela]).toStartWith('/')
	})

	it('tela que o app ainda não conhece (API à frente) cai no explorar', () => {
		expect(rotaDaTela('99-tela-nova')).toBe('/explorar')
	})

	it('análise e explorar têm rota própria', () => {
		expect(rotaDaTela(TelaId.ANALISANDO)).toBe('/analisando')
		expect(rotaDaTela(TelaId.EXPLORAR)).toBe('/explorar')
	})

	it('a identidade tem rota própria (frente 4)', () => {
		expect(rotaDaTela(TelaId.IDENTIDADE_INTRO)).toBe('/identidade')
		// a captura é da Didit: a jornada parada no documento recomeça na 04A
		expect(rotaDaTela(TelaId.FACE_PREPARANDO)).toBe('/identidade')
		expect(rotaDaTela(TelaId.FACE_NAO_DEU_CERTO)).toBe('/identidade/nao-confirmada')
	})

	it('a pré-aprovação e a conta ficam no explorar até a PR F2', () => {
		for (const tela of [
			TelaId.IDENTIDADE_CONFIRMADA,
			TelaId.PREAPROVACAO_INTRO,
			TelaId.DOCUMENTOS_CLT,
			TelaId.PREAPROVACAO_EM_ANALISE,
			TelaId.PREAPROVACAO_APROVADA,
			TelaId.PREAPROVACAO_PENDENTE,
			TelaId.PREAPROVACAO_RECUSADA,
			TelaId.CONTA_LIBERADA,
		])
			expect(rotaDaTela(tela)).toBe('/explorar')
	})
})
