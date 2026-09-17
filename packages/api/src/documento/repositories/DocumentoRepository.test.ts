import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import type { DocumentoRepository } from './DocumentoRepository'
import { DrizzleDocumentoRepository } from './DrizzleDocumentoRepository'
import { MockDocumentoRepository } from './MockDocumentoRepository'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'

const criar = (parcial: Partial<Parameters<typeof Documento.criar>[0]> = {}) =>
	Documento.criar({
		clienteId: CLIENTE_ID,
		negociacaoId: NEGOCIACAO_ID,
		tipo: TipoDocumento.RG_CPF,
		origem: OrigemDocumento.WHATSAPP,
		nomeArquivo: 'rg.pdf',
		contentType: 'application/pdf',
		tamanhoBytes: 1000,
		anexadoPor: CORRETOR_ID,
		tentativa: 1,
		...parcial,
	})

/**
 * O mesmo contrato rodado nas duas implementações — mesmo molde de
 * `shared/storage/DocumentoStorage.test.ts`. Sem isto o mock vira ficção: ele responderia
 * certo onde o Drizzle tropeça em `eq(coluna, null)`, e um usecase passaria no teste sem
 * nunca exercitar o caminho que o onboarding depende (`negociacaoId: null`).
 *
 * `preparar` é o que o Mock não precisa e o Drizzle precisa: truncar e semear de novo as
 * linhas de `cliente`, `usuario` e `negociacao` que as FKs de `documento` exigem.
 */
function contrato(nome: string, repositorio: () => DocumentoRepository, preparar?: () => Promise<void>) {
	describe(`DocumentoRepository · contrato · ${nome}`, () => {
		beforeEach(async () => {
			await preparar?.()
		})

		it('grava e devolve por id', async () => {
			const repo = repositorio()
			const documento = criar()
			await repo.save(documento)

			expect((await repo.findById(documento.id.value))?.nomeArquivo).toBe('rg.pdf')
		})

		it('a leitura devolve cópia — mexer nela não muda o que está guardado', async () => {
			const repo = repositorio()
			const documento = criar()
			documento.confirmarEnvio()
			await repo.save(documento)

			const lido = await repo.findById(documento.id.value)
			lido?.aprovar(CORRETOR_ID)

			expect((await repo.findById(documento.id.value))?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		})

		it('acha o vivo do tipo, e ignora o devolvido', async () => {
			const repo = repositorio()
			const devolvido = criar()
			devolvido.confirmarEnvio()
			devolvido.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(devolvido)

			expect(await repo.findVivoDoTipo(CLIENTE_ID, TipoDocumento.RG_CPF, NEGOCIACAO_ID)).toBeNull()

			const vivo = criar({ tentativa: 2 })
			await repo.save(vivo)

			expect((await repo.findVivoDoTipo(CLIENTE_ID, TipoDocumento.RG_CPF, NEGOCIACAO_ID))?.id.value).toBe(
				vivo.id.value,
			)
		})

		it('a última tentativa é 0 quando nunca houve documento do tipo', async () => {
			const repo = repositorio()
			expect(await repo.ultimaTentativa(CLIENTE_ID, TipoDocumento.FGTS, NEGOCIACAO_ID)).toBe(0)
		})

		it('a última tentativa conta os devolvidos — é o que o reenvio incrementa', async () => {
			const repo = repositorio()
			const primeiro = criar()
			primeiro.confirmarEnvio()
			primeiro.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(primeiro)

			expect(await repo.ultimaTentativa(CLIENTE_ID, TipoDocumento.RG_CPF, NEGOCIACAO_ID)).toBe(1)
		})

		it('o documento do onboarding não se confunde com o da negociação', async () => {
			const repo = repositorio()
			await repo.save(
				criar({ negociacaoId: null, tipo: TipoDocumento.CONTRACHEQUE, origem: OrigemDocumento.APP }),
			)

			expect(await repo.findVivoDoTipo(CLIENTE_ID, TipoDocumento.CONTRACHEQUE, NEGOCIACAO_ID)).toBeNull()
			expect(await repo.findVivoDoTipo(CLIENTE_ID, TipoDocumento.CONTRACHEQUE, null)).not.toBeNull()
		})
	})
}

contrato('Mock', () => new MockDocumentoRepository())

contrato(
	'Drizzle',
	() => new DrizzleDocumentoRepository(),
	async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
	},
)

afterAll(async () => {
	await truncar(TABELAS)
})
