import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	avisoDaDesistencia,
	avisoDaVendaMantida,
	corpoDoManter,
	manterEsbarrouEmTelaVelha,
	notaDaDesistencia,
	notaDoReaviso,
	rotuloDoAvisar,
	textoDoAvisoPendente,
} from './desistencia'

/**
 * Task 44, item 1: depois de avisar a desistência, a B08 não mudava e um segundo clique mandava outra
 * notificação ao Gerente sem ninguém saber. A tela diz que já avisou, e o diálogo diz o que o reaviso faz.
 */
describe('hub · B08 o aviso de desistência já mandado', () => {
	const em = new Date('2026-09-29T13:05:00Z') // 10:05 em Fortaleza

	it('quem lê avisou: "Você avisou…"', () => {
		expect(notaDaDesistencia({ em, por: 'Marcos Silva', peloLeitor: true })).toBe(
			'Você avisou o Gerente em 29/09 às 10:05.',
		)
	})

	it('outro corretor avisou antes da troca de carteira: o nome dele', () => {
		expect(notaDaDesistencia({ em, por: 'Ana Lima', peloLeitor: false })).toBe(
			'Ana Lima avisou o Gerente em 29/09 às 10:05.',
		)
	})

	it('sem aviso, sem nota; a API de antes (sem o campo) também', () => {
		expect(notaDaDesistencia(null)).toBeNull()
		expect(notaDaDesistencia(undefined)).toBeNull()
	})

	it('a data chega como texto do JSON e vale igual', () => {
		expect(notaDaDesistencia({ em: em.toISOString(), por: 'Ana Lima', peloLeitor: false })).toContain('29/09')
	})

	it('o botão vira "Avisar de novo", e o diálogo diz que o Gerente recebe outra notificação', () => {
		const aviso = { em, por: 'Marcos Silva', peloLeitor: true }
		expect(rotuloDoAvisar(null)).toBe('Avisar o Gerente que o cliente quer desistir')
		expect(rotuloDoAvisar(aviso)).toBe('Avisar de novo')
		expect(notaDoReaviso(null)).toBe(
			'O Gerente é avisado e decide o cancelamento. Nada muda na negociação agora.',
		)
		expect(notaDoReaviso(aviso)).toBe(
			'O Gerente já foi avisado em 29/09. Um novo aviso manda outra notificação a ele.',
		)
	})

	it('o aviso verde depois de enviar', () => {
		expect(avisoDaDesistencia).toBe('Aviso enviado. O Gerente decide o cancelamento.')
	})
})

/** Task 35: a A06 do Gerente diz o aviso que ele ainda não tratou, e o que aconteceu depois do "Manter venda". */
describe('hub · A06 o aviso de desistência pendente', () => {
	const em = new Date('2026-09-22T15:00:00-03:00')
	it('quem avisou, quando e o motivo, numa frase', () => {
		expect(
			textoDoAvisoPendente({
				id: 'a1',
				corretor: 'Marina Souza',
				avisadoEm: em,
				motivo: 'as parcelas não cabem',
			}),
		).toBe('Marina Souza avisou em 22/09 que o cliente quer desistir: as parcelas não cabem.')
	})
	it('o motivo que já termina em ponto não ganha outro', () => {
		expect(
			textoDoAvisoPendente({
				id: 'a1',
				corretor: 'Marina Souza',
				avisadoEm: em,
				motivo: 'perdeu o emprego.',
			}),
		).toBe('Marina Souza avisou em 22/09 que o cliente quer desistir: perdeu o emprego.')
	})
	it('sem aviso (a API de antes, ou já tratado), nada', () => {
		expect(textoDoAvisoPendente(null)).toBeNull()
		expect(textoDoAvisoPendente(undefined)).toBeNull()
	})
	/**
	 * Review da #250: com o corretor inativo, ninguém é avisado, e a A06 dizia que avisou. O texto diz o que
	 * aconteceu de certo: a venda segue e o aviso saiu da visão geral.
	 */
	it('o aviso verde depois de manter não afirma que o corretor foi avisado', () => {
		expect(avisoDaVendaMantida).toBe('Venda mantida. O aviso saiu da sua visão geral.')
		expect(avisoDaVendaMantida).not.toContain('foi avisado')
	})
})

/**
 * Review da #250 (seção 3 da `revisar-pr`, #192): o "Manter venda" leva o aviso que a A06 mostrou, e a API
 * recusa se outro estiver pendente. A recusa por tela velha relê a A06 e fecha o diálogo.
 */
describe('hub · A06 o "Manter venda" preso ao aviso da tela', () => {
	const aviso = { id: 'a1', corretor: 'Marina Souza', avisadoEm: '2026-09-22T18:00:00.000Z', motivo: 'x' }
	it('o corpo leva o combinado sem as pontas e o id do aviso lido', () => {
		expect(corpoDoManter('  renegociamos a entrada ', aviso)).toEqual({
			motivo: 'renegociamos a entrada',
			avisoId: 'a1',
		})
	})
	it('aviso novo, aviso já tratado ou etapa mudada: a tela estava velha', () => {
		for (const codigo of [
			'AVISO_DE_DESISTENCIA_MUDOU',
			'SEM_AVISO_DE_DESISTENCIA',
			'ETAPA_NAO_ADMITE_MANTER_VENDA',
		])
			expect(manterEsbarrouEmTelaVelha(new ErroDaApi(409, codigo))).toBe(true)
		expect(manterEsbarrouEmTelaVelha(new ErroDaApi(500, 'ERRO_INTERNO'))).toBe(false)
		expect(manterEsbarrouEmTelaVelha(new Error('rede'))).toBe(false)
	})
})
