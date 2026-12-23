import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import { MockEmpreendimentoRepository, MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockLeituraDaNegociacaoNoApp, MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { AvancarEtapa, ListarNegociacoes, ObterMinhaNegociacao, ObterNegociacao } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '2e5d9c83-4f6a-4b7c-8d19-3a6b2c4d5e70'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'
const EMPREENDIMENTO = '7c9e2f10-4b6d-4a83-9f21-5e8a3b7c1d20'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}

describe('negociacao · usecases', () => {
	let negociacoes: MockNegociacaoRepository
	let unidades: MockUnidadeRepository
	let negociacaoId: string
	let unidadeId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do `Handler`.
		await truncar(['evento_auditoria', 'regra_operacional'])
		negociacoes = new MockNegociacaoRepository()
		unidades = new MockUnidadeRepository()

		const unidade = Unidade.criar({
			empreendimentoId: EMPREENDIMENTO,
			bloco: 'A',
			numero: '101',
			andar: 1,
			planta: '2Q',
			quartos: 2,
			metragem: 48,
			valor: '180000.00',
		})
		unidade.entrarEmNegociacao()
		await unidades.save(unidade)
		unidadeId = unidade.id.value

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const avancar = (ctx = corretor) =>
		new AvancarEtapa(negociacoes, unidades).execute({ id: negociacaoId }, ctx)

	/**
	 * Fase 1D: o financiamento começa pela sinalização "documentação anexada", que abre o processo e
	 * chama `peloFinanciamento`. Aqui, a entrada interna direto, pelo correspondente da negociação.
	 */
	const levarAoFinanciamento = () =>
		new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			correspondente,
		)

	/** Decisão 14 do plano da 1D: só a sinalização "documentação anexada" leva ao financiamento. */
	it('a rota comercial não leva ao financiamento, e nada muda', async () => {
		const erro = await erroDe(avancar())
		expect(erro.code).toBe('FINANCIAMENTO_SO_PELA_SINALIZACAO')

		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
		expect(await eventosDe('avancar_etapa')).toHaveLength(0)
	})

	/** #343 (gerente opera como corretor): o Gerente passa da checagem de papel e cai na regra seguinte; o correspondente segue de fora da rota comercial. */
	it('o Gerente passa da checagem de papel, e o correspondente é recusado na rota comercial', async () => {
		const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

		const doGerente = await erroDe(avancar(gerente))
		expect(doGerente.code).toBe('FINANCIAMENTO_SO_PELA_SINALIZACAO')

		const doCorrespondente = await erroDe(avancar(correspondente))
		expect(doCorrespondente.code).toBe('NAO_AUTORIZADO')
	})

	it('pelo financiamento, avança para o financiamento sem mexer na unidade', async () => {
		const { etapa } = await levarAoFinanciamento()

		expect(etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)
	})

	it('pelo financiamento, deixa o evento de auditoria com a etapa de onde saiu e para onde foi', async () => {
		await levarAoFinanciamento()

		const [evento] = await eventosDe('avancar_etapa')
		expect(evento).toMatchObject({
			entidadeId: negociacaoId,
			clienteId: CLIENTE,
			dados: { de: EtapaNegociacao.INICIADA, para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO },
		})
	})

	it('o contrato assinado pelo financiamento reserva a unidade, e a entrega vende', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.RESERVADA)

		// A entrega continua sendo o passo comercial.
		await avancar()
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.VENDIDA)
	})

	/** Critério da spec `2026-09-23-prazo-de-acesso-editavel-design.md`: o prazo é o salvo na G05. */
	it('a entrega grava o fim do acesso do corretor com o prazo salvo na G05', async () => {
		await db.insert(regraOperacional).values({ acessoAposFimDias: 15 })
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		await avancar()

		const negociacao = await negociacoes.findById(negociacaoId)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.IMOVEL_ENTREGUE)
		const encerrada = negociacao?.encerradaEm as Date
		expect(negociacao?.acessoCorretorAte?.getTime()).toBe(encerrada.getTime() + 15 * 24 * 60 * 60 * 1000)
	})

	/** Fase 1D: o corretor abre o processo e registra o contrato, então avança pelo financiamento. */
	it('pelo financiamento, o corretor da carteira leva ao contrato e reserva a unidade', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			corretor,
		)

		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await unidades.findById(unidadeId))?.estado).toBe(EstadoUnidade.RESERVADA)
	})

	it('pelo financiamento, o corretor de outra carteira não alcança a negociação', async () => {
		await levarAoFinanciamento()

		const erro = await erroDe(
			new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
				negociacaoId,
				EtapaNegociacao.CONTRATO_ASSINADO,
				outroCorretor,
			),
		)

		expect(erro.code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	/** Decisão 9 do plano da 1D: quem vê tudo não opera o financiamento — hoje, o Gerente. */
	/** A gerente avança no lugar do corretor e do correspondente desde 21/12 (pedido da Jhulyenne); o Financeiro, não. */
	it('pelo financiamento, o Financeiro não avança', async () => {
		await levarAoFinanciamento()
		const gerente = { usuario: { id: OUTRO_CORRETOR, email: 'financeiro@dw.com', papel: Papel.FINANCEIRO } }

		const erro = await erroDe(
			new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
				negociacaoId,
				EtapaNegociacao.CONTRATO_ASSINADO,
				gerente,
			),
		)

		expect(erro.code).toBe('NAO_AUTORIZADO')
		expect((await negociacoes.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})

	it('não avança depois de entregue', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		await avancar()

		const { error } = await tryCatchAsync(() => avancar())

		expect((error as BaseError).code).toBe('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('a rota comercial não assina o contrato nem aceitando um campo de origem', async () => {
		await levarAoFinanciamento()
		expect(
			(
				await erroDe(
					new AvancarEtapa(negociacoes, unidades).execute(
						{ id: negociacaoId, origem: 'financiamento' },
						corretor,
					),
				)
			).message,
		).toContain('TRANSICAO_DE_NEGOCIACAO_INVALIDA')
	})

	it('o corretor de outra carteira não avança etapa alheia', async () => {
		const { error } = await tryCatchAsync(() => avancar(outroCorretor))

		expect((error as BaseError).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
	})

	/** O correspondente enxerga a negociação atribuída a ele, mas não conduz a venda. */
	it('o correspondente lê, e não avança', async () => {
		const { negociacoes: lista } = await new ListarNegociacoes(negociacoes).execute({}, correspondente)
		expect(lista).toHaveLength(1)

		const { error } = await tryCatchAsync(() => avancar(correspondente))
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	it('o Hub lê a negociação pelo id', async () => {
		const vista = await new ObterNegociacao(negociacoes).execute({ id: negociacaoId }, corretor)

		expect(vista.unidadeId).toBe(unidadeId)
		expect(vista.correspondenteId).toBe(CORRESPONDENTE)
	})

	/** Review da #188: depois do contrato, o app mostra o VGV congelado, e não o preço de hoje da unidade. */
	it('o app lê o valor da venda depois do contrato, mesmo com o preço da unidade mudado', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		const u = (await unidades.findById(unidadeId))!
		await unidades.updateMetadata(
			Unidade.restore({
				id: u.id.value,
				empreendimentoId: u.empreendimentoId.value,
				bloco: u.bloco,
				numero: u.numero,
				andar: u.andar,
				planta: u.planta,
				quartos: u.quartos,
				metragem: u.metragem,
				valor: '199000.00',
				estado: u.estado,
				motivoBloqueio: u.motivoBloqueio,
			}),
		)

		const vista = await new ObterMinhaNegociacao(
			negociacoes,
			unidades,
			new MockEmpreendimentoRepository(),
			new MockLeituraDaNegociacaoNoApp(),
		).execute({}, { clienteId: CLIENTE })

		expect(vista).toMatchObject({ etapa: EtapaNegociacao.CONTRATO_ASSINADO, valor: '180000.00' })
	})

	/** Review da #302: a compra entregue segue na Minha compra ("Imóvel entregue"), e não vira a 19 vazia. */
	it('o app lê a negociação com o imóvel entregue', async () => {
		await levarAoFinanciamento()
		await new AvancarEtapa(negociacoes, unidades).peloFinanciamento(
			negociacaoId,
			EtapaNegociacao.CONTRATO_ASSINADO,
			correspondente,
		)
		const n = (await negociacoes.findById(negociacaoId))!
		n.avancar(30)
		await negociacoes.save(n)

		const vista = await new ObterMinhaNegociacao(
			negociacoes,
			unidades,
			new MockEmpreendimentoRepository(),
			new MockLeituraDaNegociacaoNoApp(),
		).execute({}, { clienteId: CLIENTE })

		expect(vista.etapa).toBe(EtapaNegociacao.IMOVEL_ENTREGUE)
	})

	it('o app lê a do próprio cliente, sem o correspondente', async () => {
		const vista = await new ObterMinhaNegociacao(
			negociacoes,
			unidades,
			new MockEmpreendimentoRepository(),
			new MockLeituraDaNegociacaoNoApp(),
		).execute({}, { clienteId: CLIENTE })

		expect(vista.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(vista.valor).toBe('180000.00')
		expect('correspondenteId' in vista).toBe(false)
	})

	it('o app lê o primeiro nome e o WhatsApp do corretor, e quando a negociação mudou (task 31)', async () => {
		const leituras = new MockLeituraDaNegociacaoNoApp()
		leituras.definir(negociacaoId, {
			atualizadaEm: new Date('2026-10-18T12:00:00Z'),
			corretorNome: '  Ana Paula Souza ',
			corretorWhatsapp: '83999124477',
		})
		const vista = await new ObterMinhaNegociacao(
			negociacoes,
			unidades,
			new MockEmpreendimentoRepository(),
			leituras,
		).execute({}, { clienteId: CLIENTE })

		expect(vista.corretor).toEqual({ primeiroNome: 'Ana', whatsapp: '83999124477' })
		expect(vista.atualizadoEm).toEqual(new Date('2026-10-18T12:00:00Z'))
		// nada além do combinado: campo novo na resposta quebra este teste (aceite da 31)
		expect(Object.keys(vista).sort()).toEqual([
			'atualizadoEm',
			'bloco',
			'corretor',
			'empreendimentoId',
			'etapa',
			'id',
			'numero',
			'preferenciaAndar',
			'unidadeId',
			'valor',
		])
	})

	it('o app sem token de cliente não lê nada', async () => {
		const { error } = await tryCatchAsync(() =>
			new ObterMinhaNegociacao(
				negociacoes,
				unidades,
				new MockEmpreendimentoRepository(),
				new MockLeituraDaNegociacaoNoApp(),
			).execute({}, {}),
		)

		expect((error as BaseError).code).toBe('NAO_AUTENTICADO')
	})
})
