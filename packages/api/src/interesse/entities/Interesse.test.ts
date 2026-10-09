import { describe, expect, it } from 'bun:test'
import { PreferenciaAndar } from '@estoque/enums'
import { EstadoInteresse } from '@interesse/enums'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Interesse } from './Interesse'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'

const novo = () => Interesse.criar({ clienteId: CLIENTE, unidadeId: UNIDADE, corretorId: CORRETOR })

describe('Interesse', () => {
	it('nasce RECEBIDO e vivo', () => {
		const interesse = novo()

		expect(interesse.estado).toBe(EstadoInteresse.RECEBIDO)
		expect(interesse.estaVivo).toBe(true)
		expect(interesse.encerradoEm).toBeNull()
	})

	it('nasce sem corretor quando o cliente ainda não tem dono de carteira', () => {
		const interesse = Interesse.criar({ clienteId: CLIENTE, unidadeId: UNIDADE, corretorId: null })

		expect(interesse.corretorId).toBeNull()
	})

	it('avança um passo por vez até UNIDADE_ESCOLHIDA', () => {
		const interesse = novo()

		interesse.avancar()
		expect(interesse.estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
		interesse.avancar()
		expect(interesse.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
		interesse.avancar()
		expect(interesse.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
	})

	it('não avança além de UNIDADE_ESCOLHIDA', () => {
		const interesse = novo()
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()

		const { error } = tryCatch(() => interesse.avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')
	})

	/**
	 * O corretor abre a negociação direto do cliente (28/09): a unidade escolhida vem sem o
	 * contato e a visita, que são opcionais e não se registram se não aconteceram.
	 */
	it('escolhe a unidade de qualquer etapa anterior, sem passar pelas do meio', () => {
		for (const passos of [0, 1, 2]) {
			const interesse = novo()
			for (let i = 0; i < passos; i++) interesse.avancar()
			interesse.escolherUnidade()
			expect(interesse.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
		}
	})

	/**
	 * Anexo B, item 21: o "Atender" da B05 chamava `avancar()`, e o segundo clique marcava "visita
	 * agendada" sem visita nenhuma. Quem leva a VISITA_AGENDADA é o agendamento da visita.
	 */
	it('atender: do contato recebido registra o contato; depois dele, a unidade escolhida', () => {
		const interesse = novo()

		interesse.atender()
		expect(interesse.estado).toBe(EstadoInteresse.CONTATO_REALIZADO)
		interesse.atender()
		expect(interesse.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
	})

	it('atender depois da visita leva à unidade escolhida', () => {
		const interesse = novo()
		interesse.avancar()
		interesse.avancar()

		interesse.atender()

		expect(interesse.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
	})

	it('atender com a unidade já escolhida, ou encerrado, é transição inválida', () => {
		const escolhido = novo()
		escolhido.escolherUnidade()
		expect((tryCatch(() => escolhido.atender()).error as BaseError).code).toBe(
			'TRANSICAO_DE_INTERESSE_INVALIDA',
		)

		const encerrado = novo()
		encerrado.encerrar()
		expect((tryCatch(() => encerrado.atender()).error as BaseError).code).toBe(
			'TRANSICAO_DE_INTERESSE_INVALIDA',
		)
	})

	it('escolher de novo a unidade já escolhida não muda nada', () => {
		const interesse = novo()
		interesse.escolherUnidade()
		interesse.escolherUnidade()
		expect(interesse.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
	})

	it('não escolhe unidade de interesse encerrado', () => {
		const interesse = novo()
		interesse.encerrar()
		const { error } = tryCatch(() => interesse.escolherUnidade())
		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')
	})

	it('encerra de qualquer etapa viva, e guarda a data', () => {
		const interesse = novo()
		interesse.avancar()

		interesse.encerrar()

		expect(interesse.estado).toBe(EstadoInteresse.NAO_SELECIONADO)
		expect(interesse.estaVivo).toBe(false)
		expect(interesse.encerradoEm).toBeInstanceOf(Date)
	})

	it('não encerra o que já está encerrado', () => {
		const interesse = novo()
		interesse.encerrar()

		const { error } = tryCatch(() => interesse.encerrar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')
	})

	it('só converte a partir de UNIDADE_ESCOLHIDA', () => {
		const cedo = novo()

		const { error } = tryCatch(() => cedo.converter())
		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')

		const pronto = novo()
		pronto.avancar()
		pronto.avancar()
		pronto.avancar()
		pronto.converter()

		expect(pronto.estado).toBe(EstadoInteresse.CONVERTIDO)
		expect(pronto.encerradoEm).toBeInstanceOf(Date)
	})

	it('restore recusa estado desconhecido', () => {
		const { error } = tryCatch(() =>
			Interesse.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				estado: 'ESQUECIDO' as EstadoInteresse,
				observacao: null,
				encerradoEm: null,
			}),
		)

		expect((error as BaseError).code).toBe('INTERESSE_CORROMPIDO')
	})

	/**
	 * Os dois lados: terminal sem data não sabe dizer quando o atendimento acabou, e vivo
	 * com data faz a fila do corretor mostrar como aberto o que já foi fechado.
	 */
	it('restore recusa terminal sem data e vivo com data', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			observacao: null,
		}

		const semData = tryCatch(() =>
			Interesse.restore({ ...base, estado: EstadoInteresse.NAO_SELECIONADO, encerradoEm: null }),
		)
		expect((semData.error as BaseError).code).toBe('INTERESSE_CORROMPIDO')

		const comData = tryCatch(() =>
			Interesse.restore({ ...base, estado: EstadoInteresse.RECEBIDO, encerradoEm: new Date() }),
		)
		expect((comData.error as BaseError).code).toBe('INTERESSE_CORROMPIDO')
	})
})

/** Task 93 (reunião de 08/10): o cliente escolhe o empreendimento e a preferência de andar, sem unidade. */
describe('Interesse sem unidade', () => {
	const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

	it('nasce com o empreendimento e a preferência de andar, sem unidade', () => {
		const interesse = Interesse.criar({
			clienteId: CLIENTE,
			empreendimentoId: EMPREENDIMENTO,
			preferenciaAndar: PreferenciaAndar.TERREO,
			corretorId: CORRETOR,
		})

		expect(interesse.unidadeId).toBeNull()
		expect(interesse.empreendimentoId?.value).toBe(EMPREENDIMENTO)
		expect(interesse.preferenciaAndar).toBe(PreferenciaAndar.TERREO)
	})

	it('sem unidade, não nasce sem a preferência de andar', () => {
		const { error } = tryCatch(() =>
			Interesse.criar({
				clienteId: CLIENTE,
				empreendimentoId: EMPREENDIMENTO,
				preferenciaAndar: undefined as unknown as PreferenciaAndar,
				corretorId: CORRETOR,
			}),
		)

		expect((error as BaseError).code).toBe('PREFERENCIA_DE_ANDAR_OBRIGATORIA')
	})

	it('restore recusa o interesse sem unidade e sem preferência', () => {
		const { error } = tryCatch(() =>
			Interesse.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				empreendimentoId: EMPREENDIMENTO,
				preferenciaAndar: null,
				unidadeId: null,
				corretorId: CORRETOR,
				estado: EstadoInteresse.RECEBIDO,
				observacao: null,
				encerradoEm: null,
			}),
		)

		expect((error as BaseError).code).toBe('INTERESSE_CORROMPIDO')
	})

	it('o de antes, com unidade, continua sem preferência', () => {
		const interesse = Interesse.restore({
			id: '11111111-1111-4111-8111-111111111111',
			clienteId: CLIENTE,
			empreendimentoId: EMPREENDIMENTO,
			preferenciaAndar: null,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			estado: EstadoInteresse.RECEBIDO,
			observacao: null,
			encerradoEm: null,
		})

		expect(interesse.unidadeId?.value).toBe(UNIDADE)
		expect(interesse.preferenciaAndar).toBeNull()
	})

	/** Review da #223: o pedido novo no mesmo prédio leva a preferência dele, no interesse vivo sem unidade. */
	it('troca a preferência de andar só no vivo sem unidade', () => {
		const interesse = Interesse.criar({
			clienteId: CLIENTE,
			empreendimentoId: EMPREENDIMENTO,
			preferenciaAndar: PreferenciaAndar.TERREO,
			corretorId: CORRETOR,
		})
		interesse.preferir(PreferenciaAndar.ULTIMO)
		expect(interesse.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)

		const { error } = tryCatch(() => novo().preferir(PreferenciaAndar.ULTIMO))
		expect((error as BaseError).code).toBe('TRANSICAO_DE_INTERESSE_INVALIDA')
	})
})
