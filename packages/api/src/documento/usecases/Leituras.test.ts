import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { AcaoDocumento, OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { db } from '@shared/db/drizzle'
import { regraOperacional } from '@shared/db/drizzle/schema'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import {
	AprovarDocumento,
	ConfirmarAnexo,
	DevolverDocumento,
	IniciarAnexo,
	ListarDevolvidosDoCorretor,
	ListarDocumentosDoCliente,
	ListarParaRevisao,
	ObterDocumento,
} from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const OUTRO_CLIENTE = '7e2a4c81-3f5d-4b96-8c02-1a7e5f3d9b64'
const UNIDADE_2 = '2b6d8a13-5c9e-4f27-8a41-3d6b9c2e5f80'
const INTERESSE_2 = '8c3e5a92-4d7f-4b16-9e38-2c5a8f1d3e64'
const NEGOCIACAO_ANTIGA_ID = '6e2f8a71-4c9d-4b83-9a02-7d1e6f4c8b30'
const OUTRO_CORRESPONDENTE = '5f8a2b61-9d3c-4e7a-8b15-6c2d4e9f1a37'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
const outroCorrespondente = {
	usuario: { id: OUTRO_CORRESPONDENTE, email: 'outro-correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Hub sem admin: o Dono vê, não opera (decisão 11). */
const dono = { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }

const entrada = (tipo: TipoDocumento) => ({
	tipo,
	nomeArquivo: 'comprovante.pdf',
	contentType: 'application/pdf',
	tamanhoBytes: 1_000,
})

describe('as leituras — B09, fila de revisão e fila de correções', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let eventos: MockEventoDocumentoRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let negociacaoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		eventos = new MockEventoDocumentoRepository()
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

		const negociacao = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: UNIDADE,
			corretorId: CORRETOR,
			interesseId: INTERESSE,
			correspondenteId: CORRESPONDENTE,
		})
		await negociacoes.save(negociacao)
		negociacaoId = negociacao.id.value
	})

	/** Anexa e confirma pelo caminho normal — o mesmo par que `Anexo.test.ts` usa. */
	const anexarEConfirmar = async (tipo: TipoDocumento, negId = negociacaoId, ctx = corretor) => {
		const { documentoId } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId: negId, ...entrada(tipo) },
			ctx,
		)
		storage.enviados.set(`documento/${documentoId}`, {
			bytes: new Uint8Array(1000),
			contentType: 'application/pdf',
		})
		await new ConfirmarAnexo(documentos, negociacoes, clientes, storage, acessos).execute(
			{ id: documentoId },
			ctx,
		)
		return documentoId
	}

	const aprovar = (id: string, ctx = correspondente) =>
		new AprovarDocumento(documentos, negociacoes, clientes, acessos).execute({ id }, ctx)

	const devolver = (id: string, motivo: string, ctx = correspondente) =>
		new DevolverDocumento(documentos, negociacoes, clientes, acessos).execute({ id, motivo }, ctx)

	const listarDoCliente = (ctx = corretor, clienteId = CLIENTE) =>
		new ListarDocumentosDoCliente(documentos, negociacoes, clientes, acessos).execute({ id: clienteId }, ctx)

	const obter = (id: string, ctx = correspondente) =>
		new ObterDocumento(documentos, negociacoes, clientes, eventos, acessos).execute({ id }, ctx)

	const listarParaRevisao = (ctx = correspondente) =>
		new ListarParaRevisao(documentos, negociacoes).execute({}, ctx)

	const listarDevolvidos = (ctx = corretor) =>
		new ListarDevolvidosDoCorretor(documentos, negociacoes).execute({}, ctx)

	/**
	 * O documento que o cliente mandou pelo app antes de haver negociação: `negociacaoId` nulo, sem
	 * quem anexou. Direto no repositório, porque `EnviarDocumentoDoOnboarding` pede a jornada.
	 */
	const doOnboarding = async (tipo = TipoDocumento.RG_CPF) => {
		const documento = Documento.criar({
			clienteId: CLIENTE,
			negociacaoId: null,
			tipo,
			origem: OrigemDocumento.APP,
			nomeArquivo: 'rg.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1_000,
			anexadoPor: null,
			tentativa: 1,
		})
		documento.confirmarEnvio()
		await documentos.save(documento)
		return documento.id.value
	}

	const encerrarANegociacao = async () => {
		const negociacao = await negociacoes.findById(negociacaoId)
		negociacao?.cancelar('cliente desistiu', 30)
		if (negociacao) await negociacoes.save(negociacao)
	}

	it('filtra o correspondente antes da paginação', async () => {
		const proprio = await anexarEConfirmar(TipoDocumento.RG_CPF)
		const outra = Negociacao.criar({
			clienteId: OUTRO_CLIENTE,
			unidadeId: UNIDADE_2,
			corretorId: CORRETOR,
			interesseId: INTERESSE_2,
			correspondenteId: OUTRO_CORRETOR,
		})
		await negociacoes.save(outra)
		const alheio = await anexarEConfirmar(TipoDocumento.COMPROVANTE_RENDA, outra.id.value)
		const handler = new ListarParaRevisao(documentos, negociacoes)
		const fila = await handler.execute({ limite: 1, offset: 0 }, correspondente)
		expect(fila.documentos.map(d => d.id)).toEqual([proprio])
		const inteira = await handler.execute({}, correspondente)
		expect(inteira.documentos.map(d => d.id)).not.toContain(alheio)
	})

	/** Revisão de documento é do correspondente (spec do Hub sem admin, "Documento"). */
	it('o Dono não revisa documento, nem vê a fila', async () => {
		const handler = new ListarParaRevisao(documentos, negociacoes)
		const { error } = await tryCatchAsync(() =>
			handler.execute({}, { usuario: { id: ADMIN_ID, email: 'dono@dw.com', papel: Papel.DONO } }),
		)
		expect((error as BaseError).code).toBe('NAO_AUTORIZADO')
	})

	describe('ListarDocumentosDoCliente — B09', () => {
		/** Cliente só com documentos do onboarding: a B09 precisa saber onde anexar a correção. */
		it('traz a negociação ativa do cliente, e nula depois de encerrada', async () => {
			expect((await listarDoCliente(corretor)).negociacaoAtivaId).toBe(negociacaoId)

			await encerrarANegociacao()

			expect((await listarDoCliente(corretor)).negociacaoAtivaId).toBeNull()
		})

		/** O WhatsApp do cabeçalho da B09: o telefone completo, para quem passou no gate do cliente. */
		it('traz o telefone do cliente', async () => {
			expect((await listarDoCliente(corretor)).telefone).toBeNull()

			await clientes.save(
				Cliente.restore({
					id: CLIENTE,
					cpf: '52998224725',
					nome: null,
					email: null,
					telefone: '83999994821',
					corretorId: CORRETOR,
				}),
			)

			expect((await listarDoCliente(corretor)).telefone).toBe('83999994821')
		})

		it('a B09 devolve o motivo do acesso por documento, não um booleano', async () => {
			await anexarEConfirmar(TipoDocumento.RG_CPF)

			const { itens } = await listarDoCliente(corretor)
			const rg = itens.find(i => i.tipo === TipoDocumento.RG_CPF)

			expect(rg?.acesso).toEqual({ alcanca: true, porque: 'NEGOCIACAO_ABERTA' })
		})

		/** Hub sem admin: o Dono lista os documentos de qualquer cliente (decisão 11). */
		it('o Dono lista os documentos do cliente, com o motivo de acesso DONO', async () => {
			await anexarEConfirmar(TipoDocumento.RG_CPF)

			const { itens } = await listarDoCliente(dono)
			const rg = itens.find(i => i.tipo === TipoDocumento.RG_CPF)

			expect(rg?.acesso).toEqual({ alcanca: true, porque: 'DONO' })
		})

		it('tipo exigido sem documento aparece com documento nulo e sem motivo de acesso', async () => {
			const { itens } = await listarDoCliente(corretor)
			const extrato = itens.find(i => i.tipo === TipoDocumento.EXTRATO_BANCARIO)

			expect(extrato?.documento).toBeNull()
			expect(extrato?.acesso).toBeNull()
		})

		it('conta os aprovados entre os exigidos', async () => {
			const rg = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await aprovar(rg)
			await anexarEConfirmar(TipoDocumento.COMPROVANTE_RENDA)

			const { aprovados, exigidos } = await listarDoCliente(corretor)

			expect(aprovados).toBe(1)
			expect(exigidos).toBe(9)
		})

		/** A B09 escreve "até N MB" com o limite da G05 que vale agora; sem linha, os 10 do pen. */
		it('devolve o tamanho máximo por arquivo que vale agora', async () => {
			await truncar(['regra_operacional'])
			expect((await listarDoCliente(corretor)).limiteDeArquivoMb).toBe(10)

			await db.insert(regraOperacional).values({ tamanhoMaximoMb: 15 })
			expect((await listarDoCliente(corretor)).limiteDeArquivoMb).toBe(15)
			await truncar(['regra_operacional'])
		})

		/**
		 * Nota 2 do brief: a tela precisa da diferença entre "acesso expirou, dá pra pedir ao
		 * Dono" e "você não tem nada a ver com este cliente". Um documento de negociação
		 * antiga do mesmo corretor cai no primeiro caso; um documento de negociação de outro
		 * corretor cai no segundo — e os dois continuam na lista, sem colapsar num booleano.
		 */
		it('distingue prazo expirado de fora de escopo, sem colapsar num booleano', async () => {
			const noventaDiasAtras = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
			const negociacaoAntiga = Negociacao.restore({
				id: NEGOCIACAO_ANTIGA_ID,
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

			const documentoExpirado = Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: negociacaoAntiga.id.value,
				tipo: TipoDocumento.CERTIDAO_NASCIMENTO,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'certidao.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1_000,
				anexadoPor: CORRETOR,
				tentativa: 1,
			})
			documentoExpirado.confirmarEnvio()
			await documentos.save(documentoExpirado)

			const negociacaoDeOutro = Negociacao.criar({
				clienteId: CLIENTE,
				unidadeId: UNIDADE_2,
				corretorId: OUTRO_CORRETOR,
				interesseId: INTERESSE_2,
				correspondenteId: CORRESPONDENTE,
			})
			await negociacoes.save(negociacaoDeOutro)

			const documentoAlheio = Documento.criar({
				clienteId: CLIENTE,
				negociacaoId: negociacaoDeOutro.id.value,
				tipo: TipoDocumento.IMPOSTO_RENDA,
				origem: OrigemDocumento.WHATSAPP,
				nomeArquivo: 'imposto.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1_000,
				anexadoPor: OUTRO_CORRETOR,
				tentativa: 1,
			})
			documentoAlheio.confirmarEnvio()
			await documentos.save(documentoAlheio)

			const { itens } = await listarDoCliente(corretor)

			expect(itens.find(i => i.tipo === TipoDocumento.CERTIDAO_NASCIMENTO)?.acesso).toEqual({
				alcanca: false,
				porque: 'PRAZO_EXPIRADO',
			})
			expect(itens.find(i => i.tipo === TipoDocumento.IMPOSTO_RENDA)?.acesso).toEqual({
				alcanca: false,
				porque: 'FORA_DE_ESCOPO',
			})

			/**
			 * A B09 escreve "acesso expirou em 01/09" com a data gravada no encerramento, não com um
			 * "30 dias" fixo; a negociação aberta não tem data.
			 */
			expect(itens.find(i => i.tipo === TipoDocumento.CERTIDAO_NASCIMENTO)?.acessoTerminaEm).toEqual(
				negociacaoAntiga.acessoCorretorAte,
			)
			expect(itens.find(i => i.tipo === TipoDocumento.IMPOSTO_RENDA)?.acessoTerminaEm).toBeNull()
		})

		it('corretor de outra carteira não vê a lista do cliente', async () => {
			const { error } = await tryCatchAsync(() => listarDoCliente(outroCorretor))
			expect((error as BaseError).code).toBe('CLIENTE_NAO_ENCONTRADO')
		})
	})

	describe('ObterDocumento', () => {
		/** "Toda abertura e todo download vão para a auditoria" — a abertura é esta. */
		it('obter o documento grava um evento de ABERTURA', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.COMPROVANTE_RESIDENCIA)

			await obter(documentoId, correspondente)

			const [evento] = await eventos.listarPorDocumento(documentoId)
			expect(evento?.acao).toBe(AcaoDocumento.ABERTURA)
			expect(evento?.finalidade).toBeNull()
			expect((await eventosDe('obter_documento'))[0]).toMatchObject({
				entidadeId: documentoId,
				clienteId: CLIENTE,
			})
		})

		it('acesso expirado responde ACESSO_AO_DOCUMENTO_EXPIRADO, não um 403 seco', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.RG_CPF)
			const encerrada = Negociacao.restore({
				id: negociacaoId,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: CORRESPONDENTE,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
				// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
				acessoCorretorAte: new Date(
					new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).getTime() + 30 * 24 * 60 * 60 * 1000,
				),
				motivoEncerramento: null,
			})
			await negociacoes.save(encerrada)

			const { error } = await tryCatchAsync(() => obter(documentoId, corretor))
			expect((error as BaseError).code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')

			expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
		})

		/**
		 * O round trip inteiro do "Pedir ao Dono": prazo expirado, concessão gravada, e o
		 * corretor volta a alcançar o documento de verdade — não só o `temConcessaoViva` do
		 * repositório isolado. É a prova de que `contextoDoDocumento` lê a mesma concessão que
		 * `AprovarSolicitacao` grava, e não apenas que os dois compilam separados.
		 */
		it('concessão viva depois do prazo expirado: o corretor volta a alcançar', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.RG_CPF)
			const encerrada = Negociacao.restore({
				id: negociacaoId,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: CORRESPONDENTE,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000),
				// o que a negociação teria gravado ao encerrar: o prazo padrão, 30 dias
				acessoCorretorAte: new Date(
					new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).getTime() + 30 * 24 * 60 * 60 * 1000,
				),
				motivoEncerramento: null,
			})
			await negociacoes.save(encerrada)

			const semConcessao = await tryCatchAsync(() => obter(documentoId, corretor))
			expect((semConcessao.error as BaseError).code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')

			/** O que `AprovarSolicitacao` grava na mesma transação da decisão. */
			await acessos.conceder({
				negociacaoId,
				concedidoA: CORRETOR,
				concedidoPor: CORRESPONDENTE,
				motivo: 'processo em conferência com a Caixa',
				expiraEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
			})

			const resumo = await obter(documentoId, corretor)
			expect(resumo.id).toBe(documentoId)
		})

		it('documento fora do alcance responde DOCUMENTO_NAO_ENCONTRADO', async () => {
			const documentoId = await anexarEConfirmar(TipoDocumento.RG_CPF)

			const { error } = await tryCatchAsync(() => obter(documentoId, outroCorretor))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})
	})

	describe('ListarParaRevisao', () => {
		it('a fila de revisão só traz o que aguarda revisão', async () => {
			const aguardando = await anexarEConfirmar(TipoDocumento.RG_CPF)
			const aprovado = await anexarEConfirmar(TipoDocumento.COMPROVANTE_RENDA)
			await aprovar(aprovado)
			const devolvido = await anexarEConfirmar(TipoDocumento.COMPROVANTE_RESIDENCIA)
			await devolver(devolvido, 'ilegível')

			const { documentos: fila } = await listarParaRevisao(correspondente)

			expect(fila).toHaveLength(1)
			expect(fila[0]?.situacao).toBe(SituacaoDocumento.AGUARDANDO_REVISAO)
			expect(fila[0]?.id).toBe(aguardando)
		})
	})

	describe('ListarDevolvidosDoCorretor', () => {
		it('a fila de correções do corretor só traz os devolvidos das negociações dele', async () => {
			const doCorretor = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await devolver(doCorretor, 'ilegível')

			await clientes.save(
				Cliente.restore({
					id: OUTRO_CLIENTE,
					cpf: '12345678909',
					nome: null,
					email: null,
					telefone: null,
					corretorId: OUTRO_CORRETOR,
				}),
			)
			const negociacaoDeOutro = Negociacao.criar({
				clienteId: OUTRO_CLIENTE,
				unidadeId: UNIDADE_2,
				corretorId: OUTRO_CORRETOR,
				interesseId: INTERESSE_2,
				correspondenteId: CORRESPONDENTE,
			})
			await negociacoes.save(negociacaoDeOutro)
			const doOutro = await anexarEConfirmar(TipoDocumento.RG_CPF, negociacaoDeOutro.id.value, outroCorretor)
			await devolver(doOutro, 'ilegível', correspondente)

			const { documentos: fila } = await listarDevolvidos(corretor)

			expect(fila).toHaveLength(1)
			expect(fila[0]?.negociacaoId).toBe(negociacaoId)
			expect(fila[0]?.id).toBe(doCorretor)
		})

		it('a correção reanexada sai da fila', async () => {
			const devolvido = await anexarEConfirmar(TipoDocumento.RG_CPF)
			await devolver(devolvido, 'ilegível')
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([devolvido])

			await anexarEConfirmar(TipoDocumento.RG_CPF)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
		})

		it('corretor sem devolvidos recebe fila vazia, não erro', async () => {
			const { documentos: fila } = await listarDevolvidos(corretor)
			expect(fila).toEqual([])
		})
	})

	describe('documento do onboarding — fase 1B', () => {
		it('o correspondente da negociação ativa do cliente lê, aprova e devolve', async () => {
			const lido = await doOnboarding(TipoDocumento.RG_CPF)
			const aprovado = await doOnboarding(TipoDocumento.COMPROVANTE_RENDA)
			const devolvido = await doOnboarding(TipoDocumento.COMPROVANTE_RESIDENCIA)

			expect((await obter(lido)).id).toBe(lido)
			expect((await aprovar(aprovado)).situacao).toBe(SituacaoDocumento.APROVADO)
			expect((await devolver(devolvido, 'ilegível')).situacao).toBe(SituacaoDocumento.DEVOLVIDO)
		})

		it('outro correspondente não alcança — responde como se não existisse', async () => {
			const id = await doOnboarding()

			const { error } = await tryCatchAsync(() => aprovar(id, outroCorrespondente))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})

		it('com a negociação encerrada, o correspondente deixa de alcançar', async () => {
			const id = await doOnboarding()
			await encerrarANegociacao()

			const { error } = await tryCatchAsync(() => aprovar(id))
			expect((error as BaseError).code).toBe('DOCUMENTO_NAO_ENCONTRADO')
		})

		it('entra na fila de revisão do correspondente da negociação ativa, e só na dele', async () => {
			const id = await doOnboarding()

			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).toContain(id)
			expect((await listarParaRevisao(outroCorrespondente)).documentos.map(d => d.id)).not.toContain(id)

			await encerrarANegociacao()
			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).not.toContain(id)
		})

		/** O anexo que já estava na negociação quando o correspondente devolveu não corrige a devolução. */
		it('devolvido depois de um anexo na negociação, continua na fila do corretor', async () => {
			const id = await doOnboarding(TipoDocumento.RG_CPF)
			await anexarEConfirmar(TipoDocumento.RG_CPF)
			await Bun.sleep(5)

			await devolver(id, 'foto cortada')

			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])
		})

		it('devolvido, vira tarefa do corretor e volta pela negociação', async () => {
			const id = await doOnboarding(TipoDocumento.RG_CPF)
			await devolver(id, 'foto cortada')
			expect((await listarDevolvidos(corretor)).documentos.map(d => d.id)).toEqual([id])
			expect((await listarDevolvidos(outroCorretor)).documentos).toEqual([])

			const reenvio = await anexarEConfirmar(TipoDocumento.RG_CPF)
			expect((await listarDevolvidos(corretor)).documentos).toEqual([])
			expect((await listarParaRevisao(correspondente)).documentos.map(d => d.id)).toContain(reenvio)
		})
	})
})
