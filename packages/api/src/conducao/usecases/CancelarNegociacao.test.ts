import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaProcesso } from '@financiamento/enums'
import { EstadoDoFollowUp, MotivoDoFollowUp } from '@followup/enums'
import { diaNoNegocio, somarDias } from '@followup/objects'
import { MockFollowUpRepository } from '@followup/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoGerente,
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
	let fs: MockFollowUpRepository

	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		c = await montarCenario()
		fs = new MockFollowUpRepository()
	})

	const cancelar = (
		ctx: ExecutionContext = comoCorretor,
		motivo = MOTIVO,
		desistenciaPelaParcela?: boolean,
	) =>
		new CancelarNegociacao(c.negociacoes, c.unidades, c.processos, fs).execute(
			{ id: c.negociacaoId, motivo, desistenciaPelaParcela },
			ctx,
		)

	it('o corretor cancela em INICIADA: encerra com o motivo e devolve a unidade', async () => {
		const saida = await cancelar()

		expect(saida).toEqual({
			etapa: EtapaNegociacao.CANCELADA,
			processoEncerradoId: null,
			followUpId: null,
			followUpNovo: null,
			proximoContatoEm: null,
		})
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
		expect(processo?.etapa).toBe(EtapaProcesso.CANCELADO)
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

	it('o Gerente cancela em CONTRATO_ASSINADO, e a unidade reservada volta ao estoque', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		const saida = await cancelar(comoGerente)

		expect(saida.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('o Gerente não cancela nas etapas do corretor', async () => {
		expect((await erroDe(cancelar(comoGerente))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')

		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await erroDe(cancelar(comoGerente))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		)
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

	describe('a desistência pela parcela agenda o follow-up mensal (task 71)', () => {
		it('marcada, o cliente entra no follow-up para daqui a 30 dias, sem processo', async () => {
			const saida = await cancelar(comoCorretor, 'a parcela não cabe', true)

			const [f] = fs.todos()
			expect(saida.followUpId).toBe(f?.id.value as string)
			expect(saida.followUpNovo).toBe(true)
			expect(saida.proximoContatoEm).toBe(somarDias(diaNoNegocio(new Date()), 30))
			expect(f?.toProps()).toMatchObject({
				clienteId: CONDUCAO.CLIENTE,
				negociacaoId: c.negociacaoId,
				processoId: null,
				motivo: MotivoDoFollowUp.DESISTENCIA_PELA_PARCELA,
				estado: EstadoDoFollowUp.ATIVO,
				proximoContatoEm: somarDias(diaNoNegocio(new Date()), 30),
			})
			expect((await eventosDe('cancelar_negociacao'))[0]?.dados).toMatchObject({
				followUpId: f?.id.value,
				followUpNovo: true,
			})
		})

		it('sem a marca, nada de follow-up; o evento não fala dele', async () => {
			await cancelar()
			expect(fs.todos()).toHaveLength(0)
			expect((await eventosDe('cancelar_negociacao'))[0]?.dados).not.toHaveProperty('followUpId')
		})

		it('o Gerente também marca, no cancelamento depois do contrato', async () => {
			await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
			await cancelar(comoGerente, 'a parcela subiu', true)
			expect(fs.todos()).toHaveLength(1)
		})

		it('o follow-up vivo do crédito recusado continua, e a saída aponta para ele', async () => {
			const vivo = (await import('@followup/entities')).FollowUp.agendar(
				{
					clienteId: CONDUCAO.CLIENTE,
					negociacaoId: c.negociacaoId,
					processoId: crypto.randomUUID(),
					motivo: MotivoDoFollowUp.CREDITO_RECUSADO,
				},
				// agendado há dez dias: o próximo contato dele não é o de hoje + 30
				new Date(Date.now() - 10 * 86_400_000),
			)
			await fs.salvar(vivo)

			const saida = await cancelar(comoCorretor, 'a parcela não cabe', true)
			expect(saida.followUpId).toBe(vivo.id.value)
			// review da #191: a tela diz a data de verdade, não "em 30 dias"
			expect(saida.followUpNovo).toBe(false)
			expect(saida.proximoContatoEm).toBe(vivo.proximoContatoEm)
			expect(saida.proximoContatoEm).not.toBe(somarDias(diaNoNegocio(new Date()), 30))
			expect(fs.todos()).toHaveLength(1)
		})

		it('o cancelamento recusado não deixa follow-up', async () => {
			await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
			expect((await erroDe(cancelar(comoCorretor, MOTIVO, true))).code).toBe('ETAPA_NAO_ADMITE_CANCELAMENTO')
			expect(fs.todos()).toHaveLength(0)
		})
	})
})
