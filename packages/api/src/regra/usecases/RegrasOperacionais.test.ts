import 'reflect-metadata'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'bun:test'
import { QUEM_CONFIGURA } from '@regra/papeis'
import { INSTANCE_REGISTRY } from '@regra/registry'
import { RegrasOperacionais } from '@regra/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { MockLimiteDoBucket } from '@shared/storage'
import { BYTES_POR_MB, TETO_DE_ARQUIVO_MB } from '@shared/storage/LimitesDocumento'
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
import { sql } from 'drizzle-orm'
import { REGRA_OPERACIONAL_ID } from '../entities'
import { EditarRegrasOperacionais } from './EditarRegrasOperacionais'
import { VerRegrasOperacionais } from './VerRegrasOperacionais'

/** O contexto autorizado sai da constante do módulo: a fase 2 troca o papel lá, e o teste segue. */
const quemConfigura = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_CONFIGURA[0] } }
const OUTROS_PAPEIS = Object.values(Papel).filter(p => !(QUEM_CONFIGURA as readonly Papel[]).includes(p))
const PADRAO = {
	leadSemContatoDias: 2,
	processoParadoDias: 10,
	clienteSemContatoDias: 7,
	acessoAposFimDias: 30,
}

describe('regra · G05 regras operacionais', () => {
	let bed: TestBed
	const ver = (ctx: object = quemConfigura) =>
		bed.resolve<VerRegrasOperacionais>(VerRegrasOperacionais).execute({}, ctx)
	/** O limite de arquivo entra no padrão do pen (10 MB) quando o teste não fala dele. */
	const editar = (input: object, ctx: object = quemConfigura) =>
		bed
			.resolve<EditarRegrasOperacionais>(EditarRegrasOperacionais)
			.execute({ limiteDeArquivoMb: 10, ...input }, ctx)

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
			expect(lida.fixos).toEqual({ prazoExigenciaDias: 5 })
			expect(lida.limiteDeArquivoMb).toBe(10)
			expect(lida.comissaoPercentual).toBeNull()
			expect(lida.tetoDeArquivoMb).toBe(TETO_DE_ARQUIVO_MB)
			expect(lida.distribuicao).toEqual({
				correspondenteAutomatico: true,
				corretorTrocaCorrespondente: false,
				leadSemCodigoNaFila: true,
				corretorLiberaLead: true,
			})
		})

		it('só quem configura lê', async () => {
			for (const papel of OUTROS_PAPEIS) {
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
				acessoAposFimDias: 30,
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

		describe('percentual da comissão (task 70)', () => {
			it('o Salvar grava o percentual com duas casas e audita antes/depois', async () => {
				const salvo = await editar({ ...PADRAO, comissaoPercentual: '5.5', atualizadaEm: null })

				expect(salvo.comissaoPercentual).toBe('5.50')
				const [linha] = await db.select().from(regraOperacional)
				expect(linha?.comissaoPercentual).toBe('5.50')
				const [evento] = await eventosDe('editar_regras_operacionais')
				expect(evento?.dados).toEqual({
					antes: { comissaoPercentual: null },
					depois: { comissaoPercentual: '5.50' },
				})
				expect((await ver()).comissaoPercentual).toBe('5.50')
			})

			/** A G05 de antes da task 70 não manda o campo: salvar um prazo não pode apagar o percentual. */
			it('sem o campo, o percentual fica como está', async () => {
				const primeiro = await editar({ ...PADRAO, comissaoPercentual: '5.00', atualizadaEm: null })
				const segundo = await editar({
					...PADRAO,
					processoParadoDias: 12,
					atualizadaEm: primeiro.atualizadaEm,
				})

				expect(segundo.comissaoPercentual).toBe('5.00')
				const eventos = await eventosDe('editar_regras_operacionais')
				expect(eventos.at(-1)?.dados).toEqual({
					antes: { processoParadoDias: 10 },
					depois: { processoParadoDias: 12 },
				})
			})

			it('null apaga o percentual', async () => {
				const primeiro = await editar({ ...PADRAO, comissaoPercentual: '5.00', atualizadaEm: null })
				const segundo = await editar({
					...PADRAO,
					comissaoPercentual: null,
					atualizadaEm: primeiro.atualizadaEm,
				})
				expect(segundo.comissaoPercentual).toBeNull()
			})

			it('fora de 0,01 a 100, ou com vírgula: REGRA_FORA_DO_INTERVALO dizendo o campo, e nada grava', async () => {
				for (const comissaoPercentual of ['0', '100.5', '5,5']) {
					const { error } = await tryCatchAsync(() =>
						editar({ ...PADRAO, comissaoPercentual, atualizadaEm: null }),
					)
					expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
					expect((error as BaseError).details).toEqual({
						campo: 'comissaoPercentual',
						valor: comissaoPercentual,
					})
				}
				expect(await db.select().from(regraOperacional)).toHaveLength(0)
			})
		})

		it('fora de 1 a 365: REGRA_FORA_DO_INTERVALO', async () => {
			const { error } = await tryCatchAsync(() =>
				editar({ ...PADRAO, leadSemContatoDias: 0, atualizadaEm: null }),
			)
			expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
		})

		it('só quem configura edita', async () => {
			for (const papel of OUTROS_PAPEIS) {
				const id = CORRESPONDENTE_ID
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

	/**
	 * O bucket anda junto com a regra (spec `2026-09-24-limite-de-arquivo-editavel-design.md`). Aqui
	 * a porta é um mock: o banco de teste não tem o schema `storage`, e fora do próprio schema não se
	 * cria nada.
	 */
	/**
	 * Pelo container, com o adaptador de verdade (`DrizzleLimiteDoBucket`). Onde o schema `storage`
	 * existe (CI, com o Supabase local), confere que o bucket ficou com o limite novo e o devolve aos
	 * 10 MB no fim; no Postgres de teste sem Supabase, o adaptador pula o `UPDATE` e basta não lançar.
	 */
	it('pelo container, o Salvar leva o limite ao bucket de verdade quando o storage existe', async () => {
		const bucketId = process.env.SUPABASE_BUCKET_DOCUMENTOS ?? 'documentos'
		const [consulta] = (
			await db.execute<{ existe: boolean }>(sql`select to_regclass('storage.buckets') is not null as existe`)
		).rows
		const temStorage = Boolean(consulta?.existe)
		try {
			await editar({ ...PADRAO, limiteDeArquivoMb: 15, atualizadaEm: null })
			if (temStorage) {
				const [bucket] = (
					await db.execute<{ file_size_limit: string | number }>(
						sql`select file_size_limit from storage.buckets where id = ${bucketId}`,
					)
				).rows
				expect(Number(bucket?.file_size_limit)).toBe(15 * BYTES_POR_MB)
			}
		} finally {
			if (temStorage) {
				await db.execute(
					sql`update storage.buckets set file_size_limit = ${10 * BYTES_POR_MB} where id = ${bucketId}`,
				)
			}
		}
	})

	describe('limite de arquivo e o bucket', () => {
		let bucket: MockLimiteDoBucket

		/**
		 * Montado à mão com o mock, e não trocado no container: o `registerAll` registra singletons, e o
		 * `EditarRegrasOperacionais` que outro teste já resolveu guardaria a porta Drizzle.
		 */
		const editarComBucket = (input: object) =>
			new EditarRegrasOperacionais(bed.resolve<RegrasOperacionais>(RegrasOperacionais), bucket).execute(
				{ limiteDeArquivoMb: 10, ...input },
				quemConfigura,
			)

		beforeEach(() => {
			bucket = new MockLimiteDoBucket()
		})

		it('o Salvar leva o limite ao bucket, em bytes, na mesma transação, e grava a regra', async () => {
			const salvo = await editarComBucket({ ...PADRAO, limiteDeArquivoMb: 15, atualizadaEm: null })

			expect(salvo.limiteDeArquivoMb).toBe(15)
			expect(bucket.aplicados.map(a => a.bytes)).toEqual([15 * BYTES_POR_MB])
			expect(bucket.aplicados[0]?.tx).toBeDefined()
			const [linha] = await db.select().from(regraOperacional)
			expect(linha?.tamanhoMaximoMb).toBe(15)
			const [evento] = await eventosDe('editar_regras_operacionais')
			expect(evento?.dados).toEqual({ antes: { limiteDeArquivoMb: 10 }, depois: { limiteDeArquivoMb: 15 } })
		})

		it('mudar só um prazo não mexe no bucket', async () => {
			await editarComBucket({ ...PADRAO, processoParadoDias: 12, atualizadaEm: null })
			expect(bucket.aplicados).toHaveLength(0)
		})

		it('se o bucket falha, a regra não muda e nada é auditado', async () => {
			bucket.falhar = true
			const { error } = await tryCatchAsync(() =>
				editarComBucket({ ...PADRAO, limiteDeArquivoMb: 15, atualizadaEm: null }),
			)

			expect(error).toBeTruthy()
			expect(await db.select().from(regraOperacional)).toHaveLength(0)
			expect(await eventosDe('editar_regras_operacionais')).toHaveLength(0)
		})

		it('acima do teto: REGRA_FORA_DO_INTERVALO, sem tocar no bucket', async () => {
			const { error } = await tryCatchAsync(() =>
				editarComBucket({ ...PADRAO, limiteDeArquivoMb: TETO_DE_ARQUIVO_MB + 1, atualizadaEm: null }),
			)
			expect((error as BaseError).code).toBe('REGRA_FORA_DO_INTERVALO')
			expect(bucket.aplicados).toHaveLength(0)
		})
	})
})
