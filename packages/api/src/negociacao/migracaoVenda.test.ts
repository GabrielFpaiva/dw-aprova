import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, negociacao, unidade } from '@shared/db/drizzle/schema'
import {
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'

/**
 * O `UPDATE` do fim da 0057 (a venda dos contratos de antes dela), rodado de novo por cima do banco de
 * teste, que já tem as colunas.
 */
const MIGRATION = readFileSync(
	join(import.meta.dir, '../shared/db/drizzle/migrations/0057_vgv_e_comissao.sql'),
	'utf8',
)
const BACKFILL = MIGRATION.slice(MIGRATION.indexOf('UPDATE "negociacao"'))
const migrar = () => db.execute(sql.raw(BACKFILL))

const ASSINADO_EM = new Date('2026-09-10T12:00:00.000Z')
const ENCERRADA_EM = new Date('2026-09-20T12:00:00.000Z')

describe('migration 0057 · a venda dos contratos de antes', () => {
	let bed: TestBed
	let empreendimentoId: string
	let proximo = 0

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento({ nome: 'Reserva do Vale' })).id
	})
	afterAll(() => bed.destroy())

	const negociacaoEm = async (dados: Partial<typeof negociacao.$inferInsert> = {}) => {
		const cliente = await criarCliente({ corretorId: CORRETOR_ID })
		const u = await criarUnidade(empreendimentoId, { bloco: 'T1', numero: String(100 + proximo++) })
		return criarNegociacao({ clienteId: cliente.id, unidadeId: u.id, corretorId: CORRETOR_ID, ...dados })
	}

	/** O evento que o `AvancarEtapa` grava quando o contrato é registrado. */
	const contratoRegistrado = (n: typeof negociacao.$inferSelect, em = ASSINADO_EM) =>
		db.insert(eventoAuditoria).values({
			id: randomUUID(),
			acao: 'avancar_etapa',
			autorTipo: 'USUARIO',
			autorId: CORRETOR_ID,
			autorNome: 'Corretor',
			autorPapel: 'CORRETOR',
			entidade: 'negociacao',
			entidadeId: n.id,
			clienteId: n.clienteId,
			dados: { de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO' },
			em,
		})

	const lida = async (id: string) =>
		(await db.select().from(negociacao).where(eq(negociacao.id, id)))[0] as typeof negociacao.$inferSelect

	it('o contrato com evento ganha a venda: a data do evento e o valor da unidade, sem comissão', async () => {
		const n = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		await contratoRegistrado(n)
		await contratoRegistrado(n, new Date('2026-09-11T12:00:00.000Z'))

		await migrar()

		expect(await lida(n.id)).toMatchObject({
			contratoAssinadoEm: ASSINADO_EM,
			vgv: '180000.00',
			comissaoPercentual: null,
			comissao: null,
		})
	})

	it('a entregue e a cancelada depois do contrato ganham; a cancelada antes e a sem evento, não', async () => {
		const encerrada = { encerradaEm: ENCERRADA_EM }
		const entregue = await negociacaoEm({ etapa: 'IMOVEL_ENTREGUE', ...encerrada })
		await contratoRegistrado(entregue)
		const canceladaDepois = await negociacaoEm({
			etapa: 'CANCELADA',
			motivoEncerramento: 'Desistiu',
			...encerrada,
		})
		await contratoRegistrado(canceladaDepois)
		const canceladaAntes = await negociacaoEm({
			etapa: 'CANCELADA',
			motivoEncerramento: 'Desistiu',
			...encerrada,
		})
		const semEvento = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		const emFinanciamento = await negociacaoEm({ etapa: 'FINANCIAMENTO_EM_ANDAMENTO' })

		await migrar()

		expect((await lida(entregue.id)).vgv).toBe('180000.00')
		expect((await lida(canceladaDepois.id)).vgv).toBe('180000.00')
		for (const n of [canceladaAntes, semEvento, emFinanciamento]) {
			expect(await lida(n.id)).toMatchObject({ contratoAssinadoEm: null, vgv: null })
		}
	})

	it('o contrato cuja unidade vale R$ 0 fica sem venda, e a migration não aborta no CHECK do VGV positivo', async () => {
		const zerada = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		await contratoRegistrado(zerada)
		await db
			.update(unidade)
			.set({ valor: '0.00' })
			.where(eq(unidade.id, zerada.unidadeId as string))
		const outra = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		await contratoRegistrado(outra)

		await migrar()

		expect(await lida(zerada.id)).toMatchObject({ contratoAssinadoEm: null, vgv: null })
		expect((await lida(outra.id)).vgv).toBe('180000.00')
	})

	/**
	 * Review da #188 (Codex): a 0057 vai antes do deploy, e a API de antes segue assinando contrato sem
	 * VGV até o Render trocar. O `UPDATE` rodado de novo depois do deploy dá a venda a esses, sem mexer
	 * nos que já têm (o procedimento está em `docs/migrations-pendentes.md`).
	 */
	it('rodado de novo depois do deploy, dá a venda ao contrato que a API de antes assinou no meio', async () => {
		const antes = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		await contratoRegistrado(antes)
		await migrar()
		const noMeio = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		const assinadoNoMeio = new Date('2026-10-01T15:00:00.000Z')
		await contratoRegistrado(noMeio, assinadoNoMeio)

		await migrar()

		expect(await lida(noMeio.id)).toMatchObject({ contratoAssinadoEm: assinadoNoMeio, vgv: '180000.00' })
		expect(await lida(antes.id)).toMatchObject({ contratoAssinadoEm: ASSINADO_EM, vgv: '180000.00' })
	})

	it('reexecutar não mexe na venda que já existe', async () => {
		const n = await negociacaoEm({ etapa: 'CONTRATO_ASSINADO' })
		await contratoRegistrado(n)
		await migrar()
		await db
			.update(unidade)
			.set({ valor: '199000.00' })
			.where(eq(unidade.id, n.unidadeId as string))

		await migrar()

		expect((await lida(n.id)).vgv).toBe('180000.00')
	})
})
