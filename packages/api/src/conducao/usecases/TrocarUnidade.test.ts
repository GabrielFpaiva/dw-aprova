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
import { TrocarUnidade } from './TrocarUnidade'

const MOTIVO = 'cliente preferiu o andar mais alto'

describe('TrocarUnidade · a troca direta do corretor', () => {
	let c: Awaited<ReturnType<typeof montarCenario>>

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		c = await montarCenario()
	})

	const trocar = (ctx: ExecutionContext = comoCorretor, unidadeNovaId = c.unidadeNova, motivo = MOTIVO) =>
		new TrocarUnidade(c.negociacoes, c.unidades, c.processos).execute(
			{ id: c.negociacaoId, unidadeNovaId, motivo },
			ctx,
		)

	it('reaponta a negociação, prende a nova e devolve a antiga, sem abrir solicitação', async () => {
		const { unidadeId } = await trocar()

		expect(unidadeId).toBe(c.unidadeNova)
		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId?.value).toBe(c.unidadeNova)
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.DISPONIVEL)
		expect(await c.solicitacoes.findPendenteDaNegociacao(c.negociacaoId)).toBeNull()
	})

	it('troca também em financiamento, quando não há processo vivo', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		await trocar()

		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId?.value).toBe(c.unidadeNova)
	})

	it('audita a unidade de onde saiu, para onde foi e o motivo', async () => {
		await trocar()

		expect((await eventosDe('trocar_unidade'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { unidadeDe: c.unidadeAtual, unidadePara: c.unidadeNova, motivo: MOTIVO },
		})
	})

	it('motivo em branco ou acima de 500 caracteres é recusado na entrada', async () => {
		expect(await erroDe(trocar(comoCorretor, c.unidadeNova, '   '))).toBeInstanceOf(ZodError)
		expect(await erroDe(trocar(comoCorretor, c.unidadeNova, 'x'.repeat(501)))).toBeInstanceOf(ZodError)
	})

	it('unidade que não está livre é recusada, e nada se move', async () => {
		const ocupada = await c.unidades.findById(c.unidadeNova)
		if (!ocupada) throw new Error('unidade nova não encontrada no teste')
		ocupada.entrarEmNegociacao()
		await c.unidades.save(ocupada)

		expect((await erroDe(trocar())).code).toBe('UNIDADE_INDISPONIVEL')
		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId?.value).toBe(c.unidadeAtual)
		expect((await c.unidades.findById(c.unidadeAtual))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	/** A B08 já só oferecia empreendimento publicado; pela URL passava (decisões da supertask de 29/09, item 3). */
	it('unidade de empreendimento fora de venda é recusada, e nada se move', async () => {
		c.unidades.ocultarEmpreendimento(CONDUCAO.EMPREENDIMENTO)

		expect((await erroDe(trocar())).code).toBe('UNIDADE_INDISPONIVEL')
		expect((await c.negociacoes.findById(c.negociacaoId))?.unidadeId?.value).toBe(c.unidadeAtual)
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('não troca pela unidade que já é da negociação', async () => {
		expect((await erroDe(trocar(comoCorretor, c.unidadeAtual))).code).toBe('TROCA_PELA_MESMA_UNIDADE')
	})

	it('depois do contrato assinado não troca', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(trocar())).code).toBe('ETAPA_NAO_ADMITE_TROCA')
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('com processo vivo na Caixa não troca', async () => {
		await c.avancarAte(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		await c.abrirProcesso()

		expect((await erroDe(trocar())).code).toBe('TROCA_COM_FINANCIAMENTO_VIVO')
		expect((await c.unidades.findById(c.unidadeNova))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('negociação encerrada não troca', async () => {
		await c.avancarAte(EtapaNegociacao.IMOVEL_ENTREGUE)

		expect((await erroDe(trocar())).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('fora da carteira responde como se a negociação não existisse', async () => {
		expect((await erroDe(trocar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	it('correspondente e Gerente não trocam unidade', async () => {
		expect((await erroDe(trocar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(trocar(comoGerente))).code).toBe('NAO_AUTORIZADO')
	})
})
