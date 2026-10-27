import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { FollowUp } from '@followup/entities'
import { DesfechoDoContato, EncerramentoDoFollowUp, MotivoDoFollowUp } from '@followup/enums'
import { INSTANCE_REGISTRY } from '@followup/registry'
import { db } from '@shared/db/drizzle'
import { cliente, followUp as tabela, usuario } from '@shared/db/drizzle/schema'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarLead,
	criarNegociacao,
	criarProcesso,
	criarProcessoCompleto,
	OUTRO_CORRETOR,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq, sql } from 'drizzle-orm'
import { FollowUpRepository } from './FollowUpRepository'
import { MockFollowUpRepository } from './MockFollowUpRepository'

function constraintViolada(erro: unknown): string | null {
	for (let atual: unknown = erro; typeof atual === 'object' && atual !== null; ) {
		const { constraint, cause } = atual as { constraint?: unknown; cause?: unknown }
		if (typeof constraint === 'string') return constraint
		if (cause === atual) break
		atual = cause
	}
	return null
}

const AGORA = new Date('2026-09-30T15:00:00.000Z')
const DEPOIS = new Date('2026-10-30T15:00:00.000Z')
const ANTES = new Date('2026-09-01T15:00:00.000Z')

describe('FollowUpRepository', () => {
	let bed: TestBed
	let drizzle: FollowUpRepository
	let cenario: Awaited<ReturnType<typeof criarProcessoCompleto>>

	const doCredito = (agora = AGORA) =>
		FollowUp.agendar(
			{
				clienteId: cenario.c.id,
				negociacaoId: cenario.n.id,
				processoId: cenario.p.id,
				motivo: MotivoDoFollowUp.CREDITO_RECUSADO,
			},
			agora,
		)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
		drizzle = bed.resolve(FollowUpRepository)
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
		cenario = await criarProcessoCompleto({
			correspondenteId: CORRESPONDENTE_ID,
			corretorId: CORRETOR_ID,
			processo: {
				etapa: 'CREDITO_NAO_APROVADO',
				criadoEm: ANTES,
				encerradoEm: new Date(AGORA.getTime() - 60_000),
			},
		})
		// O que veio antes do follow-up, com data explícita: o relógio real não entra na conta.
		await db.execute(
			sql`update negociacao set created_at = ${ANTES.toISOString()} where id = ${cenario.n.id}`,
		)
	})
	afterAll(() => bed.destroy())

	for (const [nome, repositorio] of [
		['Drizzle', () => drizzle],
		['Mock', () => new MockFollowUpRepository()],
	] as const) {
		describe(nome, () => {
			it('grava e relê, e o contato e o encerramento voltam iguais', async () => {
				const repo = repositorio()
				const f = doCredito()
				await repo.salvar(f)
				expect((await repo.findById(f.id.value))?.toProps()).toEqual(f.toProps())

				f.marcarAvisado()
				f.registrarContato(DesfechoDoContato.PROXIMO, DEPOIS)
				await repo.salvar(f)
				expect((await repo.findById(f.id.value))?.toProps()).toEqual(f.toProps())

				f.registrarContato(DesfechoDoContato.SEM_INTERESSE, DEPOIS)
				await repo.salvar(f)
				expect((await repo.findById(f.id.value))?.toProps()).toEqual(f.toProps())
			})

			it('um ativo por cliente; o encerrado não conta', async () => {
				const repo = repositorio()
				const primeiro = doCredito()
				await repo.salvar(primeiro)

				const { error } = await tryCatchAsync(() => repo.salvar(doCredito()))
				expect(error).toBeTruthy()

				primeiro.encerrar(EncerramentoDoFollowUp.RETOMOU, DEPOIS)
				await repo.salvar(primeiro)
				await repo.salvar(doCredito())
			})
		})
	}

	it('o ativo do cliente é lido pelo cliente e só enquanto ativo', async () => {
		const f = doCredito()
		await drizzle.salvar(f)
		const lido = await db.transaction(tx => drizzle.ativoDoClienteTravado(cenario.c.id, tx))
		expect(lido?.id.value).toBe(f.id.value)

		f.encerrar(EncerramentoDoFollowUp.SEM_INTERESSE, DEPOIS)
		await drizzle.salvar(f)
		expect(await db.transaction(tx => drizzle.ativoDoClienteTravado(cenario.c.id, tx))).toBeNull()
	})

	describe('os CHECKs', () => {
		const gravar = (troca: Partial<typeof tabela.$inferInsert>) =>
			tryCatchAsync(() =>
				db.insert(tabela).values({
					...doCredito().toProps(),
					...troca,
				}),
			)

		const casos: [string, Partial<typeof tabela.$inferInsert>, string][] = [
			[
				'encerrado sem encerramento',
				{ estado: 'ENCERRADO', encerradoEm: AGORA },
				'follow_up_encerramento_check',
			],
			['ativo com data de fim', { encerradoEm: AGORA }, 'follow_up_encerramento_check'],
			['crédito sem processo', { processoId: null }, 'follow_up_processo_check'],
			['parcela com processo', { motivo: 'DESISTENCIA_PELA_PARCELA' }, 'follow_up_processo_check'],
			['contato sem data', { contatos: 1 }, 'follow_up_contatos_check'],
			['contagem negativa', { contatos: -1, ultimoContatoEm: AGORA }, 'follow_up_contatos_check'],
		]
		for (const [nome, troca, constraint] of casos) {
			it(nome, async () => {
				const { error } = await gravar(troca)
				expect(constraintViolada(error)).toBe(constraint)
			})
		}
	})

	describe('RETOMADO: o cliente voltou a negociar depois do follow-up', () => {
		it('não, com o processo recusado e a negociação de antes dele', async () => {
			const f = doCredito()
			await drizzle.salvar(f)
			expect(await drizzle.retomado(f.id.value)).toBe(false)
		})

		it('sim, com um processo novo na mesma negociação depois dele — e continua sim quando esse processo encerra', async () => {
			const f = doCredito()
			await drizzle.salvar(f)
			const antes = await criarProcesso({
				negociacaoId: cenario.n.id,
				abertoPor: CORRETOR_ID,
				criadoEm: ANTES,
			})
			await db.execute(
				sql`update processo_caixa set etapa = 'CANCELADO', encerrado_em = ${ANTES.toISOString()} where id = ${antes.id}`,
			)
			expect(await drizzle.retomado(f.id.value)).toBe(false)

			const novo = await criarProcesso({
				negociacaoId: cenario.n.id,
				abertoPor: CORRETOR_ID,
				criadoEm: DEPOIS,
			})
			expect(await drizzle.retomado(f.id.value)).toBe(true)

			await db.execute(
				sql`update processo_caixa set etapa = 'CREDITO_NAO_APROVADO', credito_resultado = 'RECUSADO',
					credito_em = now(), credito_por = ${CORRETOR_ID}, encerrado_em = now() where id = ${novo.id}`,
			)
			expect(await drizzle.retomado(f.id.value)).toBe(true)
		})

		it('sim, com uma negociação nova do cliente depois dele', async () => {
			const f = FollowUp.agendar(
				{
					clienteId: cenario.c.id,
					negociacaoId: cenario.n.id,
					processoId: null,
					motivo: MotivoDoFollowUp.DESISTENCIA_PELA_PARCELA,
				},
				AGORA,
			)
			await drizzle.salvar(f)
			await db.execute(sql`update negociacao set etapa = 'CANCELADA', encerrada_em = now(),
				acesso_corretor_ate = now(), motivo_encerramento = 'parcela' where id = ${cenario.n.id}`)
			expect(await drizzle.retomado(f.id.value)).toBe(false)

			await criarNegociacao({
				clienteId: cenario.c.id,
				unidadeId: cenario.u.id,
				corretorId: CORRETOR_ID,
				createdAt: DEPOIS,
			})
			expect(await drizzle.retomado(f.id.value)).toBe(true)
		})
	})

	describe('DONO_DO_FOLLOW_UP: o corretor de origem, senão o responsável, senão ninguém (Gerente)', () => {
		const inativar = (id: string) => db.update(usuario).set({ ativo: false }).where(eq(usuario.id, id))

		it('o de origem do lead, mesmo com outro responsável', async () => {
			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: OUTRO_CORRETOR })
			const f = doCredito()
			await drizzle.salvar(f)
			expect(await drizzle.donoDe(f.id.value)).toBe(OUTRO_CORRETOR)
		})

		it('o responsável, sem lead ou sem corretor de origem', async () => {
			const f = doCredito()
			await drizzle.salvar(f)
			expect(await drizzle.donoDe(f.id.value)).toBe(CORRETOR_ID)

			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: null })
			expect(await drizzle.donoDe(f.id.value)).toBe(CORRETOR_ID)
		})

		it('o responsável, com o de origem desativado ou fora do papel de corretor', async () => {
			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: OUTRO_CORRETOR })
			const f = doCredito()
			await drizzle.salvar(f)

			await inativar(OUTRO_CORRETOR)
			expect(await drizzle.donoDe(f.id.value)).toBe(CORRETOR_ID)

			await db
				.update(usuario)
				.set({ ativo: true, papel: 'CORRESPONDENTE' })
				.where(eq(usuario.id, OUTRO_CORRETOR))
			expect(await drizzle.donoDe(f.id.value)).toBe(CORRETOR_ID)
		})

		/**
		 * Review da task 118 (P2-3): quem era corretor de origem e virou gerente não tira o follow-up do corretor que
		 * ficou com a carteira (`TransferirCarteira` muda o responsável e não o de origem). Gerente só é dona como
		 * responsável.
		 */
		it('a de origem promovida a gerente não é a dona: o responsável é', async () => {
			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: OUTRO_CORRETOR })
			const f = doCredito()
			await drizzle.salvar(f)
			await db.update(usuario).set({ papel: 'GERENTE' }).where(eq(usuario.id, OUTRO_CORRETOR))
			expect(await drizzle.donoDe(f.id.value)).toBe(CORRETOR_ID)
		})

		/** Task 118, passo 3 (C-5, D-4): a gerente com carteira é dona do follow-up do cliente dela. */
		it('a gerente ativa responsável é a dona, também com o lead dela; desativada, não', async () => {
			await db.update(cliente).set({ corretorId: ADMIN_ID }).where(eq(cliente.id, cenario.c.id))
			const f = doCredito()
			await drizzle.salvar(f)
			expect(await drizzle.donoDe(f.id.value)).toBe(ADMIN_ID)

			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: ADMIN_ID })
			expect(await drizzle.donoDe(f.id.value)).toBe(ADMIN_ID)

			await inativar(ADMIN_ID)
			expect(await drizzle.donoDe(f.id.value)).toBeNull()
		})

		it('o financeiro responsável não é dono: o follow-up é do Gerente', async () => {
			await db.update(usuario).set({ papel: 'FINANCEIRO' }).where(eq(usuario.id, CORRETOR_ID))
			const f = doCredito()
			await drizzle.salvar(f)
			expect(await drizzle.donoDe(f.id.value)).toBeNull()
		})

		it('ninguém — o Gerente — com os dois desativados', async () => {
			await criarLead({ clienteId: cenario.c.id, corretorOrigemId: OUTRO_CORRETOR })
			const f = doCredito()
			await drizzle.salvar(f)
			await inativar(OUTRO_CORRETOR)
			await inativar(CORRETOR_ID)
			expect(await drizzle.donoDe(f.id.value)).toBeNull()
		})
	})
})
