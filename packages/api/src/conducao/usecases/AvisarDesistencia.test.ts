import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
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
import { AvisarDesistencia } from './AvisarDesistencia'

const MOTIVO = 'cliente perdeu o emprego'

describe('AvisarDesistencia · o aviso ao Gerente depois do contrato', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
	})

	const avisar = (ctx: ExecutionContext = comoCorretor, motivo = MOTIVO) =>
		new AvisarDesistencia(c.negociacoes).execute({ id: c.negociacaoId, motivo }, ctx)

	it('em CONTRATO_ASSINADO grava o aviso com o motivo e não mexe na negociação', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect(await avisar()).toEqual({ negociacaoId: c.negociacaoId })

		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.RESERVADA)
		expect(await c.solicitacoes.findPendenteDaNegociacao(c.negociacaoId)).toBeNull()
		expect((await eventosDe('avisar_desistencia'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { etapa: EtapaNegociacao.CONTRATO_ASSINADO, motivo: MOTIVO },
		})
	})

	it('antes do contrato o corretor cancela, não avisa', async () => {
		expect((await erroDe(avisar())).code).toBe('ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA')

		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await erroDe(avisar())).code).toBe('ETAPA_NAO_ADMITE_AVISO_DE_DESISTENCIA')
		expect(await eventosDe('avisar_desistencia')).toHaveLength(0)
	})

	it('motivo em branco é recusado na entrada', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect(await erroDe(avisar(comoCorretor, ' '))).toBeInstanceOf(ZodError)
	})

	it('fora da carteira é 404; Gerente e correspondente não avisam', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(avisar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(avisar(comoGerente))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(avisar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
	})
})
