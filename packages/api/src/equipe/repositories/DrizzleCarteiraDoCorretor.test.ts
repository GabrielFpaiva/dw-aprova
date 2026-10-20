import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@equipe/registry'
import { CarteiraDoCorretor } from '@equipe/repositories'
import { db } from '@shared/db/drizzle'
import { cliente, interesse, jornada, lead, negociacao, visita } from '@shared/db/drizzle/schema'
import {
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarInteresse,
	criarLead,
	criarLeadDaCaptura,
	criarNegociacao,
	criarUnidade,
	criarVisita,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'

const corretorDe = async (
	tabela: typeof cliente | typeof negociacao | typeof interesse | typeof visita,
	id: string,
) => (await db.select({ corretorId: tabela.corretorId }).from(tabela).where(eq(tabela.id, id)))[0]?.corretorId

describe('DrizzleCarteiraDoCorretor', () => {
	let bed: TestBed
	let carteira: CarteiraDoCorretor

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		carteira = bed.resolve(CarteiraDoCorretor)
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	/** A carteira de um corretor: um cliente com o que está vivo e o que já é histórico. */
	async function semearCarteira(corretorId: string) {
		const empreendimentoId = (await criarEmpreendimento()).id
		const unidade = async () => (await criarUnidade(empreendimentoId)).id
		const doCliente = await criarCliente({ corretorId })

		const vivo = await criarInteresse({ clienteId: doCliente.id, unidadeId: await unidade(), corretorId })
		const encerrado = await criarInteresse({
			clienteId: doCliente.id,
			unidadeId: await unidade(),
			corretorId,
			estado: 'NAO_SELECIONADO',
		})
		const ativa = await criarNegociacao({
			clienteId: doCliente.id,
			unidadeId: await unidade(),
			corretorId,
			correspondenteId: CORRESPONDENTE_ID,
		})
		const entregue = await criarNegociacao({
			clienteId: doCliente.id,
			unidadeId: await unidade(),
			corretorId,
			etapa: 'IMOVEL_ENTREGUE',
			encerradaEm: new Date(),
		})
		const agendada = await criarVisita({
			interesseId: vivo.id,
			clienteId: doCliente.id,
			unidadeId: vivo.unidadeId,
			corretorId,
			inicioEm: new Date(Date.now() - 60 * 60 * 1000),
		})
		const realizada = await criarVisita({
			interesseId: encerrado.id,
			clienteId: doCliente.id,
			unidadeId: encerrado.unidadeId,
			corretorId,
			estado: 'REALIZADA',
			inicioEm: new Date(Date.now() - 48 * 60 * 60 * 1000),
		})
		return { doCliente, vivo, encerrado, ativa, entregue, agendada, realizada }
	}

	it('o tamanho conta o que está vivo: cliente, negociação ativa, interesse vivo e visita agendada', async () => {
		await semearCarteira(CORRETOR_ID)

		expect(await carteira.tamanho(CORRETOR_ID)).toBe(4)
		expect(await carteira.tamanho(OUTRO_CORRETOR)).toBe(0)
	})

	it('transfere o vivo e deixa o histórico com quem atendeu', async () => {
		const c = await semearCarteira(CORRETOR_ID)

		const movidos = await db.transaction(tx => carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx))

		expect(movidos).toEqual({ clientes: 1, negociacoes: 1, interesses: 1, visitas: 1, leads: 0 })
		expect(await corretorDe(cliente, c.doCliente.id)).toBe(OUTRO_CORRETOR)
		expect(await corretorDe(negociacao, c.ativa.id)).toBe(OUTRO_CORRETOR)
		expect(await corretorDe(interesse, c.vivo.id)).toBe(OUTRO_CORRETOR)
		expect(await corretorDe(visita, c.agendada.id)).toBe(OUTRO_CORRETOR)

		expect(await corretorDe(negociacao, c.entregue.id)).toBe(CORRETOR_ID)
		expect(await corretorDe(interesse, c.encerrado.id)).toBe(CORRETOR_ID)
		expect(await corretorDe(visita, c.realizada.id)).toBe(CORRETOR_ID)
		expect(await carteira.tamanho(CORRETOR_ID)).toBe(0)
	})

	it('a negociação transferida mantém o correspondente', async () => {
		const c = await semearCarteira(CORRETOR_ID)

		await db.transaction(tx => carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx))

		const [linha] = await db
			.select({ correspondenteId: negociacao.correspondenteId })
			.from(negociacao)
			.where(eq(negociacao.id, c.ativa.id))
		expect(linha?.correspondenteId).toBe(CORRESPONDENTE_ID)
	})

	/**
	 * Review da #289 (task 31): a Minha compra mostra o corretor da negociação com o `updated_at` dela como "Atualizado
	 * em". A transferência que troca o corretor muda a negociação, então o `updated_at` anda junto, pelos dois caminhos.
	 */
	it('a negociação transferida tem o updated_at da transferência, pela carteira e pelo cliente', async () => {
		const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000)
		const atualizadaEm = async (id: string) =>
			(await db.select({ em: negociacao.updatedAt }).from(negociacao).where(eq(negociacao.id, id)))[0]?.em
		const pelaCarteira = await semearCarteira(CORRETOR_ID)
		const peloCliente = await semearCarteira(OUTRO_CORRETOR)
		await db.update(negociacao).set({ updatedAt: ontem })

		const antes = Date.now()
		await db.transaction(tx => carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx))
		await db.transaction(tx => carteira.transferirCliente(peloCliente.doCliente.id, CORRETOR_ID, tx))

		expect((await atualizadaEm(pelaCarteira.ativa.id))?.getTime()).toBeGreaterThanOrEqual(antes - 1000)
		expect((await atualizadaEm(peloCliente.ativa.id))?.getTime()).toBeGreaterThanOrEqual(antes - 1000)
		// a encerrada não muda de mãos, e o updated_at dela fica
		expect(await atualizadaEm(pelaCarteira.entregue.id)).toEqual(ontem)
	})

	/**
	 * Task 73, decisão do Pablo de 30/09: a venda de quem sai fica com ele. O contrato assinado ainda
	 * não encerrou e vai com a carteira (o novo corretor acompanha a entrega), mas o vendedor gravado
	 * na assinatura não muda — nem pela carteira inteira, nem pelo cliente só.
	 */
	it('o contrato assinado muda de corretor com a carteira, e o vendedor fica', async () => {
		const empreendimentoId = (await criarEmpreendimento()).id
		const contrato = async () => {
			const c = await criarCliente({ corretorId: CORRETOR_ID })
			return criarNegociacao({
				clienteId: c.id,
				unidadeId: (await criarUnidade(empreendimentoId)).id,
				corretorId: CORRETOR_ID,
				etapa: 'CONTRATO_ASSINADO',
				contratoAssinadoEm: new Date('2026-09-10T12:00:00.000Z'),
				vgv: '180000.00',
			})
		}
		const pelaCarteira = await contrato()
		const peloCliente = await contrato()
		const vendedorDe = async (id: string) =>
			(await db.select({ v: negociacao.vendedorId }).from(negociacao).where(eq(negociacao.id, id)))[0]?.v

		await db.transaction(tx => carteira.transferirCliente(peloCliente.clienteId, OUTRO_CORRETOR, tx))
		await db.transaction(tx => carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx))

		for (const n of [pelaCarteira, peloCliente]) {
			expect(await corretorDe(negociacao, n.id)).toBe(OUTRO_CORRETOR)
			expect(await vendedorDe(n.id)).toBe(CORRETOR_ID)
		}
	})

	it('a carteira de outro corretor não se mexe', async () => {
		const doOutro = await semearCarteira(OUTRO_CORRETOR)
		await semearCarteira(CORRETOR_ID)

		await db.transaction(tx => carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx))

		expect(await corretorDe(negociacao, doOutro.entregue.id)).toBe(OUTRO_CORRETOR)
		expect(await carteira.tamanho(OUTRO_CORRETOR)).toBe(8)
	})

	describe('o lead da captura com responsável (task 63)', () => {
		const responsavelDe = async (id: string) =>
			(await db.select({ responsavelId: lead.responsavelId }).from(lead).where(eq(lead.id, id)))[0]
				?.responsavelId

		it('conta na carteira e muda de mãos com ela', async () => {
			const capturado = await criarLeadDaCaptura({ responsavelId: CORRETOR_ID })
			await criarLeadDaCaptura({ responsavelId: OUTRO_CORRETOR })
			await criarLeadDaCaptura()

			expect(await carteira.tamanho(CORRETOR_ID)).toBe(1)
			const movidos = await db.transaction(tx => carteira.transferir(CORRETOR_ID, OUTRO_CORRETOR, tx))

			expect(movidos.leads).toBe(1)
			expect(await responsavelDe(capturado.id)).toBe(OUTRO_CORRETOR)
			expect(await carteira.tamanho(CORRETOR_ID)).toBe(0)
		})
	})

	describe('transferirCliente (task 63): o vivo de um cliente só', () => {
		it('move o cliente, a negociação ativa, o interesse vivo e a visita agendada dele, e o histórico fica', async () => {
			const c = await semearCarteira(CORRETOR_ID)
			const outroCliente = await semearCarteira(CORRETOR_ID)

			const movidos = await db.transaction(tx =>
				carteira.transferirCliente(c.doCliente.id, OUTRO_CORRETOR, tx),
			)

			expect(movidos).toEqual({ deId: CORRETOR_ID, negociacoes: 1, interesses: 1, visitas: 1 })
			expect(await corretorDe(cliente, c.doCliente.id)).toBe(OUTRO_CORRETOR)
			expect(await corretorDe(negociacao, c.ativa.id)).toBe(OUTRO_CORRETOR)
			expect(await corretorDe(interesse, c.vivo.id)).toBe(OUTRO_CORRETOR)
			expect(await corretorDe(visita, c.agendada.id)).toBe(OUTRO_CORRETOR)
			expect(await corretorDe(negociacao, c.entregue.id)).toBe(CORRETOR_ID)
			expect(await corretorDe(interesse, c.encerrado.id)).toBe(CORRETOR_ID)
			expect(await corretorDe(visita, c.realizada.id)).toBe(CORRETOR_ID)

			expect(await corretorDe(cliente, outroCliente.doCliente.id)).toBe(CORRETOR_ID)
			expect(await corretorDe(interesse, outroCliente.vivo.id)).toBe(CORRETOR_ID)
		})

		it('dá corretor ao cliente que não tinha', async () => {
			const semCorretor = await criarCliente({})

			const movidos = await db.transaction(tx => carteira.transferirCliente(semCorretor.id, CORRETOR_ID, tx))

			expect(movidos).toEqual({ deId: null, negociacoes: 0, interesses: 0, visitas: 0 })
			expect(await corretorDe(cliente, semCorretor.id)).toBe(CORRETOR_ID)
		})
	})

	/**
	 * A carga da distribuição (fase 2C, decisão 1): clientes em atendimento, contados uma vez cada —
	 * negociação ativa, interesse vivo, lead aberto ou jornada não concluída.
	 */
	describe('emAtendimento', () => {
		const comJornada = async (corretorId: string, estado: string) => {
			const c = await criarCliente({ corretorId })
			await db.insert(jornada).values({ id: randomUUID(), clienteId: c.id, estado })
			return c
		}

		it('conta cada cliente em atendimento uma vez, e não conta o encerrado', async () => {
			await semearCarteira(CORRETOR_ID)
			await comJornada(CORRETOR_ID, 'CPF_INFORMADO')
			await criarLead({
				clienteId: (await criarCliente({ corretorId: CORRETOR_ID })).id,
				estado: 'CONTATO_PENDENTE',
			})
			await comJornada(CORRETOR_ID, 'CONTA_CRIADA')
			await criarLead({
				clienteId: (await criarCliente({ corretorId: CORRETOR_ID })).id,
				estado: 'SEM_POSSIBILIDADE',
			})

			const carga = await carteira.emAtendimento([CORRETOR_ID, OUTRO_CORRETOR])

			expect(carga.get(CORRETOR_ID)).toBe(3)
			expect(carga.get(OUTRO_CORRETOR)).toBe(0)
		})
	})
})
