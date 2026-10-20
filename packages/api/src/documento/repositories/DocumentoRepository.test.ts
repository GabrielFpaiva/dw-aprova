import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import {
	CLIENTE_ID,
	CORRETOR_ID,
	NEGOCIACAO_ID,
	PAGINA_INTEIRA,
	semearCliente,
	semearCorretores,
	semearNegociacao,
	semearUnidade,
	TABELAS,
	truncar,
} from '@test/support'
import type { DocumentoRepository, RecorteDeDocumentos } from './DocumentoRepository'
import { DrizzleDocumentoRepository } from './DrizzleDocumentoRepository'
import { MockDocumentoRepository } from './MockDocumentoRepository'

const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const OUTRO_CLIENTE = '6d1e9f42-8a3b-4c75-9e20-5b7a3d1f8c46'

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

		it('a fila de revisão recorta pela negociação e, sem negociação, pelo cliente', async () => {
			const repo = repositorio()
			const onboarding = (clienteId: string) =>
				criar({
					clienteId,
					negociacaoId: null,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.APP,
					anexadoPor: null,
				})
			const daNegociacao = criar()
			const doCliente = onboarding(CLIENTE_ID)
			const deOutroCliente = onboarding(OUTRO_CLIENTE)
			for (const documento of [daNegociacao, doCliente, deOutroCliente]) {
				documento.confirmarEnvio()
				await repo.save(documento)
			}

			const fila = async (recorte?: RecorteDeDocumentos) =>
				(
					await repo.findPorSituacao(
						[SituacaoDocumento.AGUARDANDO_REVISAO],
						PAGINA_INTEIRA,
						undefined,
						recorte,
					)
				)
					.map(d => d.id.value)
					.sort()

			expect(await fila({ negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [CLIENTE_ID] })).toEqual(
				[daNegociacao.id.value, doCliente.id.value].sort(),
			)
			expect(await fila({ negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [] })).toEqual([
				daNegociacao.id.value,
			])
			// O cliente na lista não traz o documento da negociação dele: esse ramo é só do onboarding.
			expect(await fila({ negociacaoIds: [], clienteIdsDoOnboarding: [CLIENTE_ID] })).toEqual([
				doCliente.id.value,
			])
			expect(await fila({ negociacaoIds: [], clienteIdsDoOnboarding: [] })).toEqual([])
			expect(await fila()).toHaveLength(3)
		})

		it('a fila de correções larga o devolvido que já foi reanexado', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [] }
			const devolvido = criar()
			devolvido.confirmarEnvio()
			devolvido.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(devolvido)

			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				devolvido.id.value,
			])

			// Upload começado não fecha: o arquivo ainda não chegou.
			const enviando = criar({ tentativa: 2 })
			await repo.save(enviando)
			expect(await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).toHaveLength(1)

			enviando.confirmarEnvio()
			await repo.save(enviando)
			expect(await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).toEqual([])
		})

		/**
		 * O corretor só anexa pela negociação (`IniciarAnexo`), então a correção do documento do
		 * onboarding volta em outro par. É por isso que "chegou depois" compara cliente e tipo, não o par.
		 */
		it('o devolvido do onboarding entra pelo cliente e fecha com o reenvio na negociação', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [CLIENTE_ID] }
			const doOnboarding = criar({ negociacaoId: null, origem: OrigemDocumento.APP, anexadoPor: null })
			doOnboarding.confirmarEnvio()
			doOnboarding.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(doOnboarding)

			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				doOnboarding.id.value,
			])
			expect(
				await repo.findDevolvidosEmAberto(
					{ negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [] },
					PAGINA_INTEIRA,
				),
			).toEqual([])

			const reenvio = criar()
			reenvio.confirmarEnvio()
			await repo.save(reenvio)
			expect(await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).toEqual([])
		})

		/**
		 * O onboarding pede mais de um contracheque (dois desde a task 29, frente 2; eram quatro): os que
		 * vieram depois do devolvido não são reenvio dele. Só documento com negociação fecha.
		 */
		it('quatro contracheques do onboarding com o primeiro devolvido: a devolução fica aberta', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [], clienteIdsDoOnboarding: [CLIENTE_ID] }
			const contracheque = () =>
				criar({
					negociacaoId: null,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.APP,
					anexadoPor: null,
				})
			// a leva inteira enviada antes da revisão; só o envio do app depois da devolução a fecharia (task 29, frente 4)
			const primeiro = contracheque()
			primeiro.confirmarEnvio()
			await repo.save(primeiro)
			for (let i = 0; i < 3; i++) {
				const outro = contracheque()
				outro.confirmarEnvio()
				await repo.save(outro)
			}
			await Bun.sleep(5)
			primeiro.devolver(CORRETOR_ID, 'ilegível')
			await repo.save(primeiro)

			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				primeiro.id.value,
			])
		})

		/**
		 * Review do Codex no #69: conta o momento da devolução (`revisado_em`), não a criação do
		 * devolvido. O anexo que chegou antes de o correspondente devolver não corrige aquela devolução.
		 */
		it('anexo na negociação antes da devolução não a fecha', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [CLIENTE_ID] }
			const doOnboarding = criar({ negociacaoId: null, origem: OrigemDocumento.APP, anexadoPor: null })
			doOnboarding.confirmarEnvio()
			await repo.save(doOnboarding)

			const antes = criar()
			antes.confirmarEnvio()
			await repo.save(antes)
			await Bun.sleep(5)

			const lido = await repo.findById(doOnboarding.id.value)
			lido?.devolver(CORRETOR_ID, 'ilegível')
			if (lido) await repo.save(lido)
			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				doOnboarding.id.value,
			])
			// "Depois da devolução, fecha" é o teste do reenvio acima; aqui o índice de vivos do par da
			// negociação recusaria um segundo anexo enquanto o `antes` está em revisão.
		})

		it('duas devoluções e um reenvio: fecha só a mais antiga', async () => {
			const repo = repositorio()
			const recorte = { negociacaoIds: [NEGOCIACAO_ID], clienteIdsDoOnboarding: [CLIENTE_ID] }
			const doOnboarding = () => {
				const d = criar({
					negociacaoId: null,
					tipo: TipoDocumento.CONTRACHEQUE,
					origem: OrigemDocumento.APP,
					anexadoPor: null,
				})
				d.confirmarEnvio()
				return d
			}
			// Um instante entre cada um: no mesmo milissegundo, a ordem cairia no desempate pelo id, que é
			// aleatório, e "a mais antiga" mudaria de uma execução para outra.
			const primeira = doOnboarding()
			await repo.save(primeira)
			await Bun.sleep(5)
			const segunda = doOnboarding()
			await repo.save(segunda)
			await Bun.sleep(5)
			// as duas devolvidas na mesma revisão, depois de enviadas (task 29, frente 4: o envio do app depois da
			// devolução é reenvio dela)
			for (const d of [primeira, segunda]) {
				d.devolver(CORRETOR_ID, 'ilegível')
				await repo.save(d)
			}
			await Bun.sleep(5)
			const reenvio = criar({ tipo: TipoDocumento.CONTRACHEQUE })
			reenvio.confirmarEnvio()
			await repo.save(reenvio)

			expect((await repo.findDevolvidosEmAberto(recorte, PAGINA_INTEIRA)).map(d => d.id.value)).toEqual([
				segunda.id.value,
			])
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
		await semearCliente(OUTRO_CLIENTE, '15350946056')
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
	},
)

