import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoPersonalizadoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { MockUsuarioRepository } from '@equipe/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, CORRESPONDENTE_ID, eventosDe, truncar } from '@test/support'
import {
	ConfirmarAnexo,
	IniciarAnexo,
	IniciarAnexoPersonalizado,
	ListarDocumentosDoCliente,
	ObterDocumento,
	PedirDocumentoPersonalizado,
} from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const OUTRO_CORRESPONDENTE = '6a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const como = (id: string, papel: Papel) => ({ usuario: { id, email: `${id}@dw.com`, papel } })
const corretor = como(CORRETOR, Papel.CORRETOR)
const correspondente = como(CORRESPONDENTE_ID, Papel.CORRESPONDENTE)
const gerente = como(ADMIN_ID, Papel.GERENTE)

const PEDIDO = { nome: 'Declaração do empregador', descricao: 'Com o salário de setembro, assinada pelo RH' }
const ARQUIVO = { nomeArquivo: 'declaracao.pdf', contentType: 'application/pdf', tamanhoBytes: 120_000 }

/**
 * Task 89 (reunião de 08/10): o corretor ou o correspondente pede um documento fora da lista padrão
 * (nome e descrição), ou já o anexa. O arquivo segue a revisão e a correção dos outros.
 */
describe('documento personalizado', () => {
	let documentos: MockDocumentoRepository
	let vagas: MockDocumentoPersonalizadoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let negociacao: Negociacao

	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		documentos = new MockDocumentoRepository()
		vagas = new MockDocumentoPersonalizadoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		storage = new MockDocumentoStorage()
		acessos = new MockAcessoDocumentoRepository()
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
		negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE_ID,
		})
		await negociacoes.save(negociacao)
	})

	const pedir = (ctx: ReturnType<typeof como>, dados = PEDIDO, negociacaoId = negociacao.id.value) =>
		new PedirDocumentoPersonalizado(vagas, negociacoes, clientes).execute({ negociacaoId, ...dados }, ctx)

	const anexar = (
		ctx: ReturnType<typeof como>,
		vaga: { personalizadoId: string } | { nome: string; descricao: string },
		arquivo = ARQUIVO,
	) =>
		new IniciarAnexoPersonalizado(documentos, vagas, negociacoes, clientes, storage).execute(
			{ negociacaoId: negociacao.id.value, ...vaga, ...arquivo },
			ctx,
		)

	const confirmar = async (documentoId: string, ctx: ReturnType<typeof como>) => {
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(ARQUIVO.tamanhoBytes),
			contentType: ARQUIVO.contentType,
		})
		return new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id: documentoId }, ctx)
	}

	it('o correspondente pede: a vaga nasce sem arquivo, com nome, descrição e quem pediu', async () => {
		const { id } = await pedir(correspondente)

		const vaga = await vagas.findById(id)
		expect(vaga?.nome).toBe(PEDIDO.nome)
		expect(vaga?.descricao).toBe(PEDIDO.descricao)
		expect(vaga?.criadoPor.value).toBe(CORRESPONDENTE_ID)
		expect(vaga?.negociacaoId.value).toBe(negociacao.id.value)
		expect(await documentos.findVivoDaVaga(id)).toBeNull()
		expect((await eventosDe('pedir_documento_personalizado'))[0]).toMatchObject({
			entidade: 'documento_personalizado',
			entidadeId: id,
			clienteId: CLIENTE,
		})
	})

	it('o corretor e o Gerente também pedem', async () => {
		expect((await pedir(corretor)).id).toBeString()
		expect((await pedir(gerente)).id).toBeString()
	})

	it('quem não alcança a negociação não pede, e a resposta não confirma que ela existe', async () => {
		const outro = await tryCatchAsync(() => pedir(como(OUTRO_CORRETOR, Papel.CORRETOR)))
		const outroCorrespondente = await tryCatchAsync(() =>
			pedir(como(OUTRO_CORRESPONDENTE, Papel.CORRESPONDENTE)),
		)

		expect((outro.error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		expect((outroCorrespondente.error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('negociação encerrada não recebe pedido', async () => {
		negociacao.cancelar('cliente desistiu', 30)
		await negociacoes.save(negociacao)

		const { error } = await tryCatchAsync(() => pedir(correspondente))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	it('nome ou descrição em branco: 400 da validação, sem vaga', async () => {
		const semNome = await tryCatchAsync(() => pedir(corretor, { ...PEDIDO, nome: '   ' }))
		const semDescricao = await tryCatchAsync(() => pedir(corretor, { ...PEDIDO, descricao: '' }))

		expect(semNome.error).toBeDefined()
		expect(semDescricao.error).toBeDefined()
		expect(await vagas.findDoCliente(CLIENTE)).toHaveLength(0)
	})

	it('o corretor anexa o pedido: o arquivo é PERSONALIZADO, com o nome e a descrição da vaga', async () => {
		const { id } = await pedir(correspondente)
		const { documentoId, uploadUrl } = await anexar(corretor, { personalizadoId: id })

		const documento = await documentos.findById(documentoId)
		expect(uploadUrl).toContain(`documento/${documentoId}`)
		expect(documento?.tipo).toBe(TipoDocumento.PERSONALIZADO)
		expect(documento?.personalizado?.id.value).toBe(id)
		expect(documento?.personalizado?.nome).toBe(PEDIDO.nome)
		expect(documento?.situacao).toBe(SituacaoDocumento.ENVIANDO)

		expect((await confirmar(documentoId, corretor)).situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('anexar direto abre a vaga junto, e o correspondente também pode', async () => {
		const { documentoId, personalizadoId } = await anexar(correspondente, PEDIDO)

		expect((await vagas.findById(personalizadoId))?.criadoPor.value).toBe(CORRESPONDENTE_ID)
		expect((await documentos.findById(documentoId))?.personalizado?.id.value).toBe(personalizadoId)
		expect((await confirmar(documentoId, correspondente)).situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
	})

	it('dois personalizados na mesma negociação convivem: o índice do tipo não os pega', async () => {
		const primeiro = await anexar(corretor, PEDIDO)
		const segundo = await anexar(corretor, {
			nome: 'Certidão de casamento atualizada',
			descricao: 'Emitida há menos de 90 dias',
		})

		expect(primeiro.personalizadoId).not.toBe(segundo.personalizadoId)
		expect((await documentos.findDoCliente(CLIENTE)).filter(d => d.estaVivo)).toHaveLength(2)
	})

	it('a vaga com arquivo vivo recusa outro arquivo; o mesmo arquivo retoma', async () => {
		const { id } = await pedir(correspondente)
		const primeiro = await anexar(corretor, { personalizadoId: id })
		await confirmar(primeiro.documentoId, corretor)

		const retomada = await tryCatchAsync(() => anexar(corretor, { personalizadoId: id }))
		expect((retomada.error as BaseError).code).toBe('DOCUMENTO_JA_ANEXADO')
	})

	it('devolvido, o reenvio é a tentativa seguinte da mesma vaga', async () => {
		const { id } = await pedir(correspondente)
		const primeiro = await anexar(corretor, { personalizadoId: id })
		await confirmar(primeiro.documentoId, corretor)
		const devolvido = await documentos.findById(primeiro.documentoId)
		devolvido?.devolver(CORRESPONDENTE_ID, 'Ilegível')
		if (devolvido) await documentos.save(devolvido)

		const segundo = await anexar(corretor, { personalizadoId: id })
		expect((await documentos.findById(segundo.documentoId))?.tentativa).toBe(2)
	})

	it('vaga de outra negociação não serve', async () => {
		const outra = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE_ID,
		})
		await negociacoes.save(outra)
		const { id } = await pedir(correspondente, PEDIDO, outra.id.value)

		const { error } = await tryCatchAsync(() => anexar(corretor, { personalizadoId: id }))
		expect((error as BaseError).code).toBe('DOCUMENTO_PERSONALIZADO_NAO_ENCONTRADO')
	})

	it('o anexo comum continua recusando PERSONALIZADO: ele só entra pela vaga', async () => {
		const { error } = await tryCatchAsync(() =>
			new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
				{ negociacaoId: negociacao.id.value, tipo: TipoDocumento.PERSONALIZADO, ...ARQUIVO },
				corretor,
			),
		)
		expect((error as BaseError).code).toBe('TIPO_NAO_EXIGIDO')
	})

	it('o correspondente não confirma anexo de tipo da lista: ele só anexa personalizado', async () => {
		const { documentoId } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId: negociacao.id.value, tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, ...ARQUIVO },
			corretor,
		)

		const { error } = await tryCatchAsync(() => confirmar(documentoId, correspondente))
		expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
	})

	/**
	 * Codex na #222: o personalizado só se anexa na negociação viva, e a confirmação tem de conferir isso de
	 * novo. Sem isso, o envio aberto antes do encerramento entrava para revisão depois dele (o correspondente
	 * alcança o documento para sempre, e o corretor durante o prazo de acesso).
	 */
	it('a confirmação depois do encerramento recusa, mesmo com o envio aberto antes', async () => {
		const { documentoId } = await anexar(correspondente, PEDIDO)
		negociacao.cancelar('cliente desistiu', 30)
		await negociacoes.save(negociacao)

		for (const ctx of [correspondente, corretor]) {
			const { error } = await tryCatchAsync(() => confirmar(documentoId, ctx))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		}
		expect((await documentos.findById(documentoId))?.situacao).toBe(SituacaoDocumento.ENVIANDO)
	})

	describe('nas leituras', () => {
		const listar = (ctx: ReturnType<typeof como> = corretor) =>
			new ListarDocumentosDoCliente(
				documentos,
				negociacoes,
				clientes,
				acessos,
				new MockUsuarioRepository(),
				vagas,
				new MockPreAnaliseRepository(),
			).execute({ id: CLIENTE }, ctx)

		it('a B09 mostra o pedido pendente, sem arquivo, com nome, descrição e quando foi pedido', async () => {
			const { id } = await pedir(correspondente)

			const { personalizados, outros } = await listar()
			expect(personalizados).toEqual([
				expect.objectContaining({
					id,
					nome: PEDIDO.nome,
					descricao: PEDIDO.descricao,
					negociacaoId: negociacao.id.value,
					documento: null,
					acesso: null,
				}),
			])
			expect(personalizados[0]?.pedidoEm).toBeInstanceOf(Date)
			expect(outros).toHaveLength(0)
		})

		it('anexado, o arquivo aparece na vaga e não nos "outros"', async () => {
			const { documentoId, personalizadoId } = await anexar(corretor, PEDIDO)
			await confirmar(documentoId, corretor)

			const { personalizados, outros, levas } = await listar()
			expect(personalizados).toHaveLength(1)
			expect(personalizados[0]).toMatchObject({
				id: personalizadoId,
				documento: { id: documentoId, situacao: SituacaoDocumento.AGUARDANDO_REVISAO },
				acesso: { alcanca: true },
			})
			expect(outros).toHaveLength(0)
			expect(levas.flatMap(l => l.itens).some(i => i.documento?.id === documentoId)).toBe(false)
		})

		it('devolvido sem reenvio, a vaga mostra a devolução para corrigir', async () => {
			const { documentoId, personalizadoId } = await anexar(corretor, PEDIDO)
			await confirmar(documentoId, corretor)
			const devolvido = await documentos.findById(documentoId)
			devolvido?.devolver(CORRESPONDENTE_ID, 'Sem a assinatura do RH')
			if (devolvido) await documentos.save(devolvido)

			const { personalizados } = await listar()
			expect(personalizados[0]).toMatchObject({
				id: personalizadoId,
				documento: { situacao: SituacaoDocumento.DEVOLVIDO, motivoDevolucao: 'Sem a assinatura do RH' },
			})
		})

		/** Task 97: a B09 e a D05 oferecem "Cancelar pedido" a quem pediu e ao Gerente, só sem arquivo nenhum. */
		it('"Cancelar pedido" para quem pediu e para o Gerente, enquanto nenhum documento aponta para a vaga', async () => {
			const { id } = await pedir(corretor)
			const doCorrespondente = await pedir(correspondente)

			expect((await listar(corretor)).personalizados[0]?.podeCancelar).toBe(true)
			expect((await listar(gerente)).personalizados[0]?.podeCancelar).toBe(true)
			// o pedido de outra pessoa: o corretor vê, mas não cancela
			const outro = (await listar(corretor)).personalizados.find(v => v.id === doCorrespondente.id)
			expect(outro?.podeCancelar).toBe(false)

			// um envio que ainda não terminou já prende a vaga: a FK não deixaria apagá-la
			await anexar(corretor, { personalizadoId: id })
			expect((await listar(corretor)).personalizados[0]?.podeCancelar).toBe(false)
		})

		it('o pedido pendente de uma negociação encerrada sai: não há mais onde anexar', async () => {
			await pedir(correspondente)
			negociacao.cancelar('cliente desistiu', 30)
			await negociacoes.save(negociacao)

			expect((await listar()).personalizados).toHaveLength(0)
		})

		it('a C03 escreve o nome e a descrição do personalizado', async () => {
			const { documentoId } = await anexar(corretor, PEDIDO)
			await confirmar(documentoId, corretor)

			const lido = await new ObterDocumento(
				documentos,
				negociacoes,
				clientes,
				new MockEventoDocumentoRepository(),
				acessos,
				new MockPreAnaliseRepository(),
			).execute({ id: documentoId }, correspondente)
			expect(lido.personalizado).toMatchObject({ nome: PEDIDO.nome, descricao: PEDIDO.descricao })
		})
	})
})
