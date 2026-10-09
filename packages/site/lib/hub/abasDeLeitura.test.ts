import { describe, expect, it } from 'bun:test'
import { caminhoDoHistorico, eventoNaAba, interesseNaAba, visitaNaAba } from './abasDeLeitura'

const em = (dia: string, hora = '10:00') => new Date(`2026-08-${dia}T${hora}:00-03:00`)

describe('hub · abas Interesses, Visitas e Histórico: o que a API manda vira a linha', () => {
	it('interesse: unidade, metragem e valor, a situação legível, desde quando e quem atendeu', () => {
		expect(
			interesseNaAba({
				id: 'i1',
				unidade: 'Reserva do Vale · T2 · 704',
				unidadeId: 'u1',
				metragem: '78.00',
				valor: '342000.00',
				estado: 'VISITA_AGENDADA',
				desdeEm: em('12'),
				atualizadoEm: em('18'),
				corretor: null,
			}),
		).toEqual({
			id: 'i1',
			unidade: 'Reserva do Vale · T2 · 704',
			detalhe: '78 m² · R$ 342.000',
			situacao: { rotulo: 'Visita agendada', tom: 'info' },
			desde: '12/08/2026',
			corretor: '—',
		})
	})

	it('visita: dia e horário, a situação, e o motivo com as remarcações na observação', () => {
		const base = {
			id: 'v1',
			unidade: 'Reserva do Vale · T3 · 102',
			inicioEm: em('22', '09:00'),
			fimEm: em('22', '10:00'),
			local: 'No imóvel',
			corretor: 'Corretor de Teste',
		}
		expect(visitaNaAba({ ...base, estado: 'CANCELADA', motivo: 'Cliente viajou', remarcacoes: 2 })).toEqual({
			id: 'v1',
			quando: '22/08/2026 · 09:00–10:00',
			unidade: 'Reserva do Vale · T3 · 102',
			local: 'No imóvel',
			situacao: { rotulo: 'Cancelada', tom: 'neutro' },
			observacao: 'Cliente viajou · remarcada 2 vezes',
			corretor: 'Corretor de Teste',
		})
		expect(visitaNaAba({ ...base, estado: 'REALIZADA', motivo: null, remarcacoes: 1 })).toMatchObject({
			situacao: { rotulo: 'Realizada', tom: 'green' },
			observacao: 'remarcada 1 vez',
		})
		expect(visitaNaAba({ ...base, estado: 'AGENDADA', motivo: null, remarcacoes: 0 }).observacao).toBe('—')
	})

	it('evento: dia e hora, a leitura da ação e quem fez', () => {
		expect(
			eventoNaAba({
				id: 'e1',
				em: em('13', '14:32'),
				acao: 'avancar_interesse',
				entidade: 'interesse',
				entidadeId: 'i1',
				autorTipo: 'CLIENTE',
				autor: null,
				papel: null,
				dados: { estado: 'UNIDADE_ESCOLHIDA' },
			}),
		).toEqual({
			id: 'e1',
			dia: '13/08',
			hora: '14:32',
			titulo: 'Interesse atualizado',
			tipo: 'NEGOCIACAO_INICIADA',
			alvo: 'unidade escolhida',
			autor: { nome: 'Cliente', perfil: 'pelo app' },
		})
	})
})

/** Task 19: o histórico do processo vem da rota do correspondente; o do cliente e o da negociação, da de sempre. */
describe('hub · a rota de cada histórico', () => {
	it('cliente e negociação seguem a rota da carteira; o processo, a do correspondente', () => {
		expect(caminhoDoHistorico('clientes', 'c1')).toBe('/hub/admin/clientes/c1/historico')
		expect(caminhoDoHistorico('negociacoes', 'n1')).toBe('/hub/admin/negociacoes/n1/historico')
		expect(caminhoDoHistorico('processos', 'p1')).toBe('/hub/correspondente/processos/p1/historico')
	})
})

/** Task 93 (reunião de 08/10): o interesse novo não tem unidade, metragem nem, às vezes, valor. */
describe('hub · aba Interesses sem unidade', () => {
	it('a linha mostra o valor do prédio, sem "NaN m²"', () => {
		const linha = interesseNaAba({
			id: 'i1',
			unidade: 'Reserva do Vale · Térreo',
			unidadeId: null,
			metragem: null,
			valor: '281000.00',
			estado: 'VISITA_AGENDADA',
			desdeEm: new Date('2026-10-01T12:00:00Z'),
			atualizadoEm: new Date('2026-10-01T12:00:00Z'),
			corretor: null,
		})
		expect(linha.unidade).toBe('Reserva do Vale · Térreo')
		expect(linha.detalhe).toBe('R$ 281.000')
	})
})
