import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { type Marca, MockCarimbador } from '@shared/pdf'
import { MockCopiaStorage, MockDocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { PedidoDoTitular } from '@titular/entities'
import {
	CanalPedido,
	GUARDA_DA_COPIA_DIAS,
	MeioConfirmacao,
	TipoEventoPedido,
	TipoPedido,
} from '@titular/enums'
import { MockMontadorDaCopia } from '@titular/objects'
import { QUEM_ATENDE_O_TITULAR } from '@titular/papeis'
import { type DadosDoTitular, LeiturasDaCopia, MockPedidoDoTitularRepository } from '@titular/repositories'
import { GerarCopiaDosDados } from './GerarCopiaDosDados'
import { secoesComDado } from './montarCopia'
import { VarrerCopiasOrfas } from './VarrerCopiasOrfas'

const admin = { usuario: { id: ADMIN_ID, email: 'admin@dw.com', papel: QUEM_ATENDE_O_TITULAR[0] } }
const DIA_MS = 24 * 60 * 60 * 1000

const DADOS: DadosDoTitular = {
	cadastro: {
		nome: 'Ana',
		cpf: '52998224725',
		email: 'ana@dw.com',
		telefone: null,
		endereco: null,
		origem: 'APP',
		desde: new Date(),
		renda: null,
		rendaValorCentavos: null,
		estadoCivil: null,
		primeiroImovel: null,
	},
	jornada: [],
	lead: [],
	conversas: [],
	interesses: [],
	visitas: [],
	negociacoes: [],
	financiamento: [],
	followUps: [],
	consultasDeCredito: [],
	documentos: [
		{
			tipo: 'RG_CPF',
			situacao: 'APROVADO',
			origem: 'APP',
			nomeArquivo: 'rg frente.jpg',
			enviadoEm: new Date(),
			motivoDevolucao: null,
		},
	],
	acessosAosDocumentos: [],
	concessoesDeAcesso: [],
	registroDeAcoes: [],
	aparelhos: [],
	pedidos: [],
	arquivos: [
		{ chave: 'documento/d1', tipo: 'RG_CPF', nomeArquivo: 'rg frente.jpg', contentType: 'image/jpeg' },
	],
}

/** A leitura é Drizzle só; aqui o usecase recebe os dados prontos (a consulta tem o próprio teste). */
class LeiturasFixas extends LeiturasDaCopia {
	async dadosDoTitular(): Promise<DadosDoTitular | null> {
		return DADOS
	}
}

/** O banco caindo entre o upload e o commit: o que subiu tem de sair do bucket. */
class PedidosQueFalhamAoRegistrarCopia extends MockPedidoDoTitularRepository {
	override async save(pedido: PedidoDoTitular): Promise<void> {
		if (pedido.copiaViva()) throw new Error('conexão perdida')
		return super.save(pedido)
	}
}

describe('titular · gerar a cópia dos dados', () => {
	let pedidos: MockPedidoDoTitularRepository
	let montador: MockMontadorDaCopia
	let documentos: MockDocumentoStorage
	let carimbador: MockCarimbador
	let copias: MockCopiaStorage

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		pedidos = new MockPedidoDoTitularRepository()
		montador = new MockMontadorDaCopia()
		documentos = new MockDocumentoStorage()
		documentos.enviados.set('documento/d1', { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/jpeg' })
		carimbador = new MockCarimbador()
		copias = new MockCopiaStorage()
	})

	const gerar = (id: string, repositorio = pedidos) =>
		new GerarCopiaDosDados(
			repositorio,
			new LeiturasFixas(),
			montador,
			documentos,
			carimbador,
			copias,
		).execute({ id }, admin)

	const emAnalise = async (tipo = TipoPedido.COPIA, repositorio = pedidos) => {
		const pedido = PedidoDoTitular.registrar({
			clienteId: crypto.randomUUID(),
			tipo,
			canal: CanalPedido.EMAIL,
			descricao: 'quero uma cópia dos meus dados',
			recebidoEm: new Date(),
			registradoPor: ADMIN_ID,
		})
		pedido.confirmarIdentidade(MeioConfirmacao.CONTATO_CADASTRADO, ADMIN_ID)
		pedido.iniciarAnalise(ADMIN_ID)
		await repositorio.save(pedido)
		return pedido.id.value
	}

	it('sobe o PDF e o zip, e registra a cópia por 7 dias', async () => {
		const id = await emAnalise()
		const saida = await gerar(id)

		const chaves = [...copias.guardadas.keys()]
		expect(chaves).toHaveLength(2)
		expect(chaves.every(chave => chave.startsWith(`copia/${id}/`))).toBe(true)
		expect(chaves.map(chave => chave.split('.').at(-1)).sort()).toEqual(['pdf', 'zip'])

		const copia = (await pedidos.findById(id))?.copiaViva()
		expect((copia?.expiraEm.getTime() ?? 0) - (copia?.geradaEm.getTime() ?? 0)).toBe(
			GUARDA_DA_COPIA_DIAS * DIA_MS,
		)
		expect(saida).toMatchObject({ secoes: 2, arquivos: 1, expiraEm: copia?.expiraEm })
	})

	it('carimba cada documento com o pedido como registro, e dá nome ordenado no zip', async () => {
		const id = await emAnalise()
		await gerar(id)

		expect(carimbador.ultimaMarca).toMatchObject({ nome: 'Cópia do titular', registroId: id })
		expect(montador.nomes).toEqual(['01-RG_CPF-rg-frente.pdf'])
	})

	it('histórico e auditoria guardam só contagens, nunca conteúdo nem chave', async () => {
		const id = await emAnalise()
		await gerar(id)

		const gerado = (await pedidos.eventos(id)).find(e => e.tipo === TipoEventoPedido.COPIA_GERADA)
		expect(gerado?.texto).toBeNull()
		expect(Object.keys(gerado?.dados ?? {}).sort()).toEqual(['arquivos', 'bytes', 'faltaram', 'secoes'])
		const [auditado] = await eventosDe('gerar_copia_do_titular')
		expect(auditado?.dados).toEqual({ secoes: 2, arquivos: 1, faltaram: 0 })
	})

	it('pedido de outro tipo é recusado antes de montar qualquer coisa', async () => {
		const id = await emAnalise(TipoPedido.COMPARTILHAMENTO)
		const erro = await erroDe(gerar(id))

		expect(erro.code).toBe('COPIA_EM_PEDIDO_DE_OUTRO_TIPO')
		expect(montador.dados).toBeNull()
		expect(copias.guardadas.size).toBe(0)
	})

	it('zip que passa do teto: nada fica no bucket nem no pedido', async () => {
		const id = await emAnalise()
		montador.estourar = true
		const erro = await erroDe(gerar(id))

		expect(erro.code).toBe('COPIA_GRANDE_DEMAIS')
		expect(copias.guardadas.size).toBe(0)
		expect((await pedidos.findById(id))?.copiaViva()).toBeNull()
	})

	it('o registro falhou depois do upload: remove o que subiu', async () => {
		const repositorio = new PedidosQueFalhamAoRegistrarCopia()
		const id = await emAnalise(TipoPedido.COPIA, repositorio)
		const erro = await erroDe(gerar(id, repositorio))

		expect(erro.message).toBe('conexão perdida')
		expect(copias.guardadas.size).toBe(0)
	})

	it('respondido com a cópia vencida: gera de novo e apaga a antiga do bucket', async () => {
		const id = await emAnalise()
		await gerar(id)
		const antigas = [...copias.guardadas.keys()]

		// Oito dias depois da cópia: a resposta saiu no prazo, e a cópia venceu.
		const pedido = (await pedidos.findById(id)) as PedidoDoTitular
		const props = pedido.props()
		const copia = props.copia as NonNullable<typeof props.copia>
		pedido.responder('Segue a cópia.', { canal: null }, ADMIN_ID)
		await pedidos.save(
			PedidoDoTitular.restore({
				...pedido.props(),
				copia: { ...copia, expiraEm: new Date(Date.now() - DIA_MS) },
			}),
		)

		await gerar(id)
		const novas = [...copias.guardadas.keys()]
		expect(novas).toHaveLength(2)
		expect(novas.some(chave => antigas.includes(chave))).toBe(false)
	})

	it('documento sumido ou que não se carimba fica fora do zip, e a cópia sai assim mesmo', async () => {
		const id = await emAnalise()
		documentos.enviados.set('documento/d3', { bytes: new Uint8Array([9]), contentType: 'application/pdf' })
		const comTres = new (class extends LeiturasDaCopia {
			async dadosDoTitular(): Promise<DadosDoTitular | null> {
				return {
					...DADOS,
					arquivos: [
						{
							chave: 'documento/d1',
							tipo: 'RG_CPF',
							nomeArquivo: 'rg frente.jpg',
							contentType: 'image/jpeg',
						},
						{ chave: 'documento/d2', tipo: 'FGTS', nomeArquivo: 'fgts.pdf', contentType: 'application/pdf' },
						{
							chave: 'documento/d3',
							tipo: 'CONTRACHEQUE',
							nomeArquivo: 'senha.pdf',
							contentType: 'application/pdf',
						},
					],
				}
			}
		})()
		/** PDF protegido por senha: o `pdf-lib` recusa carregar, e o carimbo não sai. */
		const recusaPdf = new (class extends MockCarimbador {
			override async carimbar(bytes: Uint8Array, contentType: string, marca: Marca): Promise<Uint8Array> {
				if (contentType === 'application/pdf') throw new Error('EncryptedPDFError')
				return super.carimbar(bytes, contentType, marca)
			}
		})()

		const saida = await new GerarCopiaDosDados(
			pedidos,
			comTres,
			montador,
			documentos,
			recusaPdf,
			copias,
		).execute({ id }, admin)

		expect(saida).toMatchObject({ arquivos: 1, faltaram: 2 })
		expect(montador.nomes).toEqual(['01-RG_CPF-rg-frente.pdf'])
		expect(montador.faltaram).toEqual([
			{ tipo: 'FGTS', nomeArquivo: 'fgts.pdf', motivo: 'o arquivo não foi encontrado no armazenamento.' },
			{
				tipo: 'CONTRACHEQUE',
				nomeArquivo: 'senha.pdf',
				motivo: 'o arquivo está protegido por senha ou corrompido, e não pôde ser carimbado.',
			},
		])
		const [auditado] = await eventosDe('gerar_copia_do_titular')
		expect(auditado?.dados).toEqual({ secoes: 2, arquivos: 1, faltaram: 2 })
	})

	it('gerar de novo com a remoção falhando: avisa que os links antigos valem, e a varredura apaga a antiga', async () => {
		const id = await emAnalise()
		await gerar(id)
		const antigas = [...copias.guardadas.keys()]

		copias.falharAoRemover = true
		const saida = await gerar(id)
		copias.falharAoRemover = false

		expect(saida.linksAntigosValendo).toBe(true)
		expect(antigas.every(chave => copias.guardadas.has(chave))).toBe(true)

		// O pedido já não aponta para a antiga: ela é órfã, e a rotina a apaga quando passar da idade.
		const depoisDeUmDia = new Date(Date.now() + 25 * 60 * 60 * 1000)
		const varredura = await new VarrerCopiasOrfas(pedidos, copias).execute(
			{ limite: depoisDeUmDia },
			{ sistema: true },
		)
		expect(varredura.removidas).toBe(2)
		expect(antigas.some(chave => copias.guardadas.has(chave))).toBe(false)
		expect(copias.guardadas.size).toBe(2)
	})

	it('gerar de novo com a remoção funcionando não avisa nada', async () => {
		const id = await emAnalise()
		await gerar(id)
		expect((await gerar(id)).linksAntigosValendo).toBe(false)
	})

	it('storage fora do ar não vira documento que faltou: a geração aborta e nada fica gravado', async () => {
		const id = await emAnalise()
		const foraDoAr = new (class extends MockDocumentoStorage {
			override async baixar(): Promise<{ bytes: Uint8Array; contentType: string }> {
				throw new BaseError('FALHA_NO_ARMAZENAMENTO', { causa: 'ConnectionRefused' })
			}
		})()

		const erro = await erroDe(
			new GerarCopiaDosDados(pedidos, new LeiturasFixas(), montador, foraDoAr, carimbador, copias).execute(
				{ id },
				admin,
			),
		)

		expect(erro.code).toBe('FALHA_NO_ARMAZENAMENTO')
		expect(copias.guardadas.size).toBe(0)
		expect((await pedidos.findById(id))?.copiaViva()).toBeNull()
		expect(await eventosDe('gerar_copia_do_titular')).toHaveLength(0)
	})
})

describe('titular · a contagem de seções da cópia', () => {
	const umaConversa: DadosDoTitular['conversas'][number] = {
		canal: 'INSTAGRAM',
		contato: '1784',
		estado: 'ENTREGUE',
		desde: new Date(),
		anuncio: null,
		nome: null,
		telefone: null,
		rendaCentavos: null,
		carteiraAssinada: null,
		fgts: null,
		restricaoNoNome: null,
		interesse: null,
		perfil: null,
		motivoDoChamado: null,
		mensagens: [],
	}
	const umFollowUp: DadosDoTitular['followUps'][number] = {
		motivo: 'CREDITO_CONDICIONADO',
		estado: 'ATIVO',
		proximoContatoEm: '2026-12-10',
		contatos: 0,
		desde: new Date(),
		encerradoEm: null,
		encerramento: null,
		retomado: false,
	}

	it('a conversa com a Duda (D-33) e o follow-up, que o PDF mostra, contam como seção com dado', () => {
		expect(secoesComDado(DADOS)).toBe(2)
		expect(secoesComDado({ ...DADOS, conversas: [umaConversa] })).toBe(3)
		expect(secoesComDado({ ...DADOS, followUps: [umFollowUp] })).toBe(3)
	})
})
