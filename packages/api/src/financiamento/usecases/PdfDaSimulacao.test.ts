import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockUnidadeRepository } from '@estoque/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { valores } from '@test/support/financiamento'
import { MockLeitorDeSimulacaoCaixa } from '../objects/leitor'
import { MockProcessoCaixaRepository, MockSimulacaoRepository } from '../repositories'
import { AbrirProcessoCaixa, IniciarPdfDaSimulacao, LerPdfDaSimulacao } from './index'

const id = () => crypto.randomUUID()
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const outroCorrespondente = { usuario: { id: id(), email: 'o@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const PDF = new TextEncoder().encode('%PDF-1.7\n… o PDF do simulador …')

/**
 * Os passos 1 a 5 da C04 (spec da simulação por PDF, §3), com repositórios, storage e leitor Mock.
 * O evento de auditoria vai ao Postgres pela transação do usecase.
 */
describe('financiamento · o PDF da simulação', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		ss: MockSimulacaoRepository,
		storage: MockDocumentoStorage,
		leitor: MockLeitorDeSimulacaoCaixa,
		processoId: string
	beforeEach(async () => {
		await truncar(['evento_auditoria', 'regra_operacional'])
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		ss = new MockSimulacaoRepository()
		storage = new MockDocumentoStorage()
		leitor = new MockLeitorDeSimulacaoCaixa()
		const n = Negociacao.criar({
			clienteId: id(),
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: correspondente.usuario.id,
		})
		await ns.save(n)
		processoId = (
			await new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
				{ negociacaoId: n.id.value },
				correspondente,
			)
		).id
	})

	const iniciar = (quem = correspondente, tamanhoBytes = PDF.byteLength, para = processoId) =>
		new IniciarPdfDaSimulacao(ps, ns, storage).execute(
			{ id: para, contentType: 'application/pdf', tamanhoBytes },
			quem,
		)
	/** O navegador enviou o arquivo à URL assinada: o mock guarda os bytes na chave. */
	const subir = (chave: string, bytes = PDF, contentType = 'application/pdf') =>
		storage.enviados.set(chave, { bytes, contentType })
	const ler = (chave: string, quem = correspondente, para = processoId) =>
		new LerPdfDaSimulacao(ps, ns, storage, leitor).execute({ id: para, chave }, quem)

	describe('passo 1 · IniciarPdfDaSimulacao', () => {
		it('devolve a chave sob simulacao/<processo>/, sem o nome do arquivo, e a URL de envio', async () => {
			const r = await iniciar()
			expect(r.chave).toMatch(new RegExp(`^simulacao/${processoId}/[0-9a-f-]{36}\\.pdf$`))
			expect(r.url).toContain(r.chave)
			expect(r.expiraEm).toBeInstanceOf(Date)
		})
		it('não grava simulação e audita no processo, sem etapa (não entra na trilha)', async () => {
			await iniciar()
			expect(await ss.listarDoProcesso(processoId)).toHaveLength(0)
			const [evento] = await eventosDe('iniciar_pdf_da_simulacao')
			expect(evento).toMatchObject({ entidade: 'processo_caixa', entidadeId: processoId, dados: {} })
		})
		it('só o correspondente da negociação: o corretor não, e outro correspondente não acha o processo', async () => {
			expect((await erroDe(iniciar(corretor))).message).toContain('NAO_AUTORIZADO')
			expect((await erroDe(iniciar(outroCorrespondente))).message).toContain('PROCESSO_NAO_ENCONTRADO')
		})
		it('processo encerrado não recebe simulação nova', async () => {
			const p = await ps.findById(processoId)
			p!.registrarDesistencia()
			await ps.salvar(p!)
			expect((await erroDe(iniciar())).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		})
		it('acima do limite da G05 é recusado antes de subir', async () =>
			expect((await erroDe(iniciar(correspondente, 11 * 1024 * 1024))).message).toContain(
				'ARQUIVO_ACIMA_DO_LIMITE',
			))
		it('só PDF', async () =>
			expect(
				await erroDe(
					new IniciarPdfDaSimulacao(ps, ns, storage).execute(
						{ id: processoId, contentType: 'image/png', tamanhoBytes: 10 },
						correspondente,
					),
				),
			).toBeInstanceOf(Error))
	})

	describe('passo 3 · LerPdfDaSimulacao', () => {
		it('lê o arquivo que subiu e devolve os campos para conferir, sem gravar nada', async () => {
			const { chave } = await iniciar()
			subir(chave)
			leitor.resultado = {
				campos: { valorUnidade: valores.valorUnidade },
				naoEncontrados: ['valorAvaliacao'],
			}
			const r = await ler(chave)
			expect(r).toEqual({
				campos: { valorUnidade: valores.valorUnidade },
				naoEncontrados: ['valorAvaliacao'],
				total: 32,
			})
			expect(leitor.lidos).toHaveLength(1)
			expect(await ss.listarDoProcesso(processoId)).toHaveLength(0)
		})
		it('a chave de outro processo é recusada: o PDF do cliente A nunca vira do cliente B', async () => {
			const chaveDeOutro = `simulacao/${id()}/${id()}.pdf`
			subir(chaveDeOutro)
			expect((await erroDe(ler(chaveDeOutro))).message).toContain('PDF_INVALIDO')
			expect(leitor.lidos).toHaveLength(0)
		})
		it('arquivo que não subiu', async () => {
			const { chave } = await iniciar()
			expect((await erroDe(ler(chave))).message).toContain('PDF_NAO_ENVIADO')
		})
		it('o tipo é o que o navegador declarou: sem "%PDF-" no começo não é PDF', async () => {
			const { chave } = await iniciar()
			subir(chave, new TextEncoder().encode('<html>não é pdf</html>'))
			expect((await erroDe(ler(chave))).message).toContain('PDF_INVALIDO')
			expect(leitor.lidos).toHaveLength(0)
		})
		it('arquivo guardado com outro tipo', async () => {
			const { chave } = await iniciar()
			subir(chave, PDF, 'text/plain')
			expect((await erroDe(ler(chave))).message).toContain('PDF_INVALIDO')
		})
		it('PDF que não é do simulador', async () => {
			const { chave } = await iniciar()
			subir(chave)
			leitor.reconhece = false
			expect((await erroDe(ler(chave))).message).toContain('PDF_NAO_RECONHECIDO')
		})
		it('só o correspondente da negociação lê', async () => {
			const { chave } = await iniciar()
			subir(chave)
			expect((await erroDe(ler(chave, corretor))).message).toContain('NAO_AUTORIZADO')
			expect((await erroDe(ler(chave, outroCorrespondente))).message).toContain('PROCESSO_NAO_ENCONTRADO')
		})
	})
})
