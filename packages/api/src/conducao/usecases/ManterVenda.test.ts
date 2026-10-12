import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { DrizzleAvisosDeDesistencia } from '@conducao/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { criarEvento, eventosDe, truncar } from '@test/support'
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
	/** O aviso que a A06 mostra agora: o que o Gerente leu ao abrir o diálogo. */
	const avisoNaTela = async () => (await new DrizzleAvisosDeDesistencia().pendente(c.negociacaoId))?.id
	/** Sem `avisoId`, manda o aviso pendente agora, como a A06 recém-aberta. */
	const manter = async (ctx: ExecutionContext = comoGerente, motivo = COMBINADO, avisoId?: string) =>
		new ManterVenda(c.negociacoes, new DrizzleAvisosDeDesistencia()).execute(
			{ id: c.negociacaoId, motivo, avisoId: avisoId ?? (await avisoNaTela()) ?? crypto.randomUUID() },
			ctx,
		)

	it('com aviso pendente, grava o "manter venda" com o combinado, e a negociação não muda', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()
		const avisoId = await avisoNaTela()

		expect(await manter()).toEqual({ negociacaoId: c.negociacaoId })
		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		// o "manter" diz qual aviso tratou (review da #250): é por ele, e não pelo relógio, que o aviso sai
		expect((await eventosDe('manter_venda'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { etapa: EtapaNegociacao.CONTRATO_ASSINADO, motivo: COMBINADO, avisoId },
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

	/**
	 * Review da #250 (seção 3 da `revisar-pr`, #192): o Gerente abre o diálogo sobre o aviso A, e o corretor
	 * manda o B, com outro motivo. Manter "o aviso pendente" apagava o B, que o Gerente nunca leu. A ação leva
	 * o aviso da tela; outro pendente é recusa, e o B continua na A01.
	 */
	it('um aviso novo entre abrir o diálogo e confirmar: recusa, e o aviso novo segue pendente', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()
		const lidoNaTela = (await avisoNaTela()) as string
		await new AvisarDesistencia(c.negociacoes).execute(
			{ id: c.negociacaoId, motivo: 'perdeu o emprego' },
			comoCorretor,
		)

		expect((await erroDe(manter(comoGerente, COMBINADO, lidoNaTela))).code).toBe('AVISO_DE_DESISTENCIA_MUDOU')
		expect(await eventosDe('manter_venda')).toHaveLength(0)
		expect((await new DrizzleAvisosDeDesistencia().pendente(c.negociacaoId))?.motivo).toBe('perdeu o emprego')
	})

	/**
	 * Review da #250 (Codex): o `em` é o `now()` do começo da transação. Um aviso que começou antes e
	 * confirmou depois de um "manter" sai com hora anterior a ele, e a regra pelo relógio o dava por
	 * tratado. Com o "manter" citando o aviso, o novo segue pendente, qualquer que seja a hora.
	 */
	it('um aviso com hora anterior ao "manter", mas que ele não tratou, segue pendente', async () => {
		await c.avancarAte(EtapaNegociacao.CONTRATO_ASSINADO)
		await avisar()
		// o aviso e o "manter" em milissegundos distintos: o meio entre eles não empata com nenhum
		await Bun.sleep(20)
		await manter()
		await Bun.sleep(20)
		const [avisado] = await eventosDe('avisar_desistencia')
		const [mantido] = await eventosDe('manter_venda')
		// entre o aviso tratado e o "manter": a hora do começo de uma transação que confirmou depois dele
		if (!avisado || !mantido) throw new Error('o aviso e o "manter" deviam estar na trilha')
		const meio = (avisado.em.getTime() + mantido.em.getTime()) / 2
		await criarEvento({
			acao: 'avisar_desistencia',
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			autorTipo: 'USUARIO',
			autorId: CONDUCAO.CORRETOR,
			dados: { etapa: EtapaNegociacao.CONTRATO_ASSINADO, motivo: 'a parcela subiu' },
			em: new Date(meio),
		})
		expect((await new DrizzleAvisosDeDesistencia().pendente(c.negociacaoId))?.motivo).toBe('a parcela subiu')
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
