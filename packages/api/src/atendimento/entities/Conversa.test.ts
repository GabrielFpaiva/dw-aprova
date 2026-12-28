import { describe, expect, it } from 'bun:test'
import { Canal, EstadoConversa, MotivoDaBarra } from '@atendimento/enums'
import { Conversa, type ConversaProps, VOLTA_DO_BOT_EM_MS } from './Conversa'

const LEAD_ID = '6b0f6c2e-1d4a-4f7e-9a51-3c2d8e7f9a10'
const T = new Date('2026-12-03T12:00:00Z')
const depois = (ms: number) => new Date(T.getTime() + ms)
const HORA = 60 * 60 * 1000
const MINUTO = 60 * 1000

const QUALIFICADA = {
	rendaCentavos: 280_000,
	carteiraAssinada: true,
	fgts: true,
	restricaoNoNome: false,
	nome: 'Maria',
	telefone: '83998765432',
}

const nova = () => Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1784' })

const qualificada = (parcial = {}) => {
	const conversa = nova()
	conversa.qualificar({ ...QUALIFICADA, ...parcial })
	return conversa
}

describe('Conversa', () => {
	it('abre qualificando, com o anúncio de origem', () => {
		const conversa = Conversa.abrir({
			canal: Canal.INSTAGRAM,
			contato: ' 1784 ',
			anuncioId: '120210',
			anuncioTitulo: 'Mangabeira 2 quartos',
		})
		expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
		expect(conversa.contato).toBe('1784')
		expect(conversa.anuncioId).toBe('120210')
		expect(conversa.botFala).toBe(true)
		expect(conversa.leadId).toBeNull()
	})

	it('grava o anúncio da primeira mensagem que o traz, e não o troca depois', () => {
		const conversa = nova()
		conversa.veioDoAnuncio('120210', 'Mangabeira')
		conversa.veioDoAnuncio('999', 'Outro')
		expect([conversa.anuncioId, conversa.anuncioTitulo]).toEqual(['120210', 'Mangabeira'])
	})

	it('anúncio em branco não conta', () => {
		const conversa = nova()
		conversa.veioDoAnuncio(' ', 'Título')
		expect([conversa.anuncioId, conversa.anuncioTitulo]).toEqual([null, null])
	})

	it('recusa contato em branco', () => {
		expect(() => Conversa.abrir({ canal: Canal.INSTAGRAM, contato: ' ' })).toThrow('CONTATO_INVALIDO')
	})

	it('corta o título do anúncio na coluna, sem recusar a mensagem', () => {
		const conversa = Conversa.abrir({ canal: Canal.INSTAGRAM, contato: '1', anuncioTitulo: 'x'.repeat(300) })
		expect(conversa.anuncioTitulo).toHaveLength(255)
	})

	it('entrega com a qualificação completa', () => {
		const conversa = qualificada()
		conversa.entregue(LEAD_ID)
		expect(conversa.estado).toBe(EstadoConversa.ENTREGUE)
		expect(conversa.leadId).toBe(LEAD_ID)
		expect(conversa.botFala).toBe(true)
	})

	it('não entrega com a qualificação incompleta', () => {
		const conversa = nova()
		conversa.qualificar({ ...QUALIFICADA, telefone: null })
		expect(() => conversa.entregue(LEAD_ID)).toThrow('QUALIFICACAO_INCOMPLETA')
	})

	describe('D-14: quem o bot barra', () => {
		it.each([[MotivoDaBarra.SO_OLHANDO], [MotivoDaBarra.SEM_PLANO_EM_12_MESES]])('barra por %p', motivo => {
			const conversa = nova()
			conversa.barrada(motivo)
			expect(conversa.estado).toBe(EstadoConversa.BARRADA)
			expect(conversa.botFala).toBe(false)
		})

		it('sem resposta, só depois da segunda tentativa', () => {
			const conversa = nova()
			conversa.qualificacaoPerguntada()
			expect(() => conversa.barrada(MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO)).toThrow(
				'BARRA_ANTES_DA_SEGUNDA_TENTATIVA',
			)
			conversa.qualificacaoPerguntada()
			conversa.barrada(MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO)
			expect(conversa.estado).toBe(EstadoConversa.BARRADA)
		})

		it('uma resposta entre as tentativas zera a conta', () => {
			const conversa = nova()
			conversa.qualificacaoPerguntada()
			conversa.qualificar({ fgts: true })
			conversa.qualificacaoPerguntada()
			expect(conversa.tentativasSemResposta).toBe(1)
			expect(() => conversa.barrada(MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO)).toThrow(
				'BARRA_ANTES_DA_SEGUNDA_TENTATIVA',
			)
		})

		it('repetir o que já disse não zera a conta', () => {
			const conversa = nova()
			conversa.qualificar({ fgts: true })
			conversa.qualificacaoPerguntada()
			conversa.qualificar({ fgts: true })
			conversa.qualificacaoPerguntada()
			conversa.barrada(MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO)
			expect(conversa.estado).toBe(EstadoConversa.BARRADA)
		})

		it('recusa motivo fora da lista', () => {
			expect(() => nova().barrada('RENDA_ALTA' as MotivoDaBarra)).toThrow('TRANSICAO_INVALIDA')
		})

		it('não barra renda acima do teto, restrição, renda baixa, sem FGTS e autônomo: vira lead', () => {
			for (const parcial of [
				{ rendaCentavos: 1_500_000 },
				{ restricaoNoNome: true },
				{ rendaCentavos: 90_000 },
				{ fgts: false },
				{ carteiraAssinada: false },
			]) {
				const conversa = qualificada(parcial)
				conversa.entregue(LEAD_ID)
				expect(conversa.estado).toBe(EstadoConversa.ENTREGUE)
			}
		})
	})

	describe('D-20: o bot volta 24 h depois da equipe', () => {
		it('o prazo é de 24 h', () => {
			expect(VOLTA_DO_BOT_EM_MS).toBe(24 * HORA)
		})

		it('a equipe entrou: o bot cala', () => {
			const conversa = nova()
			conversa.equipeEscreveu(T)
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
			expect(conversa.botFala).toBe(false)
		})

		it('antes das 24 h a pessoa escreve e o bot segue calado', () => {
			const conversa = nova()
			conversa.equipeEscreveu(T)
			conversa.pessoaEscreveu(depois(24 * HORA - MINUTO))
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('com 24 h o bot volta a qualificar', () => {
			const conversa = nova()
			conversa.qualificacaoPerguntada()
			conversa.equipeEscreveu(T)
			conversa.pessoaEscreveu(depois(24 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(conversa.comPessoaDesde).toEqual(T)
			expect(conversa.tentativasSemResposta).toBe(0)
			expect(conversa.botFala).toBe(true)
		})

		it('com lead, volta a ENTREGUE', () => {
			const conversa = qualificada()
			conversa.entregue(LEAD_ID)
			conversa.equipeEscreveu(T)
			conversa.pessoaEscreveu(depois(24 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.ENTREGUE)
		})

		it('a última mensagem da equipe vale', () => {
			const conversa = nova()
			conversa.equipeEscreveu(T)
			conversa.equipeEscreveu(depois(10 * HORA))
			conversa.pessoaEscreveu(depois(34 * HORA - MINUTO))
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
			conversa.pessoaEscreveu(depois(34 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
		})

		it('um eco atrasado não puxa o prazo para trás', () => {
			const conversa = nova()
			conversa.equipeEscreveu(depois(10 * HORA))
			conversa.equipeEscreveu(T)
			expect(conversa.comPessoaDesde).toEqual(depois(10 * HORA))
		})

		it('o eco atrasado de antes da volta não cala o bot de novo (Codex na #411)', () => {
			const conversa = nova()
			conversa.equipeEscreveu(depois(10 * HORA))
			conversa.pessoaEscreveu(depois(34 * HORA))
			expect(conversa.botFala).toBe(true)
			conversa.equipeEscreveu(T)
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
			conversa.equipeEscreveu(depois(10 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
		})

		it('o eco atrasado mais novo que a última da equipe cala o bot: ela escreveu dentro das 24 h', () => {
			const conversa = nova()
			conversa.equipeEscreveu(T)
			conversa.pessoaEscreveu(depois(24 * HORA))
			conversa.equipeEscreveu(depois(24 * HORA - MINUTO))
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
			expect(conversa.comPessoaDesde).toEqual(depois(24 * HORA - MINUTO))
		})

		it('vale para quem pediu uma pessoa, mesmo sem a equipe responder', () => {
			const conversa = nova()
			conversa.chamouPessoa(T)
			conversa.pessoaEscreveu(depois(24 * HORA - MINUTO))
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
			conversa.pessoaEscreveu(depois(24 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
		})

		it('chamar uma pessoa com WhatsApp guarda o lead', () => {
			const conversa = nova()
			conversa.chamouPessoa(T, { leadId: LEAD_ID })
			expect(conversa.leadId).toBe(LEAD_ID)
			conversa.pessoaEscreveu(depois(24 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.ENTREGUE)
		})

		it('a encerrada que escreve de novo volta ao bot (decisão do Gabriel, 03/12)', () => {
			const conversa = nova()
			conversa.qualificacaoPerguntada()
			conversa.semInteresse()
			conversa.pessoaEscreveu(depois(72 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(conversa.tentativasSemResposta).toBe(0)
			expect(conversa.botFala).toBe(true)
		})

		it('a encerrada com lead volta a ENTREGUE', () => {
			const conversa = qualificada()
			conversa.entregue(LEAD_ID)
			conversa.semInteresse()
			conversa.pessoaEscreveu(T)
			expect(conversa.estado).toBe(EstadoConversa.ENTREGUE)
		})

		it('a barrada que escreve de novo volta a qualificar, com o que já disse (D-24)', () => {
			const conversa = nova()
			conversa.qualificar({ nome: 'Carla' })
			conversa.qualificacaoPerguntada()
			conversa.qualificacaoPerguntada()
			conversa.barrada(MotivoDaBarra.SEM_RESPOSTA_DA_QUALIFICACAO)
			conversa.pessoaEscreveu(depois(MINUTO))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
			expect(conversa.tentativasSemResposta).toBe(0)
			expect(conversa.qualificacao.nome).toBe('Carla')
			expect(conversa.leadId).toBeNull()
			expect(conversa.botFala).toBe(true)
		})

		it('em QUALIFICANDO e ENTREGUE, a mensagem da pessoa não muda o estado', () => {
			const conversa = nova()
			conversa.pessoaEscreveu(depois(48 * HORA))
			expect(conversa.estado).toBe(EstadoConversa.QUALIFICANDO)
			const entregue = qualificada()
			entregue.entregue(LEAD_ID)
			entregue.pessoaEscreveu(depois(48 * HORA))
			expect(entregue.estado).toBe(EstadoConversa.ENTREGUE)
		})
	})

	describe('quem espera a equipe (130.5)', () => {
		const chamada = () => {
			const conversa = nova()
			conversa.chamouPessoa(T, { motivo: 'Quis negociar o valor da entrada' })
			return conversa
		}
		const espera = (c: Conversa) => [c.chamadoEm, c.chamadoMotivo]

		it('o chamado guarda a hora e o motivo, cortado na coluna', () => {
			expect(espera(chamada())).toEqual([T, 'Quis negociar o valor da entrada'])
			const longa = nova()
			longa.chamouPessoa(T, { motivo: 'x'.repeat(500) })
			expect(longa.chamadoMotivo).toHaveLength(160)
		})

		it('a resposta da equipe tira da espera', () => {
			const conversa = chamada()
			conversa.equipeEscreveu(depois(MINUTO))
			expect(espera(conversa)).toEqual([null, null])
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
		})

		it('o eco atrasado da equipe, de antes do chamado, não tira', () => {
			const conversa = chamada()
			conversa.equipeEscreveu(depois(-MINUTO))
			expect(conversa.chamadoEm).toEqual(T)
		})

		it('a equipe que entra sem ninguém chamar não põe na espera', () => {
			const conversa = nova()
			conversa.equipeEscreveu(T)
			expect(conversa.chamadoEm).toBeNull()
		})

		it('"Já resolvi" tira da espera uma vez, e a Duda segue calada', () => {
			const conversa = chamada()
			expect(conversa.resolverChamado()).toBe(true)
			expect(espera(conversa)).toEqual([null, null])
			expect(conversa.estado).toBe(EstadoConversa.COM_PESSOA)
			expect(conversa.botFala).toBe(false)
			expect(conversa.resolverChamado()).toBe(false)
		})

		it('a volta ao bot, 24 h depois, tira da espera', () => {
			const conversa = chamada()
			conversa.pessoaEscreveu(depois(24 * HORA - 1))
			expect(conversa.chamadoEm).toEqual(T)
			conversa.pessoaEscreveu(depois(24 * HORA))
			expect(espera(conversa)).toEqual([null, null])
		})

		it('o eco que era do bot devolve o chamado', () => {
			const conversa = chamada()
			const antes = Conversa.restore(conversa.props())
			conversa.equipeEscreveu(depois(MINUTO))
			conversa.ecoEraDoBot(antes)
			expect(espera(conversa)).toEqual([T, 'Quis negociar o valor da entrada'])
		})
	})

	it('guarda o perfil do Instagram, cortado na coluna, e a leitura vazia não apaga', () => {
		const conversa = nova()
		conversa.guardarPerfil({ nome: 'n'.repeat(200), username: 'carla.m' })
		conversa.guardarPerfil({ nome: null, username: null })
		expect(conversa.perfilNome).toHaveLength(120)
		expect(conversa.perfilUsername).toBe('carla.m')
	})

	describe('transições recusadas', () => {
		it('lead da passagem só na conversa com a equipe e ainda sem lead', () => {
			expect(() => nova().leadDaPassagem(LEAD_ID)).toThrow('TRANSICAO_INVALIDA')
			const comEquipe = nova()
			comEquipe.chamouPessoa(T)
			comEquipe.leadDaPassagem(LEAD_ID)
			expect([comEquipe.estado, comEquipe.leadId]).toEqual([EstadoConversa.COM_PESSOA, LEAD_ID])
			expect(() => comEquipe.leadDaPassagem(crypto.randomUUID())).toThrow('TRANSICAO_INVALIDA')
		})

		it('entregar uma barrada', () => {
			const conversa = qualificada()
			conversa.barrada(MotivoDaBarra.SO_OLHANDO)
			expect(() => conversa.entregue(LEAD_ID)).toThrow('TRANSICAO_INVALIDA')
		})

		it('chamar pessoa numa encerrada', () => {
			const conversa = nova()
			conversa.semInteresse()
			expect(conversa.estado).toBe(EstadoConversa.ENCERRADA)
			expect(() => conversa.chamouPessoa(T)).toThrow('TRANSICAO_INVALIDA')
		})

		it('qualificar quem está com uma pessoa', () => {
			const conversa = nova()
			conversa.equipeEscreveu(T)
			expect(() => conversa.qualificar({ fgts: true })).toThrow('TRANSICAO_INVALIDA')
		})
	})

	describe('restore', () => {
		const props = (): ConversaProps => qualificada().props()

		it('volta igual', () => {
			const conversa = qualificada()
			conversa.equipeEscreveu(T)
			expect(Conversa.restore(conversa.props()).props()).toEqual(conversa.props())
		})

		it.each<[string, Partial<ConversaProps>]>([
			['estado desconhecido', { estado: 'X' as EstadoConversa }],
			['canal desconhecido', { canal: 'SMS' as Canal }],
			['tentativas negativas', { tentativasSemResposta: -1 }],
			['COM_PESSOA sem data', { estado: EstadoConversa.COM_PESSOA, comPessoaDesde: null }],
			['ENTREGUE sem lead', { estado: EstadoConversa.ENTREGUE, leadId: null }],
		])('quebra com %s', (_, parcial) => {
			expect(() => Conversa.restore({ ...props(), ...parcial })).toThrow('CONVERSA_CORROMPIDA')
		})

		it('quebra com qualificação inválida', () => {
			const p = props()
			expect(() =>
				Conversa.restore({ ...p, qualificacao: { ...p.qualificacao, rendaCentavos: -5 } }),
			).toThrow('CONVERSA_CORROMPIDA')
		})
	})
})
