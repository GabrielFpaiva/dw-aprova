import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaProcesso } from '@financiamento/enums'
import { EtapaNegociacao } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoDono,
	comoOutroCorretor,
	montarCenario,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { CancelarNegociacao } from './CancelarNegociacao'

const MOTIVO = 'cliente desistiu da compra'
const DIA_MS = 24 * 60 * 60 * 1000

describe('CancelarNegociacao · o cancelamento direto', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		c = await montarCenario()
	})

	const cancelar = (ctx: ExecutionContext = comoCorretor, motivo = MOTIVO) =>
		new CancelarNegociacao(c.negociacoes, c.unidades, c.processos, c.solicitacoes).execute(
			{ id: c.negociacaoId, motivo },
			ctx,
		)

	it('o corretor cancela em INICIADA: encerra com o motivo e devolve a unidade', async () => {
		const saida = await cancelar()

		expect(saida).toEqual({ etapa: EtapaNegociacao.CANCELADA, processoEncerradoId: null })
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(negociacao?.motivoEncerramento).toBe(MOTIVO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	/** Critério da spec `2026-09-23-prazo-de-acesso-editavel-design.md`: o prazo é o salvo na G05. */
	it('grava o fim do acesso do corretor com o prazo salvo na G05', async () => {
		await db.insert(regraOperacional).values({ acessoAposFimDias: 15 })

		await cancelar()

		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		const encerrada = negociacao?.encerradaEm as Date
		expect(negociacao?.acessoCorretorAte?.getTime()).toBe(encerrada.getTime() + 15 * DIA_MS)
	})

	it('em financiamento com processo vivo, encerra o processo como desistência na mesma chamada', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		const processoId = await c.abrirProcesso()

		const saida = await cancelar()

		expect(saida.processoEncerradoId).toBe(processoId)
		const processo = await c.processos.findById(processoId)
		expect(processo?.etapa).toBe(EtapaProcesso.DESISTENCIA)
		expect(processo?.encerradoEm).toBeInstanceOf(Date)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
	})

	it('audita de onde saiu, o motivo e o processo encerrado', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		const processoId = await c.abrirProcesso()

		await cancelar()

		expect((await eventosDe('cancelar_negociacao'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: {
				de: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
				para: EtapaNegociacao.CANCELADA,
				motivo: MOTIVO,
				processoId,
			},
		})
	})

	it('o corretor não cancela depois do contrato assinado', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(cancelar())).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.RESERVADA)
	})

	it('o Dono cancela em CONTRATO_ASSINADO, e a unidade reservada volta ao estoque', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		const saida = await cancelar(comoDono)

		expect(saida.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('o Dono não cancela nas etapas do corretor', async () => {
		expect((await erroDe(cancelar(comoDono))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')

		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await erroDe(cancelar(comoDono))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		)
	})

	it('pedido antigo esperando o admin recusa o cancelamento', async () => {
		await c.pedidoAntigo()

		expect((await erroDe(cancelar())).code).toBe('PEDIDO_ANTIGO_PENDENTE')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.INICIADA)
	})

	it('negociação já cancelada não cancela de novo', async () => {
		await cancelar()

		expect((await erroDe(cancelar())).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('motivo em branco é recusado na entrada', async () => {
		expect(await erroDe(cancelar(comoCorretor, '  '))).toBeInstanceOf(ZodError)
	})

	it('fora da carteira é 404; o correspondente não cancela', async () => {
		expect((await erroDe(cancelar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(cancelar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
	})
})
