import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { MockClienteRepository } from '@cliente/repositories'
import { FinalidadeDownload, TipoDocumento } from '@documento/enums'
import {
	MockAcessoDocumentoRepository,
	MockDocumentoRepository,
	MockEventoDocumentoRepository,
} from '@documento/repositories'
import { BaixarDocumento, ConfirmarAnexo, IniciarAnexo } from '@documento/usecases'
import { MockUsuarioRepository } from '@equipe/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { MockFollowUpRepository } from '@followup/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { MockCarimbador } from '@shared/pdf'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { comAsLevasAprovadas, PDF_MINIMO, subirPdf, valores } from '@test/support/financiamento'
import { Simulacao } from '../entities'
import { MockProcessoCaixaRepository, MockSimulacaoRepository } from '../repositories'
import {
	AbrirProcessoCaixa,
	BaixarPdfDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarSimulacao,
} from './index'

const id = () => crypto.randomUUID()
const CLIENTE = id()
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: id(), email: 'o@dw.com', papel: Papel.CORRETOR } }
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const gerente = { usuario: { id: id(), email: 'gerente@dw.com', papel: Papel.GERENTE } }

/**
 * **Dois caminhos de download, diferentes de propósito** (decisão de 23/09, spec da simulação por
 * PDF, decisão 9). O documento do cliente (C07) exige finalidade declarada e sai carimbado; o PDF
 * da simulação sai como está, sem finalidade e sem carimbo, e mesmo assim fica na auditoria. O
 * corretor mostra a simulação ao cliente o tempo todo, e o ritual atrapalharia mais do que
 * protegeria. Os dois ficam lado a lado aqui para a diferença ser vista — não "uniformize".
 */
