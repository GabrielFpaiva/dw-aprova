import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { AcaoDocumento, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth/Papel'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { AbrirArquivoDoDocumento } from './AbrirArquivoDoDocumento'
import { ConfirmarAnexo, IniciarAnexo } from './index'

const CLIENTE = '3f1a9c62-5b7e-4a2d-9c11-8de4f0a6b731'
const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '2d8f4a6b-1c3e-4b7a-9d5f-8e0a2c4b6d19'
const CORRESPONDENTE = '6c4e8b21-2a5d-4f9c-9e37-1b6a3c5d7e42'
const UNIDADE = '5a1b3c7d-9e2f-4a68-8b31-0c4d6e7f8a92'
const INTERESSE = '4a7b1c2d-8e3f-4a5b-9c6d-7e8f9a0b1c2d'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'correspondente@dw.com', papel: Papel.CORRESPONDENTE },
}

const FOTO = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

describe('AbrirArquivoDoDocumento — o visualizador da C03', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let eventos: MockEventoDocumentoRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let negociacaoId: string
	let documentoId: string

	beforeEach(async () => {
		// Repositórios Mock, mas o evento de auditoria vai ao Postgres pela transação do usecase.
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

		const { documentoId: id } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{
				negociacaoId,
				tipo: TipoDocumento.COMPROVANTE_RESIDENCIA,
				nomeArquivo: 'conta de luz.jpg',
				contentType: 'image/jpeg',
				tamanhoBytes: FOTO.length,
			},
			corretor,
		)
		storage.enviados.set(`documento/${id}`, { bytes: FOTO, contentType: 'image/jpeg' })
		await new ConfirmarAnexo(documentos, negociacoes, clientes, storage, acessos).execute({ id }, corretor)
		documentoId = id
	})

	const abrir = (ctx: typeof corretor = corretor, id = documentoId) =>
		new AbrirArquivoDoDocumento(documentos, negociacoes, clientes, eventos, storage, acessos).execute(
			{ id },
			ctx,
		)

	/** Negociação encerrada há mais de 30 dias — o corretor perdeu o acesso. */
	const encerrarHaMuitoTempo = async () => {
		const ha40Dias = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
		await negociacoes.save(
			Negociacao.restore({
				id: negociacaoId,
				clienteId: CLIENTE,
				unidadeId: UNIDADE,
				corretorId: CORRETOR,
				interesseId: INTERESSE,
				correspondenteId: CORRESPONDENTE,
				etapa: EtapaNegociacao.IMOVEL_ENTREGUE,
				encerradaEm: ha40Dias,
				acessoCorretorAte: new Date(ha40Dias.getTime() + 30 * 24 * 60 * 60 * 1000),
				motivoEncerramento: null,
			}),
		)
	}

	it('devolve o arquivo original, sem carimbo, com o tipo e o nome de verdade', async () => {
		const arquivo = await abrir(correspondente)

		expect(arquivo.bytes).toEqual(FOTO)
		expect(arquivo.contentType).toBe('image/jpeg')
		expect(arquivo.nomeArquivo).toBe('conta de luz.jpg')
	})

	it('registra uma abertura, e não um download', async () => {
		await abrir(correspondente)

		const registrados = await eventos.listarPorDocumento(documentoId)
		expect(registrados).toHaveLength(1)
		expect(registrados[0]).toMatchObject({
			acao: AcaoDocumento.ABERTURA,
			usuarioId: CORRESPONDENTE,
			finalidade: null,
		})
		expect((await eventosDe('abrir_arquivo_do_documento'))[0]).toMatchObject({ entidadeId: documentoId })
	})

	it('o corretor da carteira também abre — é a rota que a B09 vai usar', async () => {
		const arquivo = await abrir(corretor)

		expect(arquivo.bytes).toEqual(FOTO)
	})

	it('quem não alcança o documento recebe DOCUMENTO_NAO_ENCONTRADO, e nada é registrado', async () => {
		expect(await erroDe(abrir(outroCorretor))).toMatchObject({ code: 'DOCUMENTO_NAO_ENCONTRADO' })
		expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
	})

	it('acesso expirado responde ACESSO_AO_DOCUMENTO_EXPIRADO, e nada é registrado', async () => {
		await encerrarHaMuitoTempo()

		expect(await erroDe(abrir(corretor))).toMatchObject({ code: 'ACESSO_AO_DOCUMENTO_EXPIRADO' })
		expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
	})

	/** Mesma ordem do download: busca antes de registrar, para não auditar uma abertura que não houve. */
	it('arquivo sumiu do storage responde ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO, e nada é registrado', async () => {
		storage.enviados.delete(`documento/${documentoId}`)

		expect(await erroDe(abrir(correspondente))).toMatchObject({ code: 'ARQUIVO_DO_DOCUMENTO_NAO_ENCONTRADO' })
		expect(await eventos.listarPorDocumento(documentoId)).toHaveLength(0)
	})
})
