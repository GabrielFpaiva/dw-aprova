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
import { Usuario } from '@equipe/entities'
import { MockUsuarioRepository } from '@equipe/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import { Carimbador, type Marca, MockCarimbador } from '@shared/pdf'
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
const PDF = new TextEncoder().encode('%PDF-1.7\n% o PDF do cliente\n')

/** O carimbador que não consegue carimbar (PDF protegido por senha, corrompido). */
class CarimbadorQueFalha extends Carimbador {
	async carimbar(_bytes: Uint8Array, _contentType: string, _marca: Marca): Promise<Uint8Array> {
		throw new Error('Input document to `PDFDocument.load` is encrypted')
	}
}

describe('AbrirArquivoDoDocumento — o visualizador da C03', () => {
	let documentos: MockDocumentoRepository
	let negociacoes: MockNegociacaoRepository
	let clientes: MockClienteRepository
	let eventos: MockEventoDocumentoRepository
	let storage: MockDocumentoStorage
	let acessos: MockAcessoDocumentoRepository
	let usuarios: MockUsuarioRepository
	let carimbador: Carimbador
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
		usuarios = new MockUsuarioRepository()
		carimbador = new MockCarimbador()
		await usuarios.save(
			Usuario.restore({
				id: CORRESPONDENTE,
				nome: 'Rodrigo Caldas',
				email: 'correspondente@dw.com',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)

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

	const abrir = (ctx: typeof corretor = corretor, id = documentoId) =>
		new AbrirArquivoDoDocumento(
			documentos,
			negociacoes,
			clientes,
			eventos,
			storage,
			acessos,
			usuarios,
			carimbador,
			new MockPreAnaliseRepository(),
		).execute({ id }, ctx)

	/** Um PDF anexado pelo corretor na mesma negociação. */
	const anexarPdf = async () => {
		const { documentoId: id } = await new IniciarAnexo(documentos, negociacoes, clientes, storage).execute(
			{
				negociacaoId,
				tipo: TipoDocumento.RG_CPF,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: PDF.length,
			},
			corretor,
		)
		storage.enviados.set(`documento/${id}`, { bytes: PDF, contentType: 'application/pdf' })
		await new ConfirmarAnexo(
			documentos,
			negociacoes,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id }, corretor)
		return id
	}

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

	/** Task 34: a imagem segue imagem, sem carimbo: a C03 precisa do zoom e do giro. */
	it('a imagem sai como foi enviada, byte a byte, sem passar pelo carimbador', async () => {
		const arquivo = await abrir(correspondente)

		expect(arquivo.bytes).toEqual(FOTO)
		expect(arquivo.contentType).toBe('image/jpeg')
		expect(arquivo.nomeArquivo).toBe('conta de luz.jpg')
		expect((carimbador as MockCarimbador).ultimaMarca).toBeUndefined()
	})

	/**
	 * Task 34 (decisão 7 da supertask, Gabriel em 12/10): todo PDF que sai desta rota sai carimbado com a
	 * marca da abertura, que aponta para o evento `ABERTURA` daquela chamada. O leitor do navegador e a
	 * aba do celular não mostram mais o original sem marca.
	 */
	it('o PDF sai carimbado com a marca da abertura, que aponta para o evento gravado', async () => {
		const id = await anexarPdf()
		const arquivo = await abrir(correspondente, id)

		const [evento] = await eventos.listarPorDocumento(id)
		expect(evento?.acao).toBe(AcaoDocumento.ABERTURA)
		expect((carimbador as MockCarimbador).ultimaMarca).toEqual({
			acao: 'ABERTURA',
			nome: 'Rodrigo Caldas',
			papel: Papel.CORRESPONDENTE,
			em: evento?.em as Date,
			registroId: evento?.id as string,
		})
		expect(new TextDecoder().decode(arquivo.bytes)).toBe(`CARIMBADO:Rodrigo Caldas|${evento?.id}`)
		expect(arquivo.contentType).toBe('application/pdf')
		expect(arquivo.nomeArquivo).toBe('rg.pdf')
	})

	/**
	 * Review da #249 (P1, seção 7 da `revisar-pr`): o `baixar` do storage devolve o `content-type` cru, com
	 * parâmetro, ou `application/octet-stream` sem cabeçalho. Decidir por ele mandava o PDF original, sem
	 * marca. Quem decide é o tipo que o documento validou na confirmação.
	 */
	it('o tipo cru do storage não decide: PDF com parâmetro ou sem cabeçalho sai carimbado', async () => {
		const id = await anexarPdf()
		for (const cru of ['application/pdf; charset=binary', 'application/octet-stream']) {
			storage.enviados.set(`documento/${id}`, { bytes: PDF, contentType: cru })
			;(carimbador as MockCarimbador).ultimaMarca = undefined
			const arquivo = await abrir(correspondente, id)
			expect((carimbador as MockCarimbador).ultimaMarca?.acao).toBe('ABERTURA')
			expect(new TextDecoder().decode(arquivo.bytes)).toStartWith('CARIMBADO:')
			expect(arquivo.contentType).toBe('application/pdf')
		}
	})

	it('a imagem servida sem cabeçalho sai com o tipo validado, sem carimbo', async () => {
		storage.enviados.set(`documento/${documentoId}`, { bytes: FOTO, contentType: 'application/octet-stream' })
		const arquivo = await abrir(correspondente)
		expect(arquivo.bytes).toEqual(FOTO)
		expect(arquivo.contentType).toBe('image/jpeg')
		expect((carimbador as MockCarimbador).ultimaMarca).toBeUndefined()
	})

	it('sem o nome de quem abre (usuário sumido), a marca leva o e-mail', async () => {
		const id = await anexarPdf()
		await abrir(corretor, id)
		expect((carimbador as MockCarimbador).ultimaMarca?.nome).toBe('corretor@dw.com')
	})

	/**
	 * Nada sai sem marca: o PDF que não carimba é recusado. A abertura fica registrada (o evento é o que a
	 * marca citaria, e foi gravado antes de carimbar), como a janela que o `BaixarDocumento` aceita.
	 */
	it('o PDF que não carimba responde DOCUMENTO_NAO_CARIMBAVEL, sem devolver o original', async () => {
		const id = await anexarPdf()
		carimbador = new CarimbadorQueFalha()

		expect(await erroDe(abrir(correspondente, id))).toMatchObject({ code: 'DOCUMENTO_NAO_CARIMBAVEL' })
		expect((await eventos.listarPorDocumento(id)).map(e => e.acao)).toEqual([AcaoDocumento.ABERTURA])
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
