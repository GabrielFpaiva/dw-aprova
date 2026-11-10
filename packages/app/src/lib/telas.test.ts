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

	it('a pré-aprovação e a conta têm rota própria (frente 4, PR F2)', () => {
		expect(rotaDaTela(TelaId.IDENTIDADE_CONFIRMADA)).toBe('/pre-aprovacao')
		expect(rotaDaTela(TelaId.PREAPROVACAO_INTRO)).toBe('/pre-aprovacao')
		expect(rotaDaTela(TelaId.DOCUMENTOS_CLT)).toBe('/pre-aprovacao/documentos')
		expect(rotaDaTela(TelaId.PREAPROVACAO_PENDENTE)).toBe('/pre-aprovacao/documentos')
		expect(rotaDaTela(TelaId.PREAPROVACAO_RECUSADA)).toBe('/pre-aprovacao/recusada')
		expect(rotaDaTela(TelaId.PREAPROVACAO_APROVADA)).toBe('/conta')
		expect(rotaDaTela(TelaId.CONTA_LIBERADA)).toBe('/conta')
		// em análise, o cliente vê os imóveis com a faixa (task 85)
		expect(rotaDaTela(TelaId.PREAPROVACAO_EM_ANALISE)).toBe('/explorar')
	})

	it('o contato tem rota própria (task 119, D-2)', () => {
		expect(rotaDaTela(TelaId.DADOS_DE_CONTATO)).toBe('/contato')
	})
})