/**
 * O índice `documento_tipo_vivo_unico` barra o duplo clique no anexar: um vivo por tipo por
 * negociação. O contracheque ficou de fora (spec 2026-09-28): a primeira leva pede dois, e o limite
 * de dois é do `IniciarAnexo`, sob a trava da negociação.
 */
describe('índice de documento vivo por tipo · Postgres', () => {
	beforeEach(async () => {
		await truncar(TABELAS)
		await semearCorretores()
		await semearCliente()
		await semearUnidade(UNIDADE)
		await semearNegociacao(UNIDADE)
	})

	it('aceita dois contracheques vivos na mesma negociação', async () => {
		const repo = new DrizzleDocumentoRepository()
		await repo.save(criar({ tipo: TipoDocumento.CONTRACHEQUE }))
		await repo.save(criar({ tipo: TipoDocumento.CONTRACHEQUE, tentativa: 2 }))

		expect(
			(await repo.findDoCliente(CLIENTE_ID)).filter(d => d.tipo === TipoDocumento.CONTRACHEQUE),
		).toHaveLength(2)
	})

	it('continua recusando dois RG vivos na mesma negociação', async () => {
		const repo = new DrizzleDocumentoRepository()
		await repo.save(criar())
		const { error } = await tryCatchAsync(() => repo.save(criar({ tentativa: 2 })))

		expect(ehViolacaoDeUnicidade(error, CONSTRAINT.DOCUMENTO_TIPO_VIVO_UNICO)).toBe(true)
	})
})

afterAll(async () => {
	await truncar(TABELAS)
})
