import { describe, expect, it } from 'bun:test'
import { conversaDaDuda } from './conversaDaDuda.fixture'
import { DIA_MS, type FatosDaPessoa, type PrazosDaEsteira } from './etapaDaEsteira'
import {
	type ContratoLido,
	montarEsteira,
	type OrigemDoCartao,
	type PessoaLida,
	TETO_DE_CARTOES,
} from './montarEsteira'

const AGORA = new Date('2026-12-22T15:00:00-03:00')
const HORA = 3_600_000
const horas = (n: number) => new Date(AGORA.getTime() - n * HORA)
const dias = (n: number) => new Date(AGORA.getTime() - n * DIA_MS)
const PRAZOS: PrazosDaEsteira = {
	leadSemContatoDias: 2,
	clienteSemContatoDias: 7,
	processoParadoDias: 10,
}
const A = { id: 'a', nome: 'Ana' }
const B = { id: 'b', nome: 'Bruno' }
const SEM_ORIGEM: OrigemDoCartao = { canal: null, campanha: null, anuncio: null, link: null }
const META: OrigemDoCartao = { canal: 'META', campanha: 'c', anuncio: 'x', link: null }

const fatos = (mudancas: Partial<FatosDaPessoa> = {}): FatosDaPessoa => ({
	lead: null,
	responsavel: null,
	envio: null,
	visita: null,
	negociacao: null,
	processo: null,
	documentosFaltando: 0,
	followUp: null,
	contratoEm: null,
	vinculadoEm: null,
	registroEm: horas(1),
	...mudancas,
})
const pessoa = (
	id: string,
	mudancas: Partial<FatosDaPessoa> = {},
	resto: Partial<PessoaLida> = {},
): PessoaLida => ({ id, nome: id, origem: SEM_ORIGEM, fatos: fatos(mudancas), ...resto })
const lead = (criadoEm: Date) =>
	({ estado: 'NOVO', criadoEm, atualizadoEm: criadoEm, voltouEm: null }) as const
const novo = (id: string, criadoEm = horas(1), resto: Partial<PessoaLida> = {}) =>
	pessoa(id, { lead: lead(criadoEm) }, resto)
const contrato = (id: string, resto: Partial<ContratoLido> = {}): ContratoLido => ({
	id,
	nome: id,
	origem: SEM_ORIGEM,
	vendedor: A,
	assinadoEm: dias(1),
	...resto,
})

const montar = (mudancas: Partial<Parameters<typeof montarEsteira>[0]> = {}) =>
	montarEsteira({
		pessoas: [],
		contratos: [],
		duda: [],
		filtro: {},
		quantos: { DUDA: 50, TRIAGEM: 50, CORRETOR: 50, VISITA: 50, CREDITO: 50, CONTRATO: 50 },
		prazos: PRAZOS,
		agora: AGORA,
		...mudancas,
	})
const ids = (cartoes: { id: string }[]) => cartoes.map(c => c.id)
const TRES = { DUDA: 3, TRIAGEM: 3, CORRETOR: 3, VISITA: 3, CREDITO: 3, CONTRATO: 3 }

