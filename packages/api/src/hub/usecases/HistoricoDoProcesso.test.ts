import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { INSTANCE_REGISTRY } from '@hub/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { eventoAuditoria, negociacao } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCorrespondente,
	criarDocumento,
	criarEvento,
	criarProcessoCompleto,
	criarRetorno,
	criarSimulacao,
	diasAtras,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { eq } from 'drizzle-orm'
import { HistoricoDoProcesso } from './HistoricoDoProcesso'

const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const AGORA = new Date('2026-09-22T15:00:00-03:00')
const LENTO = 60_000

/**
 * Task 19 · a aba Histórico do processo (C02): a auditoria do processo, das simulações e dos retornos dele
 * e dos documentos da negociação dele. Fora: o cadastro do cliente, interesses e visitas, outras
 * negociações e os pedidos do titular. É do correspondente com o processo atribuído.
 */
describe('hub · C02 histórico do processo', () => {
	let bed: TestBed
	const ler = (id: string, ctx: object = correspondente) =>
		bed.resolve<HistoricoDoProcesso>(HistoricoDoProcesso).execute({ id }, ctx as typeof correspondente)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(() => bed.destroy())

	const processo = (correspondenteId: string | null = CORRESPONDENTE_ID) =>
		criarProcessoCompleto({
			cliente: 'Ana Paula Santos',
			correspondenteId,
			corretorId: CORRETOR_ID,
			processo: { etapa: 'EM_ANALISE' },
		})

	const evento = (
		clienteId: string,
		entidade: string,
		entidadeId: string,
		acao: string,
		diasAntes: number,
		extra: object = {},
	) =>
		criarEvento({
			acao,
			entidade,
			entidadeId,
			clienteId,
			autorTipo: 'USUARIO',
			autorId: CORRESPONDENTE_ID,
			autorNome: 'Marina Costa',
			autorPapel: 'CORRESPONDENTE',
			em: diasAtras(diasAntes, AGORA),
			...extra,
		})

	it(
		'traz os eventos do processo, das simulações, dos retornos e dos documentos da negociação, do mais recente',
		async () => {
			const { c, n, p } = await processo()
			const s = await criarSimulacao({ processoId: p.id, registradaPor: CORRESPONDENTE_ID })
			const r = await criarRetorno({ processoId: p.id, registradoPor: CORRESPONDENTE_ID })
			const d = await criarDocumento({
				clienteId: c.id,
				negociacaoId: n.id,
				tipo: 'RG_CPF',
				situacao: 'APROVADO',
			})
			await evento(c.id, 'processo_caixa', p.id, 'registrar_envio_a_caixa', 5)
			await evento(c.id, 'simulacao', s.id, 'registrar_simulacao', 4)
			await evento(c.id, 'retorno_caixa', r.id, 'registrar_retorno', 3)
			await evento(c.id, 'documento', d.id, 'aprovar_documento', 2)

			const { total, eventos } = await ler(p.id)

			expect(total).toBe(4)
			expect(eventos.map(e => e.acao)).toEqual([
				'aprovar_documento',
				'registrar_retorno',
				'registrar_simulacao',
				'registrar_envio_a_caixa',
			])
			expect(eventos[0]).toMatchObject({ autor: 'Marina Costa', papel: 'CORRESPONDENTE' })
		},
		LENTO,
	)

	it(
		'deixa de fora o cadastro do cliente, interesses, visitas, outras negociações e pedidos do titular',
		async () => {
			const { c, n, p } = await processo()
			await evento(c.id, 'processo_caixa', p.id, 'registrar_envio_a_caixa', 3)
			await evento(c.id, 'cliente', c.id, 'editar_cliente', 2)
			await evento(c.id, 'negociacao', n.id, 'avancar_etapa', 2)
			await evento(c.id, 'interesse', randomUUID(), 'registrar_interesse', 2)
			await evento(c.id, 'visita', randomUUID(), 'agendar_visita', 2)
			await evento(c.id, 'pedido_titular', randomUUID(), 'registrar_pedido_do_titular', 2)
			// outra negociação do mesmo cliente, com o processo dela
			const outra = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
				cliente: 'Outro Cliente',
			})
			await evento(outra.c.id, 'processo_caixa', outra.p.id, 'registrar_envio_a_caixa', 1)

			const { eventos } = await ler(p.id)

			expect(eventos.map(e => e.acao)).toEqual(['registrar_envio_a_caixa'])
		},
		LENTO,
	)

	/** Review da #198: a anotação que o correspondente escreve na C02 (task 67) é evento da negociação. */
	it(
		'a anotação de etapa da negociação entra; as outras ações da negociação, não',
		async () => {
			const { c, n, p } = await processo()
			await evento(c.id, 'negociacao', n.id, 'anotar_etapa', 2)
			await evento(c.id, 'negociacao', n.id, 'avancar_etapa', 1)
			await evento(c.id, 'negociacao', n.id, 'transferir_carteira', 1)
			// a anotação de outra negociação do cliente não é deste processo
			const outra = await criarProcessoCompleto({
				correspondenteId: CORRESPONDENTE_ID,
				corretorId: CORRETOR_ID,
				cliente: 'Outro Cliente',
			})
			await evento(outra.c.id, 'negociacao', outra.n.id, 'anotar_etapa', 1)

			const { eventos } = await ler(p.id)

			expect(eventos.map(e => e.acao)).toEqual(['anotar_etapa'])
		},
		LENTO,
	)

	it(
		'processo de outro correspondente é 404, e o sem correspondente também',
		async () => {
			const outroId = randomUUID()
			await criarCorrespondente({ id: outroId, nome: 'Outro Correspondente', email: 'outro@dw.com' })
			const dele = await processo(outroId)
			const semDono = await processo(null)

			for (const p of [dele.p, semDono.p]) {
				const { error } = await tryCatchAsync(() => ler(p.id))
				expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
			}
			const { error } = await tryCatchAsync(() => ler(randomUUID()))
			expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		},
		LENTO,
	)

	it(
		'redistribuído, o novo correspondente vê a trilha inteira, inclusive o que o anterior fez',
		async () => {
			const { c, n, p } = await processo()
			await evento(c.id, 'processo_caixa', p.id, 'registrar_envio_a_caixa', 5, {
				autorNome: 'Marina Costa',
			})
			const novoId = randomUUID()
			await criarCorrespondente({ id: novoId, nome: 'Novo Correspondente', email: 'novo@dw.com' })
			await db.update(negociacao).set({ correspondenteId: novoId }).where(eq(negociacao.id, n.id))

			const { eventos } = await ler(p.id, {
				usuario: { id: novoId, email: 'novo@dw.com', papel: Papel.CORRESPONDENTE },
			})
			expect(eventos.map(e => e.autor)).toEqual(['Marina Costa'])
			// e o anterior deixa de ver
			const { error } = await tryCatchAsync(() => ler(p.id))
			expect((error as BaseError).code).toBe('PROCESSO_NAO_ENCONTRADO')
		},
		LENTO,
	)

	it(
		'o correspondente e a gerente leem (ela abre a C02 desde 21/12); o corretor recebe NAO_AUTORIZADO (403)',
		async () => {
			const { p } = await processo()
			const { error } = await tryCatchAsync(() => ler(p.id, corretor))
			expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
			expect(await ler(p.id, gerente)).toHaveProperty('eventos')
		},
		LENTO,
	)

	it(
		'a comissão do contrato não sai para o correspondente',
		async () => {
			const { c, p } = await processo()
			await evento(c.id, 'processo_caixa', p.id, 'avancar_etapa', 1, {
				dados: {
					para: 'CONTRATO_ASSINADO',
					comissao: '4500.00',
					comissaoPercentual: '1.5',
					vgv: '342000.00',
				},
			})

			const { eventos } = await ler(p.id)

			expect(eventos[0]?.dados).toEqual({ para: 'CONTRATO_ASSINADO', vgv: '342000.00' })
		},
		LENTO,
	)

	it(
		'é leitura: abrir a aba não grava evento',
		async () => {
			const { p } = await processo()
			const antes = (await db.select().from(eventoAuditoria)).length

			await ler(p.id)

			expect((await db.select().from(eventoAuditoria)).length).toBe(antes)
		},
		LENTO,
	)

	it(
		'corta em 100 eventos, e o total diz quantos há',
		async () => {
			const { c, p } = await processo()
			for (let i = 0; i < 103; i++) await evento(c.id, 'processo_caixa', p.id, 'registrar_envio_a_caixa', 1)

			const { total, eventos } = await ler(p.id)

			expect(total).toBe(103)
			expect(eventos).toHaveLength(100)
		},
		LENTO,
	)
})
