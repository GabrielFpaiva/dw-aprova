import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockFollowUpRepository } from '@followup/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { abrirProcessoCom, comAsLevasAprovadas, valores } from '@test/support/financiamento'
import { chaveDoFormulario } from '../entities'
import { Banco, EtapaProcesso } from '../enums'
import { MockLeitorDeSimulacaoCaixa } from '../objects/leitor'
import { MockProcessoCaixaRepository, MockSimulacaoRepository } from '../repositories'
import {
	IniciarPdfDaSimulacao,
	LerPdfDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarSimulacao,
} from './index'

const id = () => crypto.randomUUID()
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const outroCorrespondente = { usuario: { id: id(), email: 'o@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: id(), email: 'x@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: id(), email: 'd@dw.com', papel: Papel.GERENTE } }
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
		processoId = (await abrirProcessoCom(ps, ns).execute({ negociacaoId: n.id.value }, correspondente)).id
		// A simulação espera a análise de crédito aprovada (task 65).
		await new RegistrarAnaliseDeCredito(
			ps,
			ns,
			new MockFollowUpRepository(),
			new MockDocumentoStorage(),
			...(await comAsLevasAprovadas(n)),
		).execute({ id: processoId, resultado: 'APROVADO_30' }, correspondente)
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
		/** Task 66 (decisão 8 da reunião de 29/09): o corretor simula na carteira dele. */
		/** A gerente simula no lugar do correspondente desde 21/12; o Financeiro, não. */
		it('o correspondente e o corretor da negociação; outro de cada um não acha o processo, e o Financeiro não simula', async () => {
			expect((await iniciar(corretor)).chave).toStartWith(`simulacao/${processoId}/`)
			expect((await erroDe(iniciar(outroCorrespondente))).message).toContain('PROCESSO_NAO_ENCONTRADO')
			expect((await erroDe(iniciar(outroCorretor))).message).toContain('PROCESSO_NAO_ENCONTRADO')
			expect(
				(await erroDe(iniciar({ usuario: { ...gerente.usuario, papel: Papel.FINANCEIRO } }))).message,
			).toContain('NAO_AUTORIZADO')
			expect((await iniciar(gerente)).chave).toStartWith(`simulacao/${processoId}/`)
		})
		it('pelo corretor, o evento guarda o papel dele', async () => {
			await iniciar(corretor)
			const [evento] = await eventosDe('iniciar_pdf_da_simulacao')
			expect(evento).toMatchObject({ autorId: corretor.usuario.id, autorPapel: Papel.CORRETOR })
		})
		it('processo encerrado não recebe simulação nova', async () => {
			const p = await ps.findById(processoId)
			p!.cancelar()
			await ps.salvar(p!)
			expect((await erroDe(iniciar())).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		})
		/**
		 * Decisões da supertask de 29/09, item 1 (task 03): o banco mudou as condições depois do aceite. Desde a
		 * task 87 (08/10) a volta é o "Refazer simulação", com motivo: sem ele, depois do aceite nem a URL de
		 * envio do PDF sai. Depois do envio ao banco, não há volta.
		 */
		it('depois do aceite o PDF novo espera o Refazer; depois do envio ao banco, não sobe', async () => {
			const p = await ps.findById(processoId)
			p!.registrarSimulacao()
			p!.registrarAceite(corretor.usuario.id)
			await ps.salvar(p!)
			expect((await erroDe(iniciar())).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
			p!.refazerSimulacao()
			await ps.salvar(p!)
			expect(await iniciar()).toHaveProperty('chave')
			p!.registrarAceite(corretor.usuario.id)
			p!.liberarFormulario(chaveDoFormulario(processoId, id()), correspondente.usuario.id)
			p!.registrarAssinadoRecebido(correspondente.usuario.id)
			p!.registrarEnvio('P-1', new Date(), Banco.CAIXA)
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
				total: 31,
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
		it('o correspondente e o corretor da negociação leem; os outros não acham o processo', async () => {
			const { chave } = await iniciar(corretor)
			subir(chave)
			leitor.resultado = { campos: { valorUnidade: valores.valorUnidade }, naoEncontrados: [] }
			expect((await ler(chave, corretor)).campos).toEqual({ valorUnidade: valores.valorUnidade })
			expect((await erroDe(ler(chave, outroCorrespondente))).message).toContain('PROCESSO_NAO_ENCONTRADO')
			expect((await erroDe(ler(chave, outroCorretor))).message).toContain('PROCESSO_NAO_ENCONTRADO')
			expect(
				(await erroDe(ler(chave, { usuario: { ...gerente.usuario, papel: Papel.FINANCEIRO } }))).message,
			).toContain('NAO_AUTORIZADO')
			expect(leitor.lidos).toHaveLength(1)
		})
	})
	describe('passo 5 · RegistrarSimulacao', () => {
		const registrar = (corpo: Record<string, unknown>, para = processoId, quem = correspondente) =>
			new RegistrarSimulacao(ps, ns, ss, storage).execute({ ...valores, id: para, ...corpo }, quem)
		const subido = async () => {
			const { chave } = await iniciar()
			subir(chave)
			return chave
		}

		it('grava o que o correspondente conferiu, com o PDF preso à simulação', async () => {
			const chave = await subido()
			const { id: simulacaoId } = await registrar({ pdf: chave, entrada: '12000.00' })
			const s = (await ss.findById(simulacaoId))?.toProps()
			expect(s).toMatchObject({ entrada: '12000.00', itemProduto: valores.itemProduto, processoId })
			expect(s?.pdf).toEqual({ chave, tipo: 'application/pdf', tamanhoBytes: PDF.byteLength })
			const [evento] = await eventosDe('registrar_simulacao')
			expect(evento?.dados).toEqual({ etapa: 'SIMULACAO', comPdf: true })
		})

		it('o PDF subido no processo do cliente A nunca vira a simulação do cliente B', async () => {
			const chaveDeA = await subido()
			const b = Negociacao.criar({
				clienteId: id(),
				unidadeId: id(),
				interesseId: id(),
				corretorId: corretor.usuario.id,
				correspondenteId: correspondente.usuario.id,
			})
			await ns.save(b)
			const { id: processoDeB } = await abrirProcessoCom(ps, ns).execute(
				{ negociacaoId: b.id.value },
				correspondente,
			)
			await new RegistrarAnaliseDeCredito(
				ps,
				ns,
				new MockFollowUpRepository(),
				new MockDocumentoStorage(),
				...(await comAsLevasAprovadas(b)),
			).execute({ id: processoDeB, resultado: 'APROVADO_30' }, correspondente)
			expect((await erroDe(registrar({ pdf: chaveDeA }, processoDeB))).message).toContain('PDF_INVALIDO')
			expect(await ss.listarDoProcesso(processoDeB)).toHaveLength(0)
		})

		/**
		 * Task 03, decisão 1 de 29/09: a simulação nova depois do aceite desfaz o aceite e pede outro. Desde a
		 * task 87 (08/10) a volta vem antes, pelo "Refazer simulação"; sem ele a simulação nova é recusada.
		 */
		it('depois do aceite a simulação nova espera o Refazer, e então entra sem o aceite antigo', async () => {
			const aceita = await registrar({ pdf: await subido() })
			const tardia = await subido()
			const p = await ps.findById(processoId)
			p!.registrarAceite(corretor.usuario.id)
			await ps.salvar(p!)
			expect((await erroDe(registrar({ pdf: tardia }))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
			p!.refazerSimulacao()
			await ps.salvar(p!)
			const nova = await registrar({ pdf: tardia })
			expect((await ss.listarDoProcesso(processoId)).map(s => s.id.value).sort()).toEqual(
				[aceita.id, nova.id].sort(),
			)
			const depois = await ps.findById(processoId)
			expect(depois?.etapa).toBe(EtapaProcesso.SIMULACAO)
			expect(depois?.marcos.aceite).toBeNull()
		})

		it('PDF que não subiu', async () => {
			const { chave } = await iniciar()
			expect((await erroDe(registrar({ pdf: chave }))).message).toContain('PDF_NAO_ENVIADO')
		})

		/** Task 66: as mesmas regras do correspondente, e o evento diz que foi o corretor. */
		it('o corretor da negociação registra, com o papel dele no evento', async () => {
			const { chave } = await iniciar(corretor)
			subir(chave)
			const { id: simulacaoId } = await registrar({ pdf: chave }, processoId, corretor)
			expect((await ss.findById(simulacaoId))?.toProps()).toMatchObject({
				processoId,
				registradaPor: corretor.usuario.id,
			})
			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.SIMULACAO)
			const [evento] = await eventosDe('registrar_simulacao')
			expect(evento).toMatchObject({
				autorId: corretor.usuario.id,
				autorPapel: Papel.CORRETOR,
				dados: { etapa: 'SIMULACAO', comPdf: true },
			})
		})

		it('outro corretor não acha o processo, e nada é gravado', async () => {
			const chave = await subido()
			expect((await erroDe(registrar({ pdf: chave }, processoId, outroCorretor))).message).toContain(
				'PROCESSO_NAO_ENCONTRADO',
			)
			expect(await ss.listarDoProcesso(processoId)).toHaveLength(0)
		})

		/** Task 87: depois do aceite o corretor não simula mais; a volta é do correspondente, pelo Refazer. */
		it('o corretor não simula depois do aceite; depois do Refazer, sim, com as mesmas regras', async () => {
			await registrar({ pdf: await subido() })
			const tardia = await subido()
			const p = await ps.findById(processoId)
			p!.registrarAceite(corretor.usuario.id)
			await ps.salvar(p!)
			expect((await erroDe(registrar({ pdf: tardia }, processoId, corretor))).message).toContain(
				'TRANSICAO_DE_PROCESSO_INVALIDA',
			)
			p!.refazerSimulacao()
			await ps.salvar(p!)
			await registrar({ pdf: tardia }, processoId, corretor)
			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.SIMULACAO)
		})

		it('negociação encerrada: o corretor não simula', async () => {
			const chave = await subido()
			const n = await ns.findById((await ps.findById(processoId))!.negociacaoId.value)
			n!.cancelar('desistiu', 30)
			await ns.save(n!)
			expect((await erroDe(registrar({ pdf: chave }, processoId, corretor))).message).toContain(
				'NEGOCIACAO_ENCERRADA',
			)
		})

		it('o "Salvar" repetido com o mesmo arquivo não grava duas simulações', async () => {
			const chave = await subido()
			await registrar({ pdf: chave })
			expect((await erroDe(registrar({ pdf: chave }))).message).toContain('PDF_JA_USADO')
			expect(await ss.listarDoProcesso(processoId)).toHaveLength(1)
		})

		it('sem o PDF da Caixa não há simulação (em aberto 1: o PDF é obrigatório)', async () => {
			const { pdf: _sem, ...semPdf } = { ...valores, pdf: undefined }
			expect(
				await erroDe(
					new RegistrarSimulacao(ps, ns, ss, storage).execute({ ...semPdf, id: processoId }, correspondente),
				),
			).toBeInstanceOf(Error)
			expect(await ss.listarDoProcesso(processoId)).toHaveLength(0)
		})

		it('valor mal formado é recusado pela entidade, com o campo, do mesmo jeito que o digitado', async () => {
			const chave = await subido()
			expect(await erroDe(registrar({ pdf: chave, valorAvaliacao: 'R$ 1.234,56' }))).toMatchObject({
				code: 'SIMULACAO_INVALIDA',
				details: { campo: 'valorAvaliacao' },
			})
		})
	})
})
