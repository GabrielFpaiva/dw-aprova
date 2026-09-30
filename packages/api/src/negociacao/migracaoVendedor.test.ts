import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { INSTANCE_REGISTRY } from '@negociacao/registry'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, negociacao } from '@shared/db/drizzle/schema'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarEmpreendimento,
	criarNegociacao,
	criarUnidade,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'

/**
 * O `UPDATE` do fim da 0062 (o vendedor dos contratos de antes dela, decisão do Pablo de 30/09),
 * rodado de novo por cima do banco de teste, que já tem a coluna.
 */
const MIGRATION = readFileSync(
	join(import.meta.dir, '../shared/db/drizzle/migrations/0062_vendedor_da_venda.sql'),
	'utf8',
)
const BACKFILL = MIGRATION.slice(MIGRATION.indexOf('UPDATE "negociacao"'))
const migrar = () => db.execute(sql.raw(BACKFILL))

const ASSINADO_EM = new Date('2026-09-10T12:00:00.000Z')

describe('migration 0062 · o vendedor dos contratos de antes', () => {
	let bed: TestBed
	let empreendimentoId: string

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		empreendimentoId = (await criarEmpreendimento({ nome: 'Reserva do Vale' })).id
	})
	afterAll(() => bed.destroy())

	/** Um contrato com a venda da 0057 e sem vendedor, hoje na carteira de `corretorId`. */
	const contrato = async (corretorId: string, dados: Partial<typeof negociacao.$inferInsert> = {}) => {
		const cliente = await criarCliente({ corretorId })
		const u = await criarUnidade(empreendimentoId)
		return criarNegociacao({
			clienteId: cliente.id,
			unidadeId: u.id,
			corretorId,
			etapa: 'CONTRATO_ASSINADO',
			contratoAssinadoEm: ASSINADO_EM,
			vgv: '180000.00',
			vendedorId: null,
			...dados,
		})
	}

	/** Um evento da negociação, com o autor e o papel dele naquele instante. */
	const evento = (
		n: typeof negociacao.$inferSelect,
		autor: { id: string; papel: string },
		em: Date,
		dados: Record<string, unknown> = { de: 'FINANCIAMENTO_EM_ANDAMENTO', para: 'CONTRATO_ASSINADO' },
		acao = 'avancar_etapa',
	) =>
		db.insert(eventoAuditoria).values({
			id: randomUUID(),
			acao,
			autorTipo: 'USUARIO',
			autorId: autor.id,
			autorNome: 'Autor',
			autorPapel: autor.papel,
			entidade: 'negociacao',
			entidadeId: n.id,
			clienteId: n.clienteId,
			dados,
			em,
		})

	const vendedorDe = async (id: string) =>
		(await db.select({ v: negociacao.vendedorId }).from(negociacao).where(eq(negociacao.id, id)))[0]?.v

	/**
	 * O caso que a decisão resolve: o corretor registrou o contrato e depois saiu; a carteira (e a
	 * negociação em `CONTRATO_ASSINADO`, que ainda não encerrou) foi para outro. A venda é de quem
	 * registrou.
	 */
	it('o contrato registrado por um corretor é dele, mesmo que a negociação esteja hoje com outro', async () => {
		const n = await contrato(OUTRO_CORRETOR)
		await evento(n, { id: CORRETOR_ID, papel: 'CORRETOR' }, ASSINADO_EM)

		await migrar()

		expect(await vendedorDe(n.id)).toBe(CORRETOR_ID)
	})

	/**
	 * Antes da fase 1D o contrato era registrado pelo administrador. Aí o vendedor é o último corretor
	 * que agiu na negociação até o contrato (só o dono age nela); o que veio depois do contrato não
	 * conta.
	 */
	it('registrado por outro papel, vale o último corretor que agiu na negociação até o contrato', async () => {
		const n = await contrato(OUTRO_CORRETOR)
		await evento(
			n,
			{ id: CORRETOR_ID, papel: 'CORRETOR' },
			new Date('2026-09-01T12:00:00.000Z'),
			{},
			'criar_negociacao',
		)
		await evento(n, { id: ADMIN_ID, papel: 'GERENTE' }, ASSINADO_EM)
		await evento(n, { id: OUTRO_CORRETOR, papel: 'CORRETOR' }, new Date('2026-09-15T12:00:00.000Z'), {
			de: 'CONTRATO_ASSINADO',
			para: 'IMOVEL_ENTREGUE',
		})

		await migrar()

		expect(await vendedorDe(n.id)).toBe(CORRETOR_ID)
	})

	it('sem nenhum corretor na trilha até o contrato, fica com o corretor da negociação hoje', async () => {
		const semTrilha = await contrato(OUTRO_CORRETOR)
		const soDoCorrespondente = await contrato(CORRETOR_ID)
		await evento(soDoCorrespondente, { id: CORRESPONDENTE_ID, papel: 'CORRESPONDENTE' }, ASSINADO_EM)

		await migrar()

		expect(await vendedorDe(semTrilha.id)).toBe(OUTRO_CORRETOR)
		expect(await vendedorDe(soDoCorrespondente.id)).toBe(CORRETOR_ID)
	})

	it('a entregue e a cancelada depois do contrato ganham o vendedor; sem contrato, nada', async () => {
		const encerrada = { encerradaEm: new Date('2026-09-20T12:00:00.000Z') }
		const entregue = await contrato(CORRETOR_ID, { etapa: 'IMOVEL_ENTREGUE', ...encerrada })
		const cancelada = await contrato(CORRETOR_ID, {
			etapa: 'CANCELADA',
			motivoEncerramento: 'Desistiu',
			...encerrada,
		})
		const semContrato = await contrato(CORRETOR_ID, {
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			contratoAssinadoEm: null,
			vgv: null,
		})

		await migrar()

		expect(await vendedorDe(entregue.id)).toBe(CORRETOR_ID)
		expect(await vendedorDe(cancelada.id)).toBe(CORRETOR_ID)
		expect(await vendedorDe(semContrato.id)).toBeNull()
	})

	/**
	 * Rodado de novo depois do deploy (o procedimento da 0062 em docs/migrations-pendentes.md): dá o
	 * vendedor ao contrato que a API de antes assinou no meio, e a quem ganhou a venda na segunda
	 * rodada da 0057, sem mexer em quem já tem.
	 */
	it('reexecutar não mexe no vendedor que já existe', async () => {
		const n = await contrato(OUTRO_CORRETOR, { vendedorId: CORRETOR_ID })
		const nova = await contrato(OUTRO_CORRETOR)

		await migrar()

		expect(await vendedorDe(n.id)).toBe(CORRETOR_ID)
		expect(await vendedorDe(nova.id)).toBe(OUTRO_CORRETOR)
	})

	/**
	 * A migration inteira roda de novo sem erro (vai à mão pelo pooler, e o `migrate` a roda outra vez),
	 * e cada constraint existe uma vez só, nesta tabela: a conferência é pela tabela (`conrelid`), não
	 * só pelo nome.
	 */
	it('a migration inteira roda de novo sem efeito', async () => {
		for (const comando of MIGRATION.replaceAll('"public".', '').split('--> statement-breakpoint')) {
			if (comando.trim()) await db.execute(sql.raw(comando))
		}

		const { rows } = await db.execute<{ conname: string; n: number }>(sql`
			select conname, count(*)::int as n from pg_constraint
			where conrelid = '"negociacao"'::regclass
				and conname in ('negociacao_vendedor_id_usuario_id_fk', 'negociacao_vendedor_so_com_contrato')
			group by conname order by conname`)
		expect(rows.map(r => [r.conname, r.n])).toEqual([
			['negociacao_vendedor_id_usuario_id_fk', 1],
			['negociacao_vendedor_so_com_contrato', 1],
		])
	})

	it('o banco recusa vendedor sem contrato', async () => {
		const n = await contrato(CORRETOR_ID, {
			etapa: 'FINANCIAMENTO_EM_ANDAMENTO',
			contratoAssinadoEm: null,
			vgv: null,
		})

		const falhou = await db
			.update(negociacao)
			.set({ vendedorId: CORRETOR_ID })
			.where(eq(negociacao.id, n.id))
			.then(() => false)
			.catch(() => true)

		expect(falhou).toBe(true)
	})
})