describe('os dois downloads, lado a lado', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		ss: MockSimulacaoRepository,
		storage: MockDocumentoStorage,
		carimbador: MockCarimbador,
		documentos: MockDocumentoRepository,
		clientes: MockClienteRepository,
		eventosDoDocumento: MockEventoDocumentoRepository,
		acessos: MockAcessoDocumentoRepository,
		simulacaoId: string,
		documentoId: string

	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		ss = new MockSimulacaoRepository()
		storage = new MockDocumentoStorage()
		carimbador = new MockCarimbador()
		documentos = new MockDocumentoRepository()
		clientes = new MockClienteRepository()
		eventosDoDocumento = new MockEventoDocumentoRepository()
		acessos = new MockAcessoDocumentoRepository()
		await clientes.save(
			Cliente.restore({
				id: CLIENTE,
				cpf: '52998224725',
				nome: null,
				email: null,
				telefone: null,
				corretorId: corretor.usuario.id,
			}),
		)
		const n = Negociacao.criar({
			clienteId: CLIENTE,
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: correspondente.usuario.id,
		})
		await ns.save(n)

		const { id: processoId } = await new AbrirProcessoCaixa(
			ps,
			ns,
			new AvancarEtapa(ns, new MockUnidadeRepository()),
		).execute({ negociacaoId: n.id.value }, correspondente)
		// as levas aprovadas em repositórios à parte: a análise as confere (task 105), e este teste olha outros documentos
		await new RegistrarAnaliseDeCredito(
			ps,
			ns,
			new MockFollowUpRepository(),
			new MockDocumentoStorage(),
			...(await comAsLevasAprovadas(n)),
		).execute({ id: processoId, resultado: 'APROVADO_30' }, correspondente)
		simulacaoId = (
			await new RegistrarSimulacao(ps, ns, ss, storage).execute(
				{ ...valores, id: processoId, pdf: subirPdf(storage, processoId) },
				correspondente,
			)
		).id

		const anexo = await new IniciarAnexo(documentos, ns, clientes, storage).execute(
			{
				negociacaoId: n.id.value,
				tipo: TipoDocumento.RG_CPF,
				nomeArquivo: 'rg.pdf',
				contentType: 'application/pdf',
				tamanhoBytes: 1_000,
			},
			corretor,
		)
		storage.enviados.set(`documento/${anexo.documentoId}`, {
			bytes: new Uint8Array(1_000),
			contentType: 'application/pdf',
		})
		await new ConfirmarAnexo(
			documentos,
			ns,
			clientes,
			storage,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id: anexo.documentoId }, corretor)
		documentoId = anexo.documentoId
	})

	const baixarSimulacao = (quem = corretor, simulacao = simulacaoId) =>
		new BaixarPdfDaSimulacao(ss, ps, ns, storage).execute({ id: simulacao }, quem)
	const baixarDocumento = (entrada: Record<string, unknown>) =>
		new BaixarDocumento(
			documentos,
			ns,
			clientes,
			new MockUsuarioRepository(),
			eventosDoDocumento,
			storage,
			carimbador,
			acessos,
			new MockPreAnaliseRepository(),
		).execute({ id: documentoId, ...entrada }, corretor)

	it('o PDF da simulação sai sem finalidade e sem carimbo, e a auditoria registra', async () => {
		const arquivo = await baixarSimulacao()
		expect(arquivo.bytes).toEqual(PDF_MINIMO)
		expect(arquivo.contentType).toBe('application/pdf')
		expect(arquivo.nomeArquivo).toBe(`simulacao-${valores.dataSimulacao}.pdf`)
		expect(carimbador.ultimaMarca).toBeUndefined()
		expect(await eventosDoDocumento.listarPorDocumento(documentoId)).toHaveLength(0)
		const [evento] = await eventosDe('baixar_pdf_da_simulacao')
		expect(evento).toMatchObject({
			entidade: 'simulacao',
			entidadeId: simulacaoId,
			clienteId: CLIENTE,
			dados: {},
		})
	})

	it('o documento do cliente continua exigindo finalidade e saindo carimbado', async () => {
		expect(await erroDe(baixarDocumento({}))).toBeInstanceOf(Error)
		const arquivo = await baixarDocumento({ finalidade: FinalidadeDownload.ENVIAR_CAIXA })
		expect(new TextDecoder().decode(arquivo.bytes)).toStartWith('CARIMBADO:')
		const [registro] = await eventosDoDocumento.listarPorDocumento(documentoId)
		expect(registro?.finalidade).toBe(FinalidadeDownload.ENVIAR_CAIXA)
	})

	describe('quem baixa o PDF da simulação', () => {
		it('o corretor, o correspondente e o Gerente', async () => {
			for (const quem of [corretor, correspondente, gerente])
				expect((await baixarSimulacao(quem)).bytes).toEqual(PDF_MINIMO)
		})
		it('o corretor de outra negociação recebe o mesmo não-encontrado de um id que não existe, nunca 403', async () => {
			expect(await erroDe(baixarSimulacao(outroCorretor))).toMatchObject({ code: 'PROCESSO_NAO_ENCONTRADO' })
			expect(await erroDe(baixarSimulacao(corretor, id()))).toMatchObject({ code: 'PROCESSO_NAO_ENCONTRADO' })
		})
		it('a simulação de antes do PDF não tem o que baixar', async () => {
			const antiga = Simulacao.restore({
				...(await ss.findById(simulacaoId))!.toProps(),
				id: id(),
				...Simulacao.SEM_CAMPOS_DO_PDF,
			})
			await ss.anexar(antiga)
			expect(await erroDe(baixarSimulacao(corretor, antiga.id.value))).toMatchObject({
				code: 'PDF_DA_SIMULACAO_INEXISTENTE',
			})
		})
		it('o arquivo que sumiu do storage não vira 500', async () => {
			const chave = (await ss.findById(simulacaoId))!.pdf!.chave
			storage.enviados.delete(chave)
			expect(await erroDe(baixarSimulacao())).toMatchObject({ code: 'ARQUIVO_DA_SIMULACAO_NAO_ENCONTRADO' })
			expect(await eventosDe('baixar_pdf_da_simulacao')).toHaveLength(0)
		})
	})
})