describe('montarEsteira', () => {
	describe('a coluna Duda (130.5)', () => {
		const conversa = (id: string, dados: Parameters<typeof conversaDaDuda>[0] = {}) =>
			conversaDaDuda({ id, ultimaDaPessoaEm: horas(1), respondeuEm: horas(1), ...dados })

		it('quem espera vem primeiro, do mais antigo; depois, quem escreveu por último', () => {
			const { colunas } = montar({
				duda: [
					conversa('escreveu antes', { ultimaDaPessoaEm: horas(5) }),
					conversa('escreveu agora'),
					conversa('espera nova', { estado: 'COM_PESSOA', chamadoEm: horas(2) }),
					conversa('espera antiga', { estado: 'COM_PESSOA', chamadoEm: horas(50) }),
				],
			})
			expect(ids(colunas.DUDA.cartoes)).toEqual([
				'espera antiga',
				'espera nova',
				'escreveu agora',
				'escreveu antes',
			])
			expect(colunas.DUDA.cartoes[0]).toMatchObject({ motivo: 'PEDIU_PESSOA', desde: horas(50) })
		})

		it('nunca fica parada, por mais que espere: o prazo não é o do lead', () => {
			const { colunas, parados } = montar({
				duda: [conversa('1', { estado: 'COM_PESSOA', chamadoEm: dias(30) })],
			})
			expect([colunas.DUDA.agora, colunas.DUDA.parados, parados]).toEqual([1, 0, 0])
		})

		it('sai quem virou lead, quem sumiu há 24 h, quem só olhava e quem a equipe já respondeu', () => {
			const { colunas } = montar({
				duda: [
					conversa('lead', { temLead: true, chamadoEm: horas(1) }),
					conversa('sumiu', { ultimaDaPessoaEm: horas(24) }),
					conversa('barrada', { estado: 'BARRADA' }),
					conversa('com a equipe', { estado: 'COM_PESSOA' }),
				],
			})
			expect(colunas.DUDA.agora).toBe(0)
		})

		it('diz o que falta: só o WhatsApp, ou a conversa ainda no meio', () => {
			const { colunas } = montar({
				duda: [
					conversa('quase', { respostas: 5, ultimaDaPessoaEm: horas(1) }),
					conversa('falta a renda', { respostas: 5, temTelefone: true, ultimaDaPessoaEm: horas(2) }),
				],
			})
			expect(colunas.DUDA.cartoes.map(c => [c.motivo, c.quantidade])).toEqual([
				['FALTA_O_WHATSAPP', 5],
				['CONVERSANDO', 5],
			])
		})

		it('o filtro de corretor a esvazia; o de canal só a mostra no Instagram', () => {
			const duda = [conversa('1')]
			const agora = (filtro: object) => montar({ duda, filtro }).colunas.DUDA.agora
			expect([
				agora({}),
				agora({ corretor: A.id }),
				agora({ canal: 'SITE' }),
				agora({ canal: 'INSTAGRAM' }),
			]).toEqual([1, 0, 0, 1])
		})
	})

	it('o número da coluna conta os que ficaram de fora do corte', () => {
		const pessoas = ['1', '2', '3', '4', '5'].map(id => novo(id))
		const { colunas } = montar({ pessoas, quantos: TRES })
		expect(colunas.TRIAGEM.agora).toBe(5)
		expect(colunas.TRIAGEM.cartoes).toHaveLength(3)
	})

	it('nunca devolve mais cartões que o teto', () => {
		const pessoas = Array.from({ length: TETO_DE_CARTOES + 1 }, (_, i) => novo(String(i)))
		const { colunas } = montar({
			pessoas,
			quantos: { ...TRES, TRIAGEM: TETO_DE_CARTOES + 1 },
		})
		expect(colunas.TRIAGEM.cartoes).toHaveLength(TETO_DE_CARTOES)
		expect(colunas.TRIAGEM.agora).toBe(TETO_DE_CARTOES + 1)
	})

	it('parados soma os vermelhos de todas as colunas, mesmo os cortados', () => {
		const vencidos = ['1', '2', '3', '4'].map(id => novo(id, dias(2)))
		const credito = pessoa('5', {
			negociacao: { viva: true, criadaEm: dias(30), movimentoEm: dias(11) },
		})
		const r = montar({ pessoas: [...vencidos, credito, novo('6')], quantos: TRES })
		expect(r.colunas.TRIAGEM.parados).toBe(4)
		expect(r.colunas.CREDITO.parados).toBe(1)
		expect(r.parados).toBe(5)
	})

	it('do mais recente para o mais antigo, o vencido inclusive (Gabriel, 28/12)', () => {
		// `falar` espera há 5 dias num prazo de 2; `combinar`, há 8 num prazo de 7.
		const falar = pessoa('falar', { responsavel: A, lead: lead(dias(5)) })
		const combinar = pessoa('combinar', {
			responsavel: A,
			lead: { ...lead(dias(8)), estado: 'CONTATO_REALIZADO' },
			registroEm: dias(8),
		})
		const emDia = pessoa('em dia', {
			responsavel: A,
			lead: { ...lead(dias(6)), estado: 'CONTATO_REALIZADO' },
			registroEm: dias(6),
		})
		const { colunas } = montar({ pessoas: [emDia, combinar, falar] })
		expect(ids(colunas.CORRETOR.cartoes)).toEqual(['falar', 'em dia', 'combinar'])
	})

	it('o mais recente primeiro, visita mais próxima, contrato mais recente, empate por id', () => {
		const visita = (id: string, emHoras: number) =>
			pessoa(id, {
				visita: {
					estado: 'AGENDADA',
					criadaEm: dias(1),
					inicioEm: horas(-emHoras),
					fimEm: horas(-emHoras - 1),
				},
			})
		const credito = (id: string, movimentoEm: Date) =>
			pessoa(id, { negociacao: { viva: true, criadaEm: dias(5), movimentoEm } })
		const { colunas } = montar({
			pessoas: [
				novo('b', horas(2)),
				novo('c', horas(3)),
				novo('a', horas(2)),
				visita('longe', 48),
				visita('perto', 24),
				credito('mexeu', dias(1)),
				credito('parado', dias(3)),
			],
			contratos: [
				contrato('antigo', { assinadoEm: dias(9) }),
				contrato('b', { assinadoEm: dias(2) }),
				contrato('a', { assinadoEm: dias(2) }),
			],
		})
		expect(ids(colunas.TRIAGEM.cartoes)).toEqual(['a', 'b', 'c'])
		expect(ids(colunas.VISITA.cartoes)).toEqual(['perto', 'longe'])
		expect(ids(colunas.CREDITO.cartoes)).toEqual(['mexeu', 'parado'])
		expect(ids(colunas.CONTRATO.cartoes)).toEqual(['a', 'b', 'antigo'])
	})

	it('a Visita põe a data mais perto de agora primeiro, passada ou futura', () => {
		const visitou = (id: string, inicioEm: Date) =>
			pessoa(id, { visita: { estado: 'REALIZADA', criadaEm: dias(30), inicioEm, fimEm: inicioEm } })
		const marcada = (id: string, inicioEm: Date) =>
			pessoa(id, { visita: { estado: 'AGENDADA', criadaEm: dias(30), inicioEm, fimEm: inicioEm } })
		const { colunas } = montar({
			pessoas: [
				visitou('há três semanas', dias(21)),
				marcada('em dez dias', dias(-10)),
				visitou('ontem', dias(1)),
				marcada('amanhã', horas(-20)),
			],
		})
		expect(ids(colunas.VISITA.cartoes)).toEqual(['amanhã', 'ontem', 'em dez dias', 'há três semanas'])
		expect(colunas.VISITA.parados).toBe(0)
	})

	it('o filtro de corretor usa quem recebeu o envio na espera do aceite, e o vendedor no Contrato', () => {
		const espera = pessoa('espera', {
			responsavel: A,
			envio: {
				situacao: 'AGUARDANDO',
				corretor: B,
				enviadoEm: horas(1),
				expiraEm: horas(-1),
				fim: horas(-1),
				distribuicao: null,
			},
		})
		const deB = pessoa('de B', { responsavel: B, lead: lead(horas(1)) })
		const deA = pessoa('de A', { responsavel: A, lead: lead(horas(1)) })
		// Na Triagem o cartão leva o nome de quem recusou, mas ninguém é responsável.
		const recusado = pessoa('recusado', {
			envio: {
				situacao: 'RECUSADO',
				corretor: B,
				enviadoEm: horas(2),
				expiraEm: horas(1),
				fim: horas(1),
				distribuicao: null,
			},
		})
		const { colunas } = montar({
			pessoas: [espera, deB, deA, recusado],
			contratos: [contrato('vendeu B', { vendedor: B }), contrato('vendeu A')],
			filtro: { corretor: B.id },
		})
		expect(ids(colunas.CORRETOR.cartoes).sort()).toEqual(['de B', 'espera'])
		expect(colunas.CORRETOR.agora).toBe(2)
		expect(colunas.TRIAGEM.agora).toBe(0)
		expect(ids(colunas.CONTRATO.cartoes)).toEqual(['vendeu B'])
	})

	it('o filtro de origem traz só o canal pedido, contratos inclusive', () => {
		const dados = {
			pessoas: [novo('meta', horas(1), { origem: META }), novo('sem')],
			contratos: [contrato('c meta', { origem: META }), contrato('c sem')],
		}
		const sem = montar({ ...dados, filtro: { canal: 'SEM_ORIGEM' } }).colunas
		expect(ids(sem.TRIAGEM.cartoes)).toEqual(['sem'])
		expect(ids(sem.CONTRATO.cartoes)).toEqual(['c sem'])
		const meta = montar({ ...dados, filtro: { canal: 'META' } }).colunas
		expect(ids(meta.TRIAGEM.cartoes)).toEqual(['meta'])
		expect(ids(meta.CONTRATO.cartoes)).toEqual(['c meta'])
	})

	it('o cartão leva a posição; o do contrato, a assinatura e o vendedor', () => {
		const { colunas } = montar({
			pessoas: [novo('lead', horas(5), { origem: META })],
			contratos: [contrato('venda')],
		})
		expect(colunas.TRIAGEM.cartoes).toEqual([
			{
				id: 'lead',
				nome: 'lead',
				motivo: 'CHEGOU',
				desde: horas(5),
				parado: false,
				quando: null,
				quantidade: null,
				etapa: null,
				corretor: null,
				origem: META,
				podeEnviar: true,
			},
		])
		expect(colunas.CONTRATO.cartoes).toEqual([
			{
				id: 'venda',
				nome: 'venda',
				motivo: 'ASSINOU',
				desde: dias(1),
				parado: false,
				quando: null,
				quantidade: null,
				etapa: null,
				corretor: A,
				origem: SEM_ORIGEM,
				podeEnviar: false,
			},
		])
	})

	const pode = (p: PessoaLida) => {
		const { colunas } = montar({ pessoas: [p] })
		return Object.values(colunas).flatMap(c => c.cartoes)[0]?.podeEnviar
	}

	it('só a Triagem com lead na fila pode ser enviada', () => {
		expect(pode(novo('novo'))).toBe(true)
		expect(pode(pessoa('sem-lead'))).toBe(false)
		expect(pode(novo('com-dono', horas(1), { fatos: fatos({ lead: lead(horas(1)), responsavel: A }) }))).toBe(
			false,
		)
		const fora = { ...lead(horas(1)), estado: 'SEM_POSSIBILIDADE' } as const
		const depoisDaRecusa = pessoa('fora', {
			lead: fora,
			negociacao: { viva: true, criadaEm: dias(5), movimentoEm: dias(4) },
			processo: { etapa: 'CREDITO_NAO_APROVADO', movimentoEm: dias(4), encerradoEm: dias(4) },
			visita: { estado: 'NAO_COMPARECEU', criadaEm: dias(3), inicioEm: dias(2), fimEm: dias(2) },
		})
		expect(montar({ pessoas: [depoisDaRecusa] }).colunas.TRIAGEM.cartoes[0]?.podeEnviar).toBe(false)
		// Lead na fila: quem segura é só a negociação viva.
		const comNegociacao = { ...depoisDaRecusa, fatos: { ...depoisDaRecusa.fatos, lead: lead(horas(1)) } }
		expect(montar({ pessoas: [comNegociacao] }).colunas.TRIAGEM.cartoes[0]?.podeEnviar).toBe(false)
	})

	it('o envio recusado ou expirado pode ser enviado de novo; o que espera o aceite, não', () => {
		const com = (situacao: 'RECUSADO' | 'EXPIRADO' | 'AGUARDANDO') =>
			pessoa(situacao, {
				lead: lead(horas(3)),
				envio: {
					situacao,
					corretor: B,
					enviadoEm: horas(2),
					expiraEm: horas(1),
					fim: horas(1),
					distribuicao: null,
				},
			})
		expect(pode(com('RECUSADO'))).toBe(true)
		expect(pode(com('EXPIRADO'))).toBe(true)
		expect(pode(com('AGUARDANDO'))).toBe(false)
		expect(montar({ pessoas: [com('AGUARDANDO')] }).comADistribuicao).toEqual([])
	})

	describe('com a distribuição automática', () => {
		const envio = {
			situacao: 'AGUARDANDO',
			corretor: B,
			enviadoEm: horas(0.02),
			expiraEm: horas(-0.05),
			fim: horas(-0.05),
			distribuicao: { tentativa: 1, de: 3 },
		} as const
		const com = (mudancas: Partial<FatosDaPessoa> = {}, resto: Partial<PessoaLida> = {}, id = 'lead') =>
			pessoa(id, { lead: lead(horas(3)), envio, ...mudancas }, resto)

		it('o cartão em Corretor pode ser enviado, e o lead vem na lista com o responsável e a tentativa', () => {
			const { colunas, comADistribuicao } = montar({
				pessoas: [com({ responsavel: A }), com({}, { nome: null }, 'sem nome')],
			})
			expect(colunas.CORRETOR.cartoes.map(c => c.podeEnviar)).toEqual([true, true])
			const doLead = {
				situacao: 'AGUARDANDO',
				corretor: 'Bruno',
				expiraEm: horas(-0.05),
				distribuicao: { tentativa: 1, de: 3 },
			} as const
			expect(comADistribuicao).toEqual([
				{ id: 'lead', nome: 'lead', responsavel: A, envio: doLead },
				{ id: 'sem nome', nome: 'Cliente sem nome', responsavel: null, envio: doLead },
			])
		})

		it('o envio que já acabou não está com ela', () => {
			for (const situacao of ['EXPIRADO', 'RECUSADO', 'ACEITO'] as const)
				expect(montar({ pessoas: [com({ envio: { ...envio, situacao } })] }).comADistribuicao).toEqual([])
		})

		it('fora da fila, por negociação viva ou estado, nem botão nem lista', () => {
			const foraDaFila = [
				com({ negociacao: { viva: true, criadaEm: dias(2), movimentoEm: dias(1) } }),
				com({ lead: { ...lead(horas(3)), estado: 'SEM_POSSIBILIDADE' } }),
			]
			for (const p of foraDaFila) {
				expect(pode(p)).not.toBe(true)
				expect(montar({ pessoas: [p] }).comADistribuicao).toEqual([])
			}
			// crédito recusado e visita desmarcada depois: em Corretor, com a negociação ainda viva
			const emCorretor = com({
				negociacao: { viva: true, criadaEm: dias(5), movimentoEm: dias(4) },
				processo: { etapa: 'CREDITO_NAO_APROVADO', movimentoEm: dias(4), encerradoEm: dias(4) },
				visita: { estado: 'NAO_COMPARECEU', criadaEm: dias(3), inicioEm: dias(2), fimEm: dias(2) },
			})
			const { colunas, comADistribuicao } = montar({ pessoas: [emCorretor] })
			expect(colunas.CORRETOR.cartoes.map(c => c.podeEnviar)).toEqual([false])
			expect(comADistribuicao).toEqual([])
		})

		it('com visita marcada, o cartão da Visita segue sem botão, e o lead está na lista', () => {
			const visita = {
				estado: 'AGENDADA',
				criadaEm: dias(1),
				inicioEm: horas(-24),
				fimEm: horas(-25),
			} as const
			const { colunas, comADistribuicao } = montar({ pessoas: [com({ visita })] })
			expect(colunas.VISITA.cartoes.map(c => c.podeEnviar)).toEqual([false])
			expect(ids(comADistribuicao)).toEqual(['lead'])
		})

		it('o filtro e o corte dos cartões não mexem na lista', () => {
			const pessoas = ['1', '2', '3', '4', '5'].map(id => com({}, {}, id))
			const { colunas, comADistribuicao } = montar({
				pessoas,
				quantos: TRES,
				filtro: { corretor: A.id, canal: 'META' },
			})
			expect(colunas.CORRETOR.agora).toBe(0)
			expect(ids(comADistribuicao)).toEqual(['1', '2', '3', '4', '5'])
			const cortada = montar({ pessoas, quantos: TRES })
			expect(cortada.colunas.CORRETOR.cartoes).toHaveLength(3)
			expect(cortada.comADistribuicao).toHaveLength(5)
		})
	})

	it('o contrato não pode ser enviado', () => {
		expect(montar({ contratos: [contrato('k')] }).colunas.CONTRATO.cartoes[0]?.podeEnviar).toBe(false)
	})

	it('sem nome vira "Cliente sem nome"', () => {
		const { colunas } = montar({
			pessoas: [novo('1', horas(1), { nome: null })],
			contratos: [contrato('2', { nome: null })],
		})
		expect(colunas.TRIAGEM.cartoes[0]?.nome).toBe('Cliente sem nome')
		expect(colunas.CONTRATO.cartoes[0]?.nome).toBe('Cliente sem nome')
	})

	it('quem comprou e recomeçou aparece em Contrato e na coluna do atendimento', () => {
		const voltou = pessoa('v', {
			contratoEm: dias(30),
			negociacao: { viva: true, criadaEm: dias(2), movimentoEm: dias(1) },
		})
		const { colunas } = montar({
			pessoas: [voltou],
			contratos: [contrato('v', { assinadoEm: dias(30) })],
		})
		expect(ids(colunas.CREDITO.cartoes)).toEqual(['v'])
		expect(ids(colunas.CONTRATO.cartoes)).toEqual(['v'])
	})
})
