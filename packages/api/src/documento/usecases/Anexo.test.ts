import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { MockAcessoDocumentoRepository, MockDocumentoRepository } from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { ConfirmarAnexo, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const intruso = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

const entrada = (tipo = TipoDocumento.COMPROVANTE_RESIDENCIA) => ({
	tipo,
	nomeArquivo: 'comprovante de residência (março).pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_400_000,
})

describe('anexo de documento', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let negociacaoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria', 'regra_operacional'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		storage = new MockDocumentoStorage()
		acessos = new MockAcessoDocumentoRepository()

		/** `restore`, e não `create`, porque o cliente precisa nascer com o id fixo `CLIENTE`. */
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: CORRETOR,
			}),
		)

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	const iniciar = (ctx = corretor, tipo?: TipoDocumento) =>
		new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(tipo) },
			ctx,
		)

	const confirmar = (id: string, ctx = corretor) =>
		new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id }, ctx)

	it('devolve a URL de envio e deixa o documento ENVIANDO', async () => {
		const { documentoId, uploadUrl } = await iniciar()

		expect(uploadUrl).toContain('/upload/')
		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	/** A chave é o id, não o nome: `março.pdf` volta como `InvalidKey` do Supabase. */
	it('assina pela chave do documento, não pelo nome do arquivo', async () => {
		const { documentoId, uploadUrl } = await iniciar()

		expect(uploadUrl).toContain(`documento/${documentoId}`)
		expect(uploadUrl).not.toContain('março')
	})

	it('confirmar abre para revisão', async () => {
		const { documentoId } = await iniciar()
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		const { situacao } = await confirmar(documentoId)

		expect(situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('iniciar, retomar e confirmar deixam evento no cliente do documento', async () => {
		const { documentoId } = await iniciar()
		await iniciar()
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await confirmar(documentoId)

		expect((await eventosDe('iniciar_anexo')).map(e => e.dados)).toEqual([
			expect.objectContaining({ retomada: false }),
			expect.objectContaining({ retomada: true }),
		])
		expect((await eventosDe('confirmar_anexo'))[0]).toMatchObject({
			entidadeId: documentoId,
			dados: { situacao: SituacaoDocumento.AGUARDANDO_REVISAO },
		})
	})

	it('confirmar sem o arquivo no storage responde DOCUMENTO_NAO_ENVIADO', async () => {
		const { documentoId } = await iniciar()
		const documento = await documentos.findById(documentoId)
		storage.enviados.delete(documento?.chave ?? '')

		const { error } = await tryCatchAsync(() => confirmar(documentoId))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENVIADO')
	})

	it('retoma o mesmo upload abandonado sem criar outra tentativa', async () => {
		const primeiro = await iniciar()
		const segundo = await iniciar()
		expect(segundo.documentoId).toBe(primeiro.documentoId)
		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(1)
	})

	/**
	 * Review do Codex na #103: um envio que não terminou (preso em ENVIANDO) não pode impedir o
	 * corretor de anexar outro arquivo — sem isso o B08 manda anexar e a B09 não consegue.
	 */
	it('outro arquivo do mesmo tipo abandona o envio preso e segue com o novo', async () => {
		const preso = await iniciar()
		const handler = new IniciarAnexo(documentos, negociacoes, clientes, storage)

		const novo = await handler.execute(
			{ ...entrada(), negociacaoId, nomeArquivo: 'comprovante novo.pdf', tamanhoBytes: 900_000 },
			corretor,
		)

		expect(novo.documentoId).not.toBe(preso.documentoId)
		expect((await documentos.findById(preso.documentoId))?.situacao).toBe(SituacaoDocumento.ABANDONADO)
		expect((await documentos.findById(novo.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	it('uma falha ao assinar não bloqueia uma nova tentativa do mesmo pedido', async () => {
		const assinar = storage.signedUploadUrl.bind(storage)
		storage.signedUploadUrl = async () => {
			throw new Error('storage indisponível')
		}
		expect((await erroDe(iniciar())).message).toContain('storage indisponível')
		const [pendente] = await documentos.findDoCliente(CLIENTE)
		storage.signedUploadUrl = assinar
		const retomado = await iniciar()
		expect(pendente?.id.value).toBe(retomado.documentoId)
		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(1)
	})

	it('a confirmação rejeita metadados reais diferentes do pedido', async () => {
		const { documentoId } = await iniciar()
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'image/heic',
		})
		expect(await erroDe(confirmar(documentoId))).toMatchObject({
			code: 'ARQUIVO_DO_DOCUMENTO_INVALIDO',
		})
		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	it('recusa MIME não carimbável e arquivo acima de 10 MiB antes de gravar', async () => {
		const handler = new IniciarAnexo(documentos, negociacoes, clientes, storage)
		for (const invalido of [
			{ contentType: 'image/heic' },
			{ contentType: 'text/html' },
			{ tamanhoBytes: 10 * 1024 * 1024 + 1 },
		]) {
			expect(
				await erroDe(handler.execute({ negociacaoId, ...entrada(), ...invalido }, corretor)),
			).toBeInstanceOf(Error)
		}
		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(0)
	})

	/** Spec `2026-09-24-limite-de-arquivo-editavel-design.md`: o limite é o salvo na G05. */
	it('com 5 MB salvos na G05, 6 MB é recusado dizendo o limite, e 4 MB passa', async () => {
		await db.insert(regraOperacional).values({ tamanhoMaximoMb: 5 })
		const handler = new IniciarAnexo(documentos, negociacoes, clientes, storage)
		const MB = 1024 * 1024

		expect(
			await erroDe(handler.execute({ negociacaoId, ...entrada(), tamanhoBytes: 6 * MB }, corretor)),
		).toMatchObject({
			code: 'ARQUIVO_ACIMA_DO_LIMITE',
			details: { limiteMb: 5 },
		})
		expect(await documentos.findDoCliente(CLIENTE)).toHaveLength(0)

		const { documentoId } = await handler.execute(
			{ negociacaoId, ...entrada(), tamanhoBytes: 4 * MB },
			corretor,
		)
		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	/**
	 * Quem já terminou o upload dentro do limite não é reprovado se o limite baixar antes de confirmar.
	 * O upload feito depois de o limite baixar o bucket já recusa — a garantia é só para o que subiu.
	 */
	it('upload terminado dentro do limite continua confirmável depois de o limite baixar', async () => {
		const MB = 1024 * 1024
		const { documentoId } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(), tamanhoBytes: 8 * MB },
			corretor,
		)
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(8 * MB),
			contentType: 'application/pdf',
		})
		await db.insert(regraOperacional).values({ tamanhoMaximoMb: 5 })

		await confirmar(documentoId)

		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('corretor de outra negociação não anexa', async () => {
		const { error } = await tryCatchAsync(() => iniciar(intruso))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	/** Alterações de 01/10: o Gerente anexa, mas só em negociação viva (review da #201). */
	describe('o Gerente', () => {
		const encerradaHaCincoDias = async () => {
			const cincoDiasAtras = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000)
			const encerrada = Negociacao.restore({
				id: '7a3e9b82-5d1f-4c94-8b13-8e2f7a5d9c41',
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: null,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: cincoDiasAtras,
				// dentro do prazo de 30 dias do corretor
				acessoCorretorAte: new Date(cincoDiasAtras.getTime() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: null,
			})
			await negociacoes.save(encerrada)
			return encerrada.id.value
		}

		it('anexa e confirma em negociação viva de qualquer carteira', async () => {
			const { documentoId } = await iniciar(gerente)
			storage.enviados.set(`documento/${documentoId}`, {
				bytes: new Uint8Array(1_400_000),
				contentType: 'application/pdf',
			})

			expect((await confirmar(documentoId, gerente)).situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
		})

		it('não anexa em negociação encerrada, nem dentro do prazo de acesso do corretor', async () => {
			const encerrada = await encerradaHaCincoDias()
			const { error } = await tryCatchAsync(() =>
				new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
					{ negociacaoId: encerrada, ...entrada() },
					gerente,
				),
			)
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})

		it('não confirma o envio do corretor numa negociação encerrada', async () => {
			const encerrada = await encerradaHaCincoDias()
			const { documentoId } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
				{ negociacaoId: encerrada, ...entrada() },
				corretor,
			)
			storage.enviados.set(`documento/${documentoId}`, {
				bytes: new Uint8Array(1_400_000),
				contentType: 'application/pdf',
			})

			const { error } = await tryCatchAsync(() => confirmar(documentoId, gerente))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})
	})

	it('recusa tipo que a regra das levas não pede', async () => {
		const { error } = await tryCatchAsync(() => iniciar(corretor, TipoDocumento.IMPOSTO_RENDA))
		expect((error as BaseError).code).toBe('TIPO_NAO_EXIGIDO')
	})

	it('aceita a carteira de trabalho, que é "quando aplicável"', async () => {
		const { documentoId } = await iniciar(corretor, TipoDocumento.CARTEIRA_TRABALHO)
		expect((await documentos.findById(documentoId))?.tipo).toBe(TipoDocumento.CARTEIRA_TRABALHO)
	})

	/** Saíram das levas na reunião da noite de 29/09 (task 57): aparecem, não contam, e ainda se anexam. */
	for (const tipo of [
		TipoDocumento.FGTS,
		TipoDocumento.CERTIDAO_NASCIMENTO,
		TipoDocumento.CERTIDAO_ESTADO_CIVIL,
	]) {
		it(`aceita ${tipo}, que saiu das levas e continua opcional`, async () => {
			const { documentoId } = await iniciar(corretor, tipo)
			expect((await documentos.findById(documentoId))?.tipo).toBe(tipo)
		})
	}

	/** A primeira leva de renda formal pede dois contracheques (spec 2026-09-28). */
	it('anexa dois contracheques na mesma negociação e recusa o terceiro', async () => {
		const primeiro = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)
		storage.enviados.set(`documento/${primeiro.documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await confirmar(primeiro.documentoId)
		const segundo = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)
		expect(segundo.documentoId).not.toBe(primeiro.documentoId)
		storage.enviados.set(`documento/${segundo.documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await confirmar(segundo.documentoId)

		const { error } = await tryCatchAsync(() => iniciar(corretor, TipoDocumento.CONTRACHEQUE))
		expect((error as BaseError).code).toBe('DOCUMENTO_JA_ANEXADO')
	})

	/**
	 * Anexo B, item 5: o segundo contracheque falhou no envio e ficou ENVIANDO. Anexar outro arquivo
	 * dava DOCUMENTO_JA_ANEXADO até a rotina de recolhimento passar.
	 */
	it('com as duas vagas ocupadas por um envio preso, outro arquivo abandona o preso e segue', async () => {
		const primeiro = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)
		storage.enviados.set(`documento/${primeiro.documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await confirmar(primeiro.documentoId)
		const preso = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)

		const outro = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.CONTRACHEQUE), nomeArquivo: 'outro.pdf' },
			corretor,
		)

		expect(outro.documentoId).not.toBe(preso.documentoId)
		expect((await documentos.findById(preso.documentoId))?.situacao).toBe(SituacaoDocumento.ABANDONADO)
		expect((await documentos.findById(primeiro.documentoId))?.situacao).toBe(
			SituacaoDocumento.AGUARDANDO_REVISAO,
		)
	})

	/**
	 * Review da #133: as duas vagas em envio (duas abas) e um terceiro arquivo. Liberar uma vaga
	 * basta; abandonar as duas matava um envio que ainda podia terminar e falharia no confirmar.
	 * Sai só o mais antigo, auditado.
	 */
	it('com as duas vagas em envio, um terceiro arquivo abandona só o envio mais antigo', async () => {
		const anexar = (nomeArquivo: string) =>
			new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
				{ negociacaoId, ...entrada(TipoDocumento.CONTRACHEQUE), nomeArquivo },
				corretor,
			)
		const antigo = await anexar('janeiro.pdf')
		const recente = await anexar('fevereiro.pdf')

		const terceiro = await anexar('março.pdf')

		expect((await documentos.findById(antigo.documentoId))?.situacao).toBe(SituacaoDocumento.ABANDONADO)
		expect((await documentos.findById(recente.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
		expect((await documentos.findById(terceiro.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
		const abandonos = (await eventosDe('iniciar_anexo')).filter(
			e => (e.dados as { situacao?: string }).situacao === SituacaoDocumento.ABANDONADO,
		)
		expect(abandonos.map(e => e.entidadeId)).toEqual([antigo.documentoId])
	})

	it('com uma vaga livre, dois envios de arquivos diferentes seguem juntos', async () => {
		const primeiro = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)
		await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.CONTRACHEQUE), nomeArquivo: 'outro.pdf' },
			corretor,
		)

		expect((await documentos.findById(primeiro.documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	it('o contracheque em envio com o mesmo arquivo é retomado, não vira outro', async () => {
		const primeiro = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)
		const retomado = await iniciar(corretor, TipoDocumento.CONTRACHEQUE)
		expect(retomado.documentoId).toBe(primeiro.documentoId)
	})

	/**
	 * Falha fechado, de propósito: anexar não tem o "Pedir ao admin" que a tela B09 oferece
	 * para documento já enviado, então `PRAZO_EXPIRADO` some dentro do mesmo
	 * `DOCUMENTO_NAO_ENCONTRADO` que `FORA_DE_ESCOPO` já usa — sem vazar a diferença.
	 */
	it('negociação encerrada há muito mais que o prazo de acesso: DOCUMENTO_NAO_ENCONTRADO, não "prazo expirado"', async () => {
		const noventaDiasAtras = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000)
		const negociacaoAntiga = Negociacao.restore({
			id: '6e2f8a71-4c9d-4b83-9a02-7d1e6f4c8b30',
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: null,
			etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
			encerradaEm: noventaDiasAtras,
			// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
			acessoCorretorAte: new Date(noventaDiasAtras.getTime() + 30 * 24 * 60 * 60 * 1000),
			motivoEncerramento: null,
		})
		await negociacoes.save(negociacaoAntiga)

		const { error } = await tryCatchAsync(() =>
			new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
				{ negociacaoId: negociacaoAntiga.id.value, ...entrada() },
				corretor,
			),
		)

		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('o reenvio depois da devolução nasce na tentativa 2', async () => {
		const { documentoId } = await iniciar()
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1_400_000),
			contentType: 'application/pdf',
		})
		await confirmar(documentoId)
		const primeiro = await documentos.findById(documentoId)
		primeiro?.devolver(CORRETOR, 'ilegível')
		if (primeiro) await documentos.save(primeiro)

		const { documentoId: segundo } = await iniciar()
		expect((await documentos.findById(segundo))?.tentativa).toBe(2)
	})
})
