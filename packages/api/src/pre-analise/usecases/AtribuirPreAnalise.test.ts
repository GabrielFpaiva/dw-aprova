import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY as EQUIPE_REGISTRY } from '@equipe/registry'
import { PreAnalise } from '@pre-analise/entities'
import { INSTANCE_REGISTRY } from '@pre-analise/registry'
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarCliente,
	criarCorrespondente,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { eq } from 'drizzle-orm'
import { AtribuirPreAnalise } from './AtribuirPreAnalise'

const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }
const corretor = { usuario: { id: CORRETOR_ID, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE_ID, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const dia = (n: number) => new Date(Date.UTC(2026, 9, n, 12))

/**
 * E-3b (decisão do P.O. de 22/10): o Gerente atribui à mão a pré-análise órfã a um correspondente ativo (C-E19).
 * Ordem das recusas (orquestradora): papel → estado da pré-análise (sob a trava) → destino. Toda recusa não grava,
 * não deixa trilha.
 */
describe('AtribuirPreAnalise', () => {
	let bed: TestBed
	let usecase: AtribuirPreAnalise
	let preAnalises: PreAnaliseRepository

	beforeAll(async () => {
		bed = await TestBed.create('integration', {
			registries: [INSTANCE_REGISTRY, EQUIPE_REGISTRY],
			tables: TABELAS,
		})
		usecase = bed.resolve(AtribuirPreAnalise)
		preAnalises = bed.resolve(PreAnaliseRepository)
	})

	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})

	afterAll(async () => {
		await bed.destroy()
	})

	async function semear({
		correspondenteId = null,
		encerrada = false,
	}: {
		correspondenteId?: string | null
		encerrada?: boolean
	} = {}): Promise<PreAnalise> {
		const cliente = await criarCliente()
		const pa = PreAnalise.abrir({ clienteId: cliente.id, correspondenteId, agora: dia(1) })
		if (encerrada) pa.encerrar(dia(2))
		await preAnalises.save(pa)
		return pa
	}

	const lida = async (pa: PreAnalise) => preAnalises.findDoCliente(pa.clienteId.value)

	/** Decisão 6 da orquestradora: a recusa não muda a linha e não deixa trilha. */
	async function semEfeito(pa: PreAnalise) {
		expect((await lida(pa))?.toProps()).toEqual(pa.toProps())
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
	}

	const codigo = async (promessa: Promise<unknown>) => ((await erroDe(promessa)) as BaseError).code

	it('atribui a órfã: o correspondente vira o dono, e a troca fica na trilha', async () => {
		const pa = await semear()

		const saida = await usecase.execute({ id: pa.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente)

		expect(saida).toEqual({ correspondenteId: CORRESPONDENTE_ID, correspondente: 'Correspondente de Teste' })
		const depois = await lida(pa)
		expect(depois?.correspondenteId).toBe(CORRESPONDENTE_ID)
		expect(depois?.aberta).toBe(true)
		expect(depois?.abertaEm).toEqual(pa.abertaEm)
		expect(depois?.reaberturas).toBe(0)
		const eventos = await eventosDe('atribuir_pre_analise')
		expect(eventos).toHaveLength(1)
		expect(eventos[0]).toMatchObject({
			entidade: 'pre_analise',
			entidadeId: pa.id.value,
			clienteId: pa.clienteId.value,
			autorId: ADMIN_ID,
			dados: { preAnalise: { correspondenteAntes: null, correspondenteDepois: CORRESPONDENTE_ID } },
		})
		expect(eventos[0]?.dados).not.toHaveProperty('preAnalise.ficouOrfa')
	})

	it('o correspondente indisponível pode receber: é escolha do Gerente (decisão 1)', async () => {
		const indisponivel = await criarCorrespondente({ disponivel: false })
		const pa = await semear()

		await usecase.execute({ id: pa.id.value, correspondenteId: indisponivel.id }, gerente)

		expect((await lida(pa))?.correspondenteId).toBe(indisponivel.id)
	})

	it('a pré-análise que não existe é PRE_ANALISE_NAO_ENCONTRADA (decisão 2)', async () => {
		expect(
			await codigo(
				usecase.execute({ id: crypto.randomUUID(), correspondenteId: CORRESPONDENTE_ID }, gerente),
			),
		).toBe('PRE_ANALISE_NAO_ENCONTRADA')
		expect(await eventosDe('atribuir_pre_analise')).toHaveLength(0)
	})

	it('o destino que não existe é CORRESPONDENTE_INVALIDO (decisão 3)', async () => {
		const pa = await semear()
		expect(
			await codigo(usecase.execute({ id: pa.id.value, correspondenteId: crypto.randomUUID() }, gerente)),
		).toBe('CORRESPONDENTE_INVALIDO')
		await semEfeito(pa)
	})

	it('o destino inativo é CORRESPONDENTE_INVALIDO', async () => {
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, CORRESPONDENTE_ID))
		const pa = await semear()
		expect(
			await codigo(usecase.execute({ id: pa.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente)),
		).toBe('CORRESPONDENTE_INVALIDO')
		await semEfeito(pa)
	})

	it('o destino sem o papel de correspondente é CORRESPONDENTE_INVALIDO', async () => {
		const pa = await semear()
		expect(await codigo(usecase.execute({ id: pa.id.value, correspondenteId: CORRETOR_ID }, gerente))).toBe(
			'CORRESPONDENTE_INVALIDO',
		)
		expect(await codigo(usecase.execute({ id: pa.id.value, correspondenteId: ADMIN_ID }, gerente))).toBe(
			'CORRESPONDENTE_INVALIDO',
		)
		await semEfeito(pa)
	})

	it('a encerrada é PRE_ANALISE_ENCERRADA, com dono ou sem (decisão 4: encerrada vence)', async () => {
		const orfa = await semear({ encerrada: true })
		const comDono = await semear({ correspondenteId: CORRESPONDENTE_ID, encerrada: true })
		const outro = await criarCorrespondente()

		expect(await codigo(usecase.execute({ id: orfa.id.value, correspondenteId: outro.id }, gerente))).toBe(
			'PRE_ANALISE_ENCERRADA',
		)
		expect(await codigo(usecase.execute({ id: comDono.id.value, correspondenteId: outro.id }, gerente))).toBe(
			'PRE_ANALISE_ENCERRADA',
		)
		await semEfeito(orfa)
		await semEfeito(comDono)
	})

	it('a que já tem dono é PRE_ANALISE_JA_ATRIBUIDA, mesmo ao próprio dono', async () => {
		const pa = await semear({ correspondenteId: CORRESPONDENTE_ID })
		const outro = await criarCorrespondente()

		expect(await codigo(usecase.execute({ id: pa.id.value, correspondenteId: outro.id }, gerente))).toBe(
			'PRE_ANALISE_JA_ATRIBUIDA',
		)
		expect(
			await codigo(usecase.execute({ id: pa.id.value, correspondenteId: CORRESPONDENTE_ID }, gerente)),
		).toBe('PRE_ANALISE_JA_ATRIBUIDA')
		await semEfeito(pa)
	})

	it('o estado vem antes do destino (decisão 5): já atribuída com destino inválido é PRE_ANALISE_JA_ATRIBUIDA', async () => {
		const atribuida = await semear({ correspondenteId: CORRESPONDENTE_ID })
		const encerrada = await semear({ encerrada: true })

		expect(
			await codigo(usecase.execute({ id: atribuida.id.value, correspondenteId: CORRETOR_ID }, gerente)),
		).toBe('PRE_ANALISE_JA_ATRIBUIDA')
		expect(
			await codigo(
				usecase.execute({ id: encerrada.id.value, correspondenteId: crypto.randomUUID() }, gerente),
			),
		).toBe('PRE_ANALISE_ENCERRADA')
		await semEfeito(atribuida)
		await semEfeito(encerrada)
	})

	it('o papel vem antes de tudo: corretor e correspondente recebem NAO_AUTORIZADO', async () => {
		const pa = await semear()

		expect(
			await codigo(usecase.execute({ id: pa.id.value, correspondenteId: CORRESPONDENTE_ID }, corretor)),
		).toBe('NAO_AUTORIZADO')
		expect(
			await codigo(usecase.execute({ id: pa.id.value, correspondenteId: CORRESPONDENTE_ID }, correspondente)),
		).toBe('NAO_AUTORIZADO')
		// nem a pré-análise que não existe passa do papel
		expect(
			await codigo(
				usecase.execute({ id: crypto.randomUUID(), correspondenteId: CORRESPONDENTE_ID }, corretor),
			),
		).toBe('NAO_AUTORIZADO')
		await semEfeito(pa)
	})
})
