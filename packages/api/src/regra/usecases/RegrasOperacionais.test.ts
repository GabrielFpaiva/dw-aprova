import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { INSTANCE_REGISTRY } from '@regra/registry'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	ADMIN_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	eventosDe,
	semearEquipeCompleta,
	TABELAS,
	TestBed,
} from '@test/support'
import { REGRA_OPERACIONAL_ID } from '../entities'
import { EditarRegrasOperacionais } from './EditarRegrasOperacionais'
import { VerRegrasOperacionais } from './VerRegrasOperacionais'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }
const PADRAO = { leadSemContatoDias: 2, processoParadoDias: 10, clienteSemContatoDias: 7 }

describe('regra · G05 regras operacionais', () => {
	let bed: TestBed
	const ver = (ctx: object = admin) =>
		bed.resolve<VerRegrasOperacionais>(VerRegrasOperacionais).execute({}, ctx)
	const editar = (input: object, ctx: object = admin) =>
		bed.resolve<EditarRegrasOperacionais>(EditarRegrasOperacionais).execute(input, ctx)

	beforeAll(async () => {
		bed = await TestBed.create('integration', { registries: [INSTANCE_REGISTRY], tables: TABELAS })
	})
	beforeEach(async () => {
		await bed.reset()
		await semearEquipeCompleta()
	})
	afterAll(async () => {
		await bed.reset()
		await bed.destroy()
	})

	describe('VerRegrasOperacionais', () => {
		it('sem linha, devolve os padrões do pen, sem autor, e os fixos das constantes em uso', async () => {
			const lida = await ver()
			expect(lida.prazos).toEqual(PADRAO)
			expect(lida.atualizadaEm).toBeNull()
			expect(lida.atualizadaPor).toBeNull()
			expect(lida.fixos).toEqual({ prazoExigenciaDias: 5, acessoAposFimDias: 30, tamanhoMaximoMb: 10 })
			expect(lida.distribuicao).toEqual({
				correspondenteAutomatico: true,
				corretorTrocaCorrespondente: false,
				leadSemCodigoNaFila: true,
				corretorLiberaLead: true,
			})
		})

		it('só o administrador geral lê', async () => {
			for (const papel of [Papel.CORRETOR, Papel.CORRESPONDENTE, Papel.ADMIN_IMOVEIS]) {
				const { error } = await tryCatchAsync(() =>
					ver({ usuario: { id: CORRETOR_ID, email: 'x@dw.com', papel } }),
				)
				expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
			}
		})
	})

	describe('EditarRegrasOperacionais', () => {
		it('o primeiro Salvar cria a linha e audita antes/depois só do que mudou', async () => {
			const salvo = await editar({ ...PADRAO, processoParadoDias: 14, atualizadaEm: null })

			expect(salvo.prazos).toEqual({ ...PADRAO, processoParadoDias: 14 })
			expect(salvo.atualizadaPor).not.toBeNull()
			const [linha] = await db.select().from(regraOperacional)
			expect(linha).toMatchObject({ processoParadoDias: 14, atualizadaPor: ADMIN_ID })

			const eventos = await eventosDe('editar_regras_operacionais')
			expect(eventos).toHaveLength(1)
			expect(eventos[0]).toMatchObject({
				entidade: 'regra_operacional',
				entidadeId: REGRA_OPERACIONAL_ID,
				clienteId: null,
				autorTipo: 'USUARIO',
				dados: { antes: { processoParadoDias: 10 }, depois: { processoParadoDias: 14 } },
			})
		})

		it('o segundo Salvar, com a atualizadaEm lida, altera de novo', async () => {
			const primeiro = await editar({ ...PADRAO, leadSemContatoDias: 3, atualizadaEm: null })
			const segundo = await editar({
				...primeiro.prazos,
				clienteSemContatoDias: 9,
				atualizadaEm: primeiro.atualizadaEm,
			})
			expect(segundo.prazos).toEqual({
				leadSemContatoDias: 3,
				processoParadoDias: 10,
				clienteSemContatoDias: 9,
			})
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(2)
		})

		it('sem mudança, REGRAS_SEM_MUDANCA: não grava nem audita', async () => {
			const { error } = await tryCatchAsync(() => editar({ ...PADRAO, atualizadaEm: null }))
			expect((error as BaseError).code).toBe('REGRAS_SEM_MUDANCA')
			expect(await db.select().from(regraOperacional)).toHaveLength(0)
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(0)
		})

		it('atualizadaEm defasada: REGRAS_ALTERADAS_POR_OUTRO, e nada muda', async () => {
			const primeiro = await editar({ ...PADRAO, processoParadoDias: 12, atualizadaEm: null })
			await editar({ ...primeiro.prazos, processoParadoDias: 15, atualizadaEm: primeiro.atualizadaEm })

			const { error } = await tryCatchAsync(() =>
				editar({ ...primeiro.prazos, clienteSemContatoDias: 4, atualizadaEm: primeiro.atualizadaEm }),
			)
			expect((error as BaseError).code).toBe('REGRAS_ALTERADAS_POR_OUTRO')
			const [linha] = await db.select().from(regraOperacional)
			expect(linha).toMatchObject({ processoParadoDias: 15, clienteSemContatoDias: 7 })
		})

		it('dois primeiros Salvar ao mesmo tempo: um grava, o outro recebe REGRAS_ALTERADAS_POR_OUTRO', async () => {
			const resultados = await Promise.allSettled([
				editar({ ...PADRAO, processoParadoDias: 11, atualizadaEm: null }),
				editar({ ...PADRAO, processoParadoDias: 13, atualizadaEm: null }),
			])
			const recusados = resultados.filter(r => r.status === 'rejected') as PromiseRejectedResult[]
			expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
			expect(recusados.map(r => (r.reason as BaseError).code)).toEqual(['REGRAS_ALTERADAS_POR_OUTRO'])
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(1)
		})

		it('fora de 1 a 365: REGRA_FORA_DO_INTERVALO', async () => {
			const { error } = await tryCatchAsync(() =>
				editar({ ...PADRAO, leadSemContatoDias: 0, atualizadaEm: null }),
			)
			expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
		})

		it('só o administrador geral edita', async () => {
			for (const [id, papel] of [
				[CORRETOR_ID, Papel.CORRETOR],
				[CORRESPONDENTE_ID, Papel.CORRESPONDENTE],
				[ADMIN_ID, Papel.ADMIN_IMOVEIS],
			] as const) {
				const { error } = await tryCatchAsync(() =>
					editar(
						{ ...PADRAO, processoParadoDias: 20, atualizadaEm: null },
						{ usuario: { id, email: 'x@dw.com', papel } },
					),
				)
				expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
			}
		})
	})
})
