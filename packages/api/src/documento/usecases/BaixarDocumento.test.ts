import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { AcaoDocumento, FinalidadeDownload, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { MockUsuarioRepository } from '@equipe/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockCarimbador } from '@shared/pdf'
import { MockDocumentoStorage } from '@shared/storage'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { BaixarDocumento } from './BaixarDocumento'
import { ConfirmarAnexo, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

const entrada = (tipo: TipoDocumento, nomeArquivo: string, contentType: string) => ({
	tipo,
	nomeArquivo,
	contentType,
	tamanhoBytes: 1_000,
})

describe('BaixarDocumento — C07', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let usuarios: MockUsuarioRepository
	let eventos: MockEventoDocumentoRepository
	let storage: MockDocumentoStorage
	let carimbador: MockCarimbador
	let acessos: MockAcessoDocumentoRepository
	let negociacaoId: string
	let documentoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		documentos = new MockDocumentoRepository()
		negociacoes = new MockNegociacaoRepository()
		clientes = new MockClienteRepository()
		usuarios = new MockUsuarioRepository()
		eventos = new MockEventoDocumentoRepository()
		storage = new MockDocumentoStorage()
		carimbador = new MockCarimbador()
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

		await usuarios.insert(
			Usuario.restore({
				id: CORRETOR,
				nome: 'Rodrigo Caldas',
				email: 'corretor@dw.com',
				papel: Papel.CORRETOR,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)

		await usuarios.insert(
			Usuario.restore({
				id: CORRESPONDENTE,
				nome: 'Fernanda Lima',
				email: 'correspondente@dw.com',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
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

		const { documentoId: id, uploadUrl: _uploadUrl } = await new IniciarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
		).execute({ negociacaoId, ...entrada(TipoDocumento.RG_CPF, 'rg.pdf', 'application/pdf') }, corretor)
		storage.enviados.set(`documento/${id}`, { bytes: new Uint8Array(1000), contentType: 'application/pdf' })
		await new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id }, corretor)
		documentoId = id
	})

	const baixar = (
		input: { finalidade: FinalidadeDownload; descricao?: string },
		ctx = corretor,
		id = documentoId,
	) =>
		new BaixarDocumento(
			documentos,
			negociacoes,
			clientes,
			usuarios,
			eventos,
			storage,
			carimbador,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id, ...input }, ctx)

	/** Negociação encerrada há mais de 30 dias — o corretor perdeu o acesso. */
	const encerrarHaMuitoTempo = async () => {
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
	}

	it('carimba com o nome e o papel de quem baixou, e aponta para o registro da auditoria', async () => {
		await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })

		const [evento] = await eventos.listarPorDocumento(documentoId)
		expect(carimbador.ultimaMarca?.nome).toBe('Rodrigo Caldas')
		expect(carimbador.ultimaMarca?.papel).toBe(Papel.CORRETOR)
		expect(carimbador.ultimaMarca?.registroId).toBe(evento?.id)
	})

	/**
	 * C07 é a tela do correspondente bancário — é ele quem manda o arquivo à Caixa, não o
	 * corretor. Os outros casos deste arquivo cobrem `papeis`/autorização como corretor;
	 * este cobre o ator principal da tela de verdade.
	 */
	it('o correspondente atribuído à negociação baixa, e o carimbo é dele', async () => {
		await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA }, correspondente)

		expect(carimbador.ultimaMarca?.nome).toBe('Fernanda Lima')
		expect(carimbador.ultimaMarca?.papel).toBe(Papel.CORRESPONDENTE)
	})

	it('registra o download com a finalidade declarada', async () => {
		await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })

		const [evento] = await eventos.listarPorDocumento(documentoId)
		expect(evento?.acao).toBe(AcaoDocumento.DOWNLOAD)
		expect(evento?.finalidade).toBe(FinalidadeDownload.ENVIAR_CAIXA)
		expect((await eventosDe('baixar_documento'))[0]).toMatchObject({
			entidadeId: documentoId,
			dados: { finalidade: FinalidadeDownload.ENVIAR_CAIXA },
		})
	})

	it('OUTRO sem descrição é recusado — a auditoria ficaria sem o que ler', async () => {
		const { error } = await tryCatchAsync(() => baixar({ finalidade: FinalidadeDownload.OUTRO }))

		expect((error as BaseError).code).toBe('FINALIDADE_EXIGE_DESCRICAO')
	})

	it('OUTRO com somente espaços não grava evento', async () => {
		expect(
			await erroDe(baixar({ finalidade: FinalidadeDownload.OUTRO, descricao: '  \n\t ' })),
		).toMatchObject({ code: 'FINALIDADE_EXIGE_DESCRICAO' })
		expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
	})

	it('OUTRO com descrição é aceito e a descrição vai para o evento', async () => {
		await baixar({ finalidade: FinalidadeDownload.OUTRO, descricao: '  conferir o endereço  ' })

		const [evento] = await eventos.listarPorDocumento(documentoId)
		expect(evento?.descricao).toBe('conferir o endereço')
	})

	it('sempre devolve PDF, mesmo quando o original é JPG', async () => {
		const { documentoId: idJpg } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{ negociacaoId, ...entrada(TipoDocumento.COMPROVANTE_RESIDENCIA, 'foto.jpg', 'image/jpeg') },
			corretor,
		)
		storage.enviados.set(`documento/${idJpg}`, { bytes: new Uint8Array(1000), contentType: 'image/jpeg' })
		await new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id: idJpg }, corretor)

		const { contentType, nomeArquivo } = await baixar(
			{ finalidade: FinalidadeDownload.ENVIAR_CAIXA },
			corretor,
			idJpg,
		)

		expect(contentType).toBe('application/pdf')
		expect(nomeArquivo).toEndWith('.pdf')
	})

	/** O corretor cujo prazo acabou não baixa, e o erro é o que a B09 sabe tratar. */
	it('acesso expirado responde ACESSO_AO_DOCUMENTO_EXPIRADO, não NAO_AUTORIZADO', async () => {
		await encerrarHaMuitoTempo()

		const { error } = await tryCatchAsync(() => baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA }))

		expect((error as BaseError).code).toBe('ACESSO_AO_DOCUMENTO_EXPIRADO')
	})

	/**
	 * O round trip do "Pedir ao admin" no download, e não só na leitura: concede depois do
	 * prazo vencido, e o correspondente/corretor volta a baixar de verdade.
	 */
	it('com a concessão viva depois do prazo, o corretor volta a baixar', async () => {
		await encerrarHaMuitoTempo()

		await acessos.conceder({
			negociacaoId,
			concedidoA: CORRETOR,
			concedidoPor: CORRESPONDENTE,
			motivo: 'processo em conferência com a Caixa',
			expiraEm: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
		})

		const { contentType } = await baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })

		expect(contentType).toBe('application/pdf')
	})

	it('nada é registrado quando o acesso é recusado', async () => {
		await encerrarHaMuitoTempo()

		await tryCatchAsync(() => baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA }))

		expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
	})

	/**
	 * Fecha a ordem das operações: buscar os bytes vem antes de registrar. Se o storage
	 * falhar, a tentativa não pode aparecer como download na tela do administrador. E o
	 * erro chega nomeado pelo que aconteceu do lado de quem chamou — não `ERRO_INESPERADO`,
	 * que deixaria o correspondente sem saber se deve tentar de novo ou chamar alguém.
	 */
	it('arquivo sumiu do storage responde ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO, e nada é registrado', async () => {
		const documento = await documentos.findById(documentoId)
		storage.enviados.delete(documento?.chave ?? '')

		const { error } = await tryCatchAsync(() => baixar({ finalidade: FinalidadeDownload.ENVIAR_CAIXA }))

		expect((error as BaseError).code).toBe('ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO')
		expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
	})
})
