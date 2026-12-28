import { describe, expect, it } from 'bun:test'
import { Mes } from '@meta/objects'
import { conversaDaDuda as conversa } from './conversaDaDuda.fixture'
import {
	DESFECHOS_DA_CONVERSA,
	desfechoDa,
	nomeDaPessoa,
	painelDaDuda,
	quemEsperaAEquipe,
} from './painelDaDuda'

const DEZEMBRO = Mes.de('2026-12')
const AGORA = new Date('2026-12-28T15:00:00Z')
const HORA = 3_600_000
/** Uma conversa que chamou neste instante e foi respondida `segundos` depois. */
const chamou = (iso: string, segundos = 9) => {
	const chamouEm = new Date(iso)
	return conversa({ chamouEm, respondeuEm: new Date(chamouEm.getTime() + segundos * 1000) })
}

describe('painelDaDuda', () => {
	it('mês sem conversa: tudo zero, e a primeira resposta sem número', () => {
		const p = painelDaDuda([], DEZEMBRO, AGORA)
		expect(p).toMatchObject({
			conversas: 0,
			primeiraRespostaSegundos: null,
			foraDoHorario: 0,
			viraramLead: 0,
		})
		expect(p.porHora).toEqual(Array(24).fill(0))
		expect(Object.values(p.desfechos)).toEqual(Array(DESFECHOS_DA_CONVERSA.length).fill(0))
	})

	it('a primeira resposta é a mediana: uma noite parada não estica o número', () => {
		const t = '2026-12-10T13:00:00Z'
		const de = (...segundos: number[]) =>
			painelDaDuda(
				segundos.map(s => chamou(t, s)),
				DEZEMBRO,
				AGORA,
			).primeiraRespostaSegundos
		expect(de(9)).toBe(9)
		expect(de(3500, 8, 10)).toBe(10)
		expect(de(8, 11)).toBe(10) // 9,5 arredonda
		expect(de(-4)).toBe(0) // o relógio da Meta à frente do nosso
	})

	it('sem a mensagem que abriu, conta na hora da resposta e fica fora da mediana', () => {
		const p = painelDaDuda([conversa({ chamouEm: null })], DEZEMBRO, AGORA)
		expect([p.conversas, p.primeiraRespostaSegundos, p.porHora[10]]).toEqual([1, null, 1])
	})

	it('o horário da equipe é das 8h, inclusive, às 18h, exclusive, em Fortaleza', () => {
		const fora = (iso: string) => painelDaDuda([chamou(iso)], DEZEMBRO, AGORA).foraDoHorario
		expect(fora('2026-12-10T10:59:59Z')).toBe(1) // 7h59
		expect(fora('2026-12-10T11:00:00Z')).toBe(0) // 8h
		expect(fora('2026-12-10T20:59:59Z')).toBe(0) // 17h59
		expect(fora('2026-12-10T21:00:00Z')).toBe(1) // 18h
	})

	it('a hora e o mês são os de Fortaleza', () => {
		// 1h da manhã de 01/12 em UTC ainda é 22h de 30/11
		const virada = chamou('2026-12-01T01:00:00Z')
		expect(painelDaDuda([virada], DEZEMBRO, AGORA).conversas).toBe(0)
		expect(painelDaDuda([virada], Mes.de('2026-11'), AGORA).porHora[22]).toBe(1)
	})

	it('os desfechos somam o total, com cada pessoa num só', () => {
		const todas = [
			conversa({ temLead: true, estado: 'ENTREGUE' }),
			conversa({ temLead: true, estado: 'COM_PESSOA' }),
			conversa({ estado: 'BARRADA' }),
			conversa({ estado: 'ENCERRADA' }),
			conversa({ estado: 'COM_PESSOA' }),
			conversa({ ultimaDaPessoaEm: new Date(AGORA.getTime() - HORA) }),
			conversa(),
		]
		const p = painelDaDuda(todas, DEZEMBRO, AGORA)
		expect(p.desfechos).toEqual({
			VIROU_LEAD: 2,
			SO_OLHANDO: 1,
			SEM_INTERESSE: 1,
			COM_A_EQUIPE: 1,
			CONVERSANDO: 1,
			PAROU_DE_RESPONDER: 1,
		})
		expect(Object.values(p.desfechos).reduce((a, b) => a + b)).toBe(p.conversas)
		expect(p.viraramLead).toBe(2)
	})

	it('24 h exatas sem escrever já é parou de responder', () => {
		const ha = (ms: number) =>
			desfechoDa(conversa({ ultimaDaPessoaEm: new Date(AGORA.getTime() - ms) }), AGORA)
		expect(ha(24 * HORA - 1)).toBe('CONVERSANDO')
		expect(ha(24 * HORA)).toBe('PAROU_DE_RESPONDER')
	})
})

describe('quemEsperaAEquipe', () => {
	it('do mais antigo ao mais novo, de qualquer mês, mesmo quem já virou lead', () => {
		const espera = (id: string, iso: string, dados = {}) =>
			conversa({ id, chamadoEm: new Date(iso), chamadoMotivo: 'Quis negociar', ...dados })
		const lista = quemEsperaAEquipe([
			espera('novo', '2026-12-20T13:00:00Z', { temLead: true }),
			conversa({ id: 'ninguém' }),
			espera('antigo', '2026-11-20T13:00:00Z', { chamadoMotivo: null }),
		])
		expect(lista.map(q => [q.id, q.motivo])).toEqual([
			['antigo', 'Pediu para falar com uma pessoa'],
			['novo', 'Quis negociar'],
		])
	})

	it('o nome que a pessoa disse, depois o do perfil, depois o @', () => {
		const todos = { nome: 'Ana', perfilNome: 'Aninha', perfilUsername: 'ana.s' }
		expect([
			nomeDaPessoa(todos),
			nomeDaPessoa({ ...todos, nome: null }),
			nomeDaPessoa({ ...todos, nome: null, perfilNome: null }),
			nomeDaPessoa({ nome: null, perfilNome: null, perfilUsername: null }),
		]).toEqual(['Ana', 'Aninha', '@ana.s', 'Pessoa do Instagram'])
	})
})
