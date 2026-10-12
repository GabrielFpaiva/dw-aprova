import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { DrizzleAvisosDeDesistencia } from '@conducao/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoGerente,
	montarCenario,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { ZodError } from 'zod'
import { AvisarDesistencia } from './AvisarDesistencia'
import { ManterVenda } from './ManterVenda'

const COMBINADO = 'renegociamos a entrada; o cliente segue com a compra'

/**
 * Task 35 (decisão do Gerente, 12/10): depois do aviso de desistência, o Gerente pode manter a venda, com o
 * que foi combinado. Fica na trilha, sem estado novo (a decisão 7a segue: o aviso não é solicitação). O
 * aviso está pendente quando é mais novo que o último "manter venda"; um aviso novo volta a valer.
 */
describe('ManterVenda · o Gerente mantém a venda depois do aviso de desistência', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
	})

	const avisar = () =>
		new AvisarDesistencia(c.negociacoes).execute({ id: c.negociacaoId, motivo: 'parcela alta' }, comoCorretor)
	const manter = (ctx: ExecutionContext = comoGerente, motivo = COMBINADO) =>
		new ManterVenda(c.negociacoes, new DrizzleAvisosDeDesistencia()).execute(
			{ id: c.negociacaoId, motivo },
			ctx,
		)

	it('com aviso pendente, grava o "manter venda" com o combinado, e a negociação não muda', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()

		expect(await manter()).toEqual({ negociacaoId: c.negociacaoId })
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await eventosDe('manter_venda'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { etapa: EtapaNegociacao.CONTRATO_ASSINADO, motivo: COMBINADO },
		})
	})

	it('sem aviso, ou com o aviso já mantido, não há o que manter', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await erroDe(manter())).code).toBe('SEM_AVISO_DE_DESISTENCIA')

		await avisar()
		await manter()
		expect((await erroDe(manter())).code).toBe('SEM_AVISO_DE_DESISTENCIA')
		expect(await eventosDe('manter_venda')).toHaveLength(1)
	})

	it('um aviso novo depois do "manter" volta a valer', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()
		await manter()
		await avisar()

		expect(await manter()).toEqual({ negociacaoId: c.negociacaoId })
		expect(await eventosDe('manter_venda')).toHaveLength(2)
	})

	it('fora de CONTRATO_ASSINADO, ETAPA_NAO_ADMITE_MANTER_VENDA', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await erroDe(manter())).code).toBe('ETAPA_NAO_ADMITE_MANTER_VENDA')
	})

	it('o combinado em branco é recusado na entrada', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()
		expect(await erroDe(manter(comoGerente, '  '))).toBeInstanceOf(ZodError)
		expect(await erroDe(manter(comoGerente, 'x'.repeat(501)))).toBeInstanceOf(ZodError)
	})

	it('só o Gerente mantém: corretor e correspondente recebem NAO_AUTORIZADO', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()
		expect((await erroDe(manter(comoCorretor))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(manter(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
	})
})
