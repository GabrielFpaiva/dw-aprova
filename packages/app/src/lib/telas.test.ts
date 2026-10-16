import { describe, expect, it } from 'bun:test'
import { TelaId } from '../../../api/src/jornada/enums/TelaId'
import { pedeAvisoDeIdentidade, ROTA_DA_TELA, rotaDaTela } from './telas'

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

	it('identidade e pré-aprovação ficam no explorar com o aviso (frente 3, decisão 3)', () => {
		for (const tela of [
			TelaId.IDENTIDADE_INTRO,
			TelaId.FACE_PREPARANDO,
			TelaId.FACE_NAO_DEU_CERTO,
			TelaId.IDENTIDADE_CONFIRMADA,
			TelaId.PREAPROVACAO_INTRO,
			TelaId.DOCUMENTOS_CLT,
			TelaId.PREAPROVACAO_EM_ANALISE,
			TelaId.PREAPROVACAO_APROVADA,
			TelaId.PREAPROVACAO_PENDENTE,
			TelaId.PREAPROVACAO_RECUSADA,
			TelaId.CONTA_LIBERADA,
		]) {
			expect(rotaDaTela(tela)).toBe('/explorar')
			expect(pedeAvisoDeIdentidade(tela)).toBe(true)
		}
		expect(pedeAvisoDeIdentidade(TelaId.EXPLORAR)).toBe(false)
		expect(pedeAvisoDeIdentidade(TelaId.ANALISANDO)).toBe(false)
	})
})
