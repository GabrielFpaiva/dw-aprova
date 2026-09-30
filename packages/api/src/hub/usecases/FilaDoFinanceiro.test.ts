import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { negociacao } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarFinanceiro,
	criarProcessoCompleto,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { ZodError } from 'zod'
import { FilaDoFinanceiro } from './FilaDoFinanceiro'

const como = (papel: Papel, id: string = randomUUID()) => ({
	usuario: { id, email: 'quem@dwimoveisjp.com.br', papel },
})
const gerente = como(Papel.GERENTE, ADMIN_ID)
const financeiro = como(Papel.FINANCEIRO)

describe('hub · fila do financeiro (task 69)', () => {
	let bed: TestBed
	const ler = (etapa?: string, ctx: ReturnType<typeof como> = gerente) =>
		bed.resolve<FilaDoFinanceiro>(FilaDoFinanceiro).execute(etapa ? { etapa } : {}, ctx)

	/** Uma negociação conforme com o financeiro na etapa pedida. */
	const conforme = async (
		cliente: string,
		etapa?: Parameters<typeof criarFinanceiro>[0]['etapa'],
		atualizadoEm?: Date,
	) => {
		const { n, p, c } = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			cliente,
			empreendimento: 'Reserva do Vale',
			processo: { etapa: 'CONFORME', encerradoEm: new Date() },
		})
		const f = await criarFinanceiro({ negociacaoId: n.id, processoId: p.id, etapa, atualizadoEm })
		return { n, c, f }
	}

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	it('sem etapa, lista os em aberto do que espera há mais tempo para o mais recente, com cliente e unidade', async () => {
		const { n: antiga, c } = await conforme('Ana Paula Santos', 'AGUARDANDO_PREFEITURA', diasAtras(5))
		const { n: nova } = await conforme('Bruno Lima', 'NOTA_EMITIDA', diasAtras(1))
		await conforme('Carla Dias', 'ENCERRADO', diasAtras(3))

		const fila = await ler()

		expect(fila.itens.map(i => i.negociacao.id)).toEqual([antiga.id, nova.id])
		expect(fila.itens[0]).toMatchObject({
			negociacao: {
				id: antiga.id,
				clienteId: c.id,
				cliente: 'Ana Paula Santos',
				corretor: expect.any(String),
			},
			financeiro: { negociacaoId: antiga.id, etapa: 'AGUARDANDO_PREFEITURA', nota: null, pagamento: null },
		})
		expect(fila.itens[0]?.negociacao.unidade).toMatch(/^Reserva do Vale · T2 · \d+$/)
		expect(fila.itens[1]?.financeiro.nota).toEqual({
			numero: 'NFS-e 457',
			emitidaEm: '2026-09-22',
			valor: '4500.00',
		})
	})

	it('cada etapa é uma aba, e a contagem conta o que a lista da aba mostra', async () => {
		await conforme('Ana', 'AGUARDANDO_PREFEITURA')
		await conforme('Bruno', 'AGUARDANDO_PREFEITURA')
		await conforme('Carla', 'PAGAMENTO_EFETUADO')
		await conforme('Davi', 'ENCERRADO')

		const todas = await ler()
		expect(todas.contagem).toEqual({
			EM_ABERTO: 3,
			AGUARDANDO_PREFEITURA: 2,
			PREFEITURA_PAGOU: 0,
			NOTA_EMITIDA: 0,
			PAGAMENTO_EFETUADO: 1,
			ENCERRADO: 1,
		})
		for (const [etapa, quantos] of Object.entries(todas.contagem)) {
			if (etapa === 'EM_ABERTO') continue
			const aba = await ler(etapa)
			expect(aba.itens).toHaveLength(quantos)
			expect(aba.itens.every(i => i.financeiro.etapa === etapa)).toBe(true)
		}
		expect(todas.itens).toHaveLength(todas.contagem.EM_ABERTO)
	})

	it('deixa de fora a negociação cancelada depois da conformidade: o financeiro dela não anda', async () => {
		const { n } = await conforme('Ana', 'AGUARDANDO_PREFEITURA')
		await conforme('Bruno', 'AGUARDANDO_PREFEITURA')
		await db
			.update(negociacao)
			.set({
				etapa: 'CANCELADA',
				encerradaEm: new Date(),
				acessoCorretorAte: new Date(),
				motivoEncerramento: 'Desistiu',
			})
			.where(eq(negociacao.id, n.id))

		const fila = await ler('AGUARDANDO_PREFEITURA')

		expect(fila.itens.map(i => i.negociacao.cliente)).toEqual(['Bruno'])
		expect(fila.contagem.AGUARDANDO_PREFEITURA).toBe(1)
		expect(fila.contagem.EM_ABERTO).toBe(1)
	})

	it('a negociação com o imóvel entregue fica: o pagamento costuma vir depois', async () => {
		const { n } = await conforme('Ana', 'PREFEITURA_PAGOU')
		await db
			.update(negociacao)
			.set({ etapa: 'IMOVEL_ENTREGUE', encerradaEm: new Date(), acessoCorretorAte: new Date() })
			.where(eq(negociacao.id, n.id))

		expect((await ler()).itens.map(i => i.negociacao.id)).toEqual([n.id])
	})

	it('os encerrados vêm do mais recente para o mais antigo', async () => {
		const { n: antigo } = await conforme('Ana', 'ENCERRADO', diasAtras(9))
		const { n: recente } = await conforme('Bruno', 'ENCERRADO', diasAtras(1))

		expect((await ler('ENCERRADO')).itens.map(i => i.negociacao.id)).toEqual([recente.id, antigo.id])
	})

	it('o financeiro lê como o Gerente; corretor, correspondente e cliente não', async () => {
		await conforme('Ana')
		expect((await ler(undefined, financeiro)).itens).toHaveLength(1)
		for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.CLIENTE]) {
			expect((await erroDe(ler(undefined, como(papel)))).code).toBe('NAO_AUTORIZADO')
		}
	})

	it('etapa que não existe é recusada pelo schema (400 ENTRADA_INVALIDA na rota)', async () => {
		expect(await erroDe(ler('PAGO'))).toBeInstanceOf(ZodError)
	})
})
