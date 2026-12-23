import { describe, expect, it } from 'bun:test'
import {
	ateQuando,
	avisoDaPausa,
	equipeFiltrada,
	explicacaoDoSelo,
	horaCurta,
	opcoesDoSelo,
	type PessoaNaDistribuicao,
	type RegrasDaDistribuicao,
	regrasEmTexto,
	seloDaDistribuicao,
	tempoDeAceite,
} from './distribuicao'

const em = (texto: string) => new Date(`${texto}-03:00`)
const AGORA = em('2026-12-21T10:00:00')
const REGRAS: RegrasDaDistribuicao = {
	prazoDoAceiteMinutos: 5,
	tentativas: 3,
	abreAs: 8,
	fechaAs: 20,
	cobrancaMinutos: 60,
	avisoAGerenteMinutos: 180,
	perdidosParaPausar: 2,
	semNinguemMinutos: 10,
}
const pessoa = (dados: Partial<PessoaNaDistribuicao>): PessoaNaDistribuicao => ({
	id: 'a',
	nome: 'Ana',
	situacao: 'RECEBENDO',
	pausadaAte: null,
	leadsHoje: 0,
	tempoDeAceiteSegundos: null,
	aguardandoAceite: false,
	...dados,
})

describe('hub · distribuição automática (21/12)', () => {
	it('a hora curta e o "até quando" falam como a pessoa', () => {
		expect(horaCurta(em('2026-12-21T14:00:00'))).toBe('14h')
		expect(horaCurta(em('2026-12-21T14:30:00'))).toBe('14h30')
		expect(horaCurta(em('2026-12-22T08:00:00'))).toBe('8h')
		expect(ateQuando(em('2026-12-21T14:00:00'), AGORA)).toBe('até 14h')
		expect(ateQuando(em('2026-12-22T08:00:00'), AGORA)).toBe('até amanhã, 8h')
	})

	it('o selo da barra: recebendo, fora do horário e pausado até quando', () => {
		expect(seloDaDistribuicao({ situacao: 'RECEBENDO', pausadaAte: null }, AGORA)).toEqual({
			rotulo: 'Recebendo leads',
			tom: 'green',
		})
		expect(seloDaDistribuicao({ situacao: 'FORA_DO_HORARIO', pausadaAte: null }, AGORA).rotulo).toBe(
			'Fora do horário',
		)
		const pausa = {
			situacao: 'PAUSADO_POR_ELE' as const,
			pausadaAte: em('2026-12-21T14:00:00').toISOString(),
		}
		expect(seloDaDistribuicao(pausa, AGORA)).toEqual({ rotulo: 'Pausado até 14h', tom: 'warn' })
	})

	it('o menu do selo: pausar quando recebe, voltar quando pausado, e a explicação de quem saiu sozinho', () => {
		expect(opcoesDoSelo('RECEBENDO').map(o => o.opcao)).toEqual(['UMA_HORA', 'ATE_AMANHA'])
		expect(opcoesDoSelo('FORA_DO_HORARIO').map(o => o.opcao)).toEqual(['UMA_HORA', 'ATE_AMANHA'])
		for (const s of ['PAUSADO_POR_ELE', 'PAUSADO_PELA_GERENTE', 'PAUSADO_SOZINHO'] as const)
			expect(opcoesDoSelo(s).map(o => o.opcao)).toEqual(['VOLTAR'])
		expect(explicacaoDoSelo({ situacao: 'PAUSADO_SOZINHO', pausadaAte: null }, REGRAS)).toContain(
			'não responder 2 leads seguidos',
		)
	})

	it('a busca sem acento e o filtro da situação', () => {
		const equipe = [
			pessoa({ id: 'a', nome: 'Ângela' }),
			pessoa({ id: 'b', nome: 'Bruno', situacao: 'PAUSADO_SOZINHO' }),
		]
		expect(equipeFiltrada(equipe, 'ange', null).map(p => p.id)).toEqual(['a'])
		expect(equipeFiltrada(equipe, '', 'PAUSADO_SOZINHO').map(p => p.id)).toEqual(['b'])
		expect(equipeFiltrada(equipe, 'ange', 'PAUSADO_SOZINHO')).toEqual([])
	})

	it('o tempo de aceite e o aviso da ação', () => {
		expect(tempoDeAceite(null)).toBe('—')
		expect(tempoDeAceite(45)).toBe('45 s')
		expect(tempoDeAceite(120)).toBe('2 min')
		expect(tempoDeAceite(80)).toBe('1 min 20 s')
		expect(avisoDaPausa('ATE_AMANHA', ['Bruno'])).toBe('Bruno pausado até amanhã.')
		expect(avisoDaPausa('VOLTAR', ['Bruno', 'Ana'])).toBe('2 corretores voltaram a receber leads.')
	})

	it('as regras em vigor, para ver', () => {
		const regras = regrasEmTexto(REGRAS)
		expect(regras.map(r => r.rotulo)).toEqual([
			'Prazo para aceitar',
			'Tentativas',
			'Horário',
			'Ninguém disponível',
			'Primeiro contato',
			'Pausa automática',
		])
		expect(regras.find(r => r.rotulo === 'Primeiro contato')?.valor).toBe(
			'o corretor é cobrado com 1 h e você é avisada com 3 h',
		)
	})
})
