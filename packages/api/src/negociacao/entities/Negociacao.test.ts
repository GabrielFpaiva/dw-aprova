import { describe, expect, it } from 'bun:test'
import { PreferenciaAndar } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatch } from '@shared/utils/TryCatch'
import { Negociacao } from './Negociacao'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const OUTRA_UNIDADE = '6b2c4d8e-0f3a-4b79-9c42-1d5e7f8a9b03'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const INTERESSE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const PRAZO = 30
const DIA_MS = 24 * 60 * 60 * 1000

const ASSINADO_EM = new Date('2026-09-22T15:00:00.000Z')
const VGV = '289000.00'

/** A assinatura, com o valor da unidade e o percentual vigente naquele instante. */
const assinar = (negociacao: Negociacao, comissaoPercentual: string | null = '5.00', vgv = VGV) =>
	negociacao.assinarContrato({ vgv, comissaoPercentual, em: ASSINADO_EM })

const nova = (correspondenteId: string | null = CORRESPONDENTE) =>
	Negociacao.criar({
		clienteId: CLIENTE,
		unidadeId: UNIDADE,
		corretorId: CORRETOR,
		interesseId: INTERESSE,
		correspondenteId,
	})

describe('Negociacao', () => {
	it('nasce INICIADA e ativa', () => {
		const negociacao = nova()

		expect(negociacao.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(negociacao.estaAtiva).toBe(true)
		expect(negociacao.encerradaEm).toBeNull()
	})

	/** Sem correspondente disponível a venda não para: ela entra na fila do administrador. */
	it('nasce sem correspondente quando não havia nenhum disponível', () => {
		expect(nova(null).correspondenteId).toBeNull()
	})

	it('avança um passo por vez até a entrega', () => {
		const negociacao = nova()

		negociacao.avancar(PRAZO)
		expect(negociacao.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		assinar(negociacao)
		expect(negociacao.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		negociacao.avancar(PRAZO)
		expect(negociacao.etapa).toBe(EtapaNegociacao.IMOVEL_ENTREGUE)
	})

	it('a entrega encerra a negociação e carimba a data', () => {
		const negociacao = nova()
		negociacao.avancar(PRAZO)
		assinar(negociacao)
		negociacao.avancar(PRAZO)

		expect(negociacao.estaAtiva).toBe(false)
		expect(negociacao.encerradaEm).toBeInstanceOf(Date)
	})

	it('não avança depois de entregue', () => {
		const negociacao = nova()
		negociacao.avancar(PRAZO)
		assinar(negociacao)
		negociacao.avancar(PRAZO)

		const { error } = tryCatch(() => negociacao.avancar(PRAZO))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('cancela de qualquer etapa ativa, com motivo e data', () => {
		const negociacao = nova()
		negociacao.avancar(PRAZO)

		negociacao.cancelar('cliente desistiu da compra', PRAZO)

		expect(negociacao.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(negociacao.motivoEncerramento).toBe('cliente desistiu da compra')
		expect(negociacao.encerradaEm).toBeInstanceOf(Date)
	})

	/** Fila de decisões sem motivo é lista que ninguém explica um mês depois. */
	it('cancelar exige motivo não vazio', () => {
		const { error } = tryCatch(() => nova().cancelar('   ', PRAZO))

		expect((error as BaseError).code).toBe('MOTIVO_OBRIGATORIO')
	})

	it('não cancela o que já acabou', () => {
		const negociacao = nova()
		negociacao.cancelar('desistiu', PRAZO)

		const { error } = tryCatch(() => negociacao.cancelar('de novo', PRAZO))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('troca a unidade enquanto está ativa', () => {
		const negociacao = nova()

		negociacao.trocarUnidade(OUTRA_UNIDADE)

		expect(negociacao.unidadeId?.value).toBe(OUTRA_UNIDADE)
	})

	it('não troca a unidade de negociação encerrada', () => {
		const negociacao = nova()
		negociacao.cancelar('desistiu', PRAZO)

		const { error } = tryCatch(() => negociacao.trocarUnidade(OUTRA_UNIDADE))

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('atribui correspondente a quem estava sem', () => {
		const negociacao = nova(null)

		negociacao.atribuirCorrespondente(CORRESPONDENTE)

		expect(negociacao.correspondenteId?.value).toBe(CORRESPONDENTE)
	})

	it('restore recusa etapa terminal sem data e ativa com data', () => {
		const base = {
			id: '11111111-1111-4111-8111-111111111111',
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			motivoEncerramento: null,
		}

		const semData = tryCatch(() =>
			Negociacao.restore({
				...base,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: null,
				acessoCorretorAte: null,
			}),
		)
		expect((semData.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')

		const comData = tryCatch(() =>
			Negociacao.restore({
				...base,
				etapa: EtapaNegociacao.INICIADA,
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(),
			}),
		)
		expect((comData.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})

	/**
	 * Cancelada sem motivo é o caso que mais dói na tela: o Hub mostra "cancelada" e ninguém
	 * no time consegue dizer por quê.
	 */
	it('restore recusa cancelada sem motivo', () => {
		const { error } = tryCatch(() =>
			Negociacao.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.CANCELADA,
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(),
				motivoEncerramento: null,
			}),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})

	describe('venda: VGV e comissão congelados no contrato (task 70)', () => {
		const emFinanciamento = () => {
			const negociacao = nova()
			negociacao.avancar(PRAZO)
			return negociacao
		}

		it('nasce sem venda', () => {
			expect(nova().venda).toBeNull()
			expect(emFinanciamento().venda).toBeNull()
		})

		it('o contrato não sai do avançar comum: precisa do VGV', () => {
			const negociacao = emFinanciamento()

			const { error } = tryCatch(() => negociacao.avancar(PRAZO))

			expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
			expect(negociacao.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		})

		it('assinar leva ao contrato e grava o VGV, a data e a comissão calculada', () => {
			const negociacao = emFinanciamento()

			assinar(negociacao, '5', '289000')

			expect(negociacao.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
			expect(negociacao.estaAtiva).toBe(true)
			expect(negociacao.venda).toEqual({
				vgv: '289000.00',
				contratoAssinadoEm: ASSINADO_EM,
				comissaoPercentual: '5.00',
				comissao: '14450.00',
				vendedorId: CORRETOR,
			})
		})

		/**
		 * Decisão do Pablo de 30/09 (task 73): a venda é de quem a fez. O vendedor é o corretor da
		 * negociação no instante da assinatura, e fica com a venda mesmo que a carteira mude de mãos.
		 */
		it('a assinatura grava o vendedor: o corretor da negociação naquele instante', () => {
			const negociacao = emFinanciamento()

			assinar(negociacao)

			expect(negociacao.venda?.vendedorId).toBe(CORRETOR)
			expect(negociacao.venda?.vendedorId).toBe(negociacao.corretorId.value)
		})

		it('sem percentual definido na G05, a venda fica sem comissão', () => {
			const negociacao = emFinanciamento()

			assinar(negociacao, null)

			expect(negociacao.venda).toEqual({
				vgv: VGV,
				contratoAssinadoEm: ASSINADO_EM,
				comissaoPercentual: null,
				comissao: null,
				vendedorId: CORRETOR,
			})
		})

		it('só assina a partir do financiamento', () => {
			const iniciada = tryCatch(() => assinar(nova()))
			expect((iniciada.error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')

			const negociacao = emFinanciamento()
			assinar(negociacao)
			const deNovo = tryCatch(() => assinar(negociacao, '9.00'))
			expect((deNovo.error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
			expect(negociacao.venda?.comissaoPercentual).toBe('5.00')
		})

		it('recusa VGV e percentual fora do formato, sem mudar nada', () => {
			for (const [vgv, percentual] of [
				['0', '5.00'],
				['12345678901', '5.00'],
				['289.000,00', '5.00'],
				[VGV, '0'],
				[VGV, '100.01'],
				[VGV, '5,5'],
			] as const) {
				const negociacao = emFinanciamento()
				const { error } = tryCatch(() => assinar(negociacao, percentual, vgv))
				expect((error as BaseError).code).toBe('VENDA_INVALIDA')
				expect(negociacao.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
				expect(negociacao.venda).toBeNull()
			}
		})

		it('a entrega e o cancelamento guardam a venda', () => {
			const entregue = emFinanciamento()
			assinar(entregue)
			entregue.avancar(PRAZO)
			expect(entregue.venda?.vgv).toBe(VGV)

			const cancelada = emFinanciamento()
			assinar(cancelada)
			cancelada.cancelar('cliente desistiu depois do contrato', PRAZO)
			expect(cancelada.venda?.comissao).toBe('14450.00')
		})

		describe('restore', () => {
			const base = {
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.CONTRATO_ASSINADO,
				encerradaEm: null,
				acessoCorretorAte: null,
				motivoEncerramento: null,
			}
			const venda = {
				vgv: VGV,
				contratoAssinadoEm: ASSINADO_EM,
				comissaoPercentual: '5.00',
				comissao: '14450.00',
				vendedorId: CORRETOR,
			}

			it('aceita o contrato de antes da task 70, sem venda, e a venda completa', () => {
				expect(Negociacao.restore(base).venda).toBeNull()
				expect(Negociacao.restore({ ...base, venda: null }).venda).toBeNull()
				expect(Negociacao.restore({ ...base, venda }).venda).toEqual(venda)
				expect(
					Negociacao.restore({ ...base, venda: { ...venda, comissaoPercentual: null, comissao: null } }).venda
						?.comissao,
				).toBeNull()
			})

			/** A carteira mudou de mãos depois do contrato (task 73): o corretor é outro, o vendedor não. */
			it('guarda o vendedor mesmo com a negociação já na carteira de outro corretor', () => {
				const transferida = Negociacao.restore({ ...base, corretorId: CORRESPONDENTE, venda })

				expect(transferida.corretorId.value).toBe(CORRESPONDENTE)
				expect(transferida.venda?.vendedorId).toBe(CORRETOR)
			})

			/**
			 * O contrato que a API de antes assinou entre a 0062 e o deploy só ganha o vendedor quando o
			 * backfill da 0062 roda de novo (docs/migrations-pendentes.md). Até lá a leitura não pode
			 * quebrar: a venda vem sem vendedor.
			 */
			it('aceita a venda sem vendedor, a do contrato que o backfill ainda não alcançou', () => {
				expect(
					Negociacao.restore({ ...base, venda: { ...venda, vendedorId: null } }).venda?.vendedorId,
				).toBeNull()
			})

			it('recusa venda antes do contrato, comissão que não bate e comissão sem percentual', () => {
				for (const props of [
					{ ...base, etapa: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO, venda },
					{ ...base, venda: { ...venda, comissao: '14450.01' } },
					{ ...base, venda: { ...venda, comissaoPercentual: null } },
					{ ...base, venda: { ...venda, vgv: '0.00' } },
				]) {
					const { error } = tryCatch(() => Negociacao.restore(props))
					expect((error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
				}
			})
		})
	})

	describe('acesso do corretor depois do fim', () => {
		it('nasce sem data de acesso: enquanto a negociação vive, o acesso vale', () => {
			expect(nova().acessoCorretorAte).toBeNull()
		})

		it('só avançar de etapa, sem encerrar, não grava data de acesso', () => {
			const negociacao = nova()
			negociacao.avancar(PRAZO)
			expect(negociacao.acessoCorretorAte).toBeNull()
		})

		it('a entrega grava o fim do acesso com o prazo vigente naquele instante', () => {
			const negociacao = nova()
			negociacao.avancar(15)
			assinar(negociacao)
			negociacao.avancar(15)

			const encerrada = negociacao.encerradaEm as Date
			expect(negociacao.acessoCorretorAte?.getTime()).toBe(encerrada.getTime() + 15 * DIA_MS)
		})

		it('o cancelamento grava o fim do acesso com o prazo vigente naquele instante', () => {
			const negociacao = nova()
			negociacao.cancelar('cliente desistiu', 45)

			const encerrada = negociacao.encerradaEm as Date
			expect(negociacao.acessoCorretorAte?.getTime()).toBe(encerrada.getTime() + 45 * DIA_MS)
		})

		it('restore recusa encerrada sem data de acesso e aberta com ela', () => {
			const base = {
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				motivoEncerramento: null,
			}

			const encerradaSemAcesso = tryCatch(() =>
				Negociacao.restore({
					...base,
					etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
					encerradaEm: new Date(),
					acessoCorretorAte: null,
				}),
			)
			expect((encerradaSemAcesso.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')

			const abertaComAcesso = tryCatch(() =>
				Negociacao.restore({
					...base,
					etapa: EtapaNegociacao.INICIADA,
					encerradaEm: null,
					acessoCorretorAte: new Date(),
				}),
			)
			expect((abertaComAcesso.error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
		})
	})
})

/** Task 93 (reunião de 08/10): a negociação nova tem o empreendimento e a preferência, sem unidade. */
describe('Negociacao sem unidade', () => {
	const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'
	const semUnidade = () =>
		Negociacao.criar({
			clienteId: CLIENTE,
			empreendimentoId: EMPREENDIMENTO,
			preferenciaAndar: PreferenciaAndar.ULTIMO,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE,
		})

	it('nasce com o empreendimento e a preferência', () => {
		const negociacao = semUnidade()

		expect(negociacao.unidadeId).toBeNull()
		expect(negociacao.empreendimentoId?.value).toBe(EMPREENDIMENTO)
		expect(negociacao.preferenciaAndar).toBe(PreferenciaAndar.ULTIMO)
	})

	it('não troca de unidade: ela não tem uma', () => {
		const { error } = tryCatch(() => semUnidade().trocarUnidade(OUTRA_UNIDADE))

		expect((error as BaseError).code).toBe('NEGOCIACAO_SEM_UNIDADE')
	})

	it('restore recusa a negociação sem unidade e sem preferência', () => {
		const { error } = tryCatch(() =>
			Negociacao.restore({
				id: '11111111-1111-4111-8111-111111111111',
				clienteId: CLIENTE,
				empreendimentoId: EMPREENDIMENTO,
				preferenciaAndar: null,
				unidadeId: null,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.INICIADA,
				encerradaEm: null,
				acessoCorretorAte: null,
				motivoEncerramento: null,
			}),
		)

		expect((error as BaseError).code).toBe('NEGOCIACAO_CORROMPIDA')
	})
})
