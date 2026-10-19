import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { EstadoDoFollowUp, MotivoDoFollowUp } from '@followup/enums'
import { diaNoNegocio, somarDias } from '@followup/objects'
import { MockFollowUpRepository } from '@followup/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import {
	anexarPrimeiraLevaEm,
	comRendaFormal,
	documentoAprovado,
	documentoChegado,
	subirPdf,
	valores,
} from '@test/support/financiamento'
import { EtapaProcesso as E, ResultadoAnaliseCredito as R } from '../enums'
import { MockProcessoCaixaRepository, MockSimulacaoRepository } from '../repositories'
import { AbrirProcessoCaixa, RegistrarAnaliseDeCredito, RegistrarSimulacao } from './index'

const id = () => crypto.randomUUID()
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const gerente = { usuario: { id: id(), email: 'g@dw.com', papel: Papel.GERENTE } }

/**
 * Task 65 · a análise de crédito como etapa do processo (decisão 7 da reunião de 29/09): registra o
 * Gerente ou o correspondente da negociação; o corretor não. Aprovado segue para a simulação;
 * recusado e condicionado encerram o processo.
 */
describe('financiamento · RegistrarAnaliseDeCredito', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		ss: MockSimulacaoRepository,
		storage: MockDocumentoStorage,
		fs: MockFollowUpRepository,
		cs: MockClienteRepository,
		ds: MockDocumentoRepository,
		n: Negociacao
	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		ss = new MockSimulacaoRepository()
		storage = new MockDocumentoStorage()
		fs = new MockFollowUpRepository()
		cs = new MockClienteRepository()
		ds = new MockDocumentoRepository()
		n = Negociacao.criar({
			clienteId: id(),
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: correspondente.usuario.id,
		})
		await ns.save(n)
		// A renda declarada e a primeira leva aprovada pelo correspondente: o que a análise confere (task 105).
		await cs.save(comRendaFormal(n.clienteId.value))
		await anexarPrimeiraLevaEm(ds, n.clienteId.value, n.id.value)
	})
	const abrir = async () =>
		(
			await new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
				{ negociacaoId: n.id.value },
				correspondente,
			)
		).id
	const registrar = (
		processoId: string,
		resultado: string,
		quem: { usuario: typeof correspondente.usuario } = correspondente,
		condicao?: string | null,
	) =>
		new RegistrarAnaliseDeCredito(ps, ns, fs, storage, cs, ds).execute(
			{ id: processoId, resultado, condicao } as never,
			quem,
		)
	const simular = (processoId: string) =>
		new RegistrarSimulacao(ps, ns, ss, storage).execute(
			{ id: processoId, ...valores, pdf: subirPdf(storage, processoId) },
			correspondente,
		)

	it('o correspondente aprova: o processo vai à análise de crédito, com o resultado e o evento', async () => {
		const processoId = await abrir()
		expect(await registrar(processoId, R.APROVADO_30)).toEqual({ etapa: E.ANALISE_CREDITO })
		const p = await ps.findById(processoId)
		expect(p?.etapa).toBe(E.ANALISE_CREDITO)
		expect(p?.credito).toMatchObject({
			resultado: R.APROVADO_30,
			condicao: null,
			por: correspondente.usuario.id,
		})
		const [evento] = await eventosDe('registrar_analise_de_credito')
		expect(evento).toMatchObject({
			entidade: 'processo_caixa',
			entidadeId: processoId,
			clienteId: n.clienteId.value,
			dados: { etapa: E.ANALISE_CREDITO, resultado: R.APROVADO_30 },
		})
	})

	it('o Gerente registra também, em qualquer negociação', async () => {
		const processoId = await abrir()
		expect(await registrar(processoId, R.APROVADO_25, gerente)).toEqual({ etapa: E.ANALISE_CREDITO })
		expect((await ps.findById(processoId))?.credito?.por).toBe(gerente.usuario.id)
	})

	it('o corretor não registra: 403, e o processo fica onde estava', async () => {
		const processoId = await abrir()
		expect((await erroDe(registrar(processoId, R.APROVADO_30, corretor))).message).toContain('NAO_AUTORIZADO')
		expect((await ps.findById(processoId))?.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
	})

	it('outro correspondente não alcança o processo', async () => {
		const processoId = await abrir()
		const estranho = { usuario: { ...correspondente.usuario, id: id() } }
		expect((await erroDe(registrar(processoId, R.APROVADO_30, estranho))).message).toContain(
			'PROCESSO_NAO_ENCONTRADO',
		)
	})

	it('recusado encerra o processo; a negociação continua, e um processo novo pode ser aberto', async () => {
		const processoId = await abrir()
		expect(await registrar(processoId, R.RECUSADO)).toEqual({ etapa: E.CREDITO_NAO_APROVADO })
		const p = await ps.findById(processoId)
		expect(p?.estaVivo).toBe(false)
		expect(p?.encerradoEm).toBeInstanceOf(Date)
		expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(await abrir()).not.toBe(processoId)
	})

	it('condicionado encerra e guarda a condição; o texto não vai à auditoria', async () => {
		const processoId = await abrir()
		await registrar(processoId, R.CONDICIONADO, gerente, '  Entrada mínima de R$ 20 mil  ')
		const p = await ps.findById(processoId)
		expect(p?.etapa).toBe(E.CREDITO_NAO_APROVADO)
		expect(p?.credito?.condicao).toBe('Entrada mínima de R$ 20 mil')
		const [evento] = await eventosDe('registrar_analise_de_credito')
		expect(evento?.dados).toEqual({
			etapa: E.CREDITO_NAO_APROVADO,
			resultado: R.CONDICIONADO,
			comDescricao: false,
			comPrint: false,
			followUpId: fs.todos()[0]?.id.value,
			followUpNovo: true,
		})
		expect(JSON.stringify(evento?.dados)).not.toContain('Entrada')
	})

	it('condicionado sem condição, ou condição em outro resultado, é recusado', async () => {
		const processoId = await abrir()
		expect((await erroDe(registrar(processoId, R.CONDICIONADO))).message).toContain(
			'ANALISE_DE_CREDITO_INVALIDA',
		)
		expect((await erroDe(registrar(processoId, R.RECUSADO, correspondente, 'algo'))).message).toContain(
			'ANALISE_DE_CREDITO_INVALIDA',
		)
		expect((await ps.findById(processoId))?.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
		expect(await eventosDe('registrar_analise_de_credito')).toHaveLength(0)
	})

	it('o segundo registro é recusado: a análise é uma só', async () => {
		const processoId = await abrir()
		await registrar(processoId, R.APROVADO_30)
		expect((await erroDe(registrar(processoId, R.RECUSADO, gerente))).message).toContain(
			'TRANSICAO_DE_PROCESSO_INVALIDA',
		)
		expect((await ps.findById(processoId))?.credito?.resultado).toBe(R.APROVADO_30)
	})

	it('a simulação espera a análise de crédito, e segue depois do aprovado', async () => {
		const processoId = await abrir()
		expect((await erroDe(simular(processoId))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		await registrar(processoId, R.APROVADO_30)
		await simular(processoId)
		expect((await ps.findById(processoId))?.etapa).toBe(E.SIMULACAO)
	})

	it('negociação encerrada não recebe a análise', async () => {
		const processoId = await abrir()
		const travada = (await ns.findById(n.id.value))!
		travada.cancelar('Cliente desistiu', 30)
		await ns.save(travada)
		expect((await erroDe(registrar(processoId, R.APROVADO_30))).message).toContain('NEGOCIACAO_ENCERRADA')
	})

	describe('o follow-up mensal (task 71)', () => {
		it('recusado e condicionado agendam o follow-up do cliente para daqui a 30 dias, com o processo', async () => {
			for (const [resultado, motivo, condicao] of [
				[R.RECUSADO, MotivoDoFollowUp.CREDITO_RECUSADO, null],
				[R.CONDICIONADO, MotivoDoFollowUp.CREDITO_CONDICIONADO, 'Entrada de 20%'],
			] as const) {
				fs = new MockFollowUpRepository()
				const processoId = await abrir()
				await registrar(processoId, resultado, correspondente, condicao)

				const [f] = fs.todos()
				expect(f?.toProps()).toMatchObject({
					clienteId: n.clienteId.value,
					negociacaoId: n.id.value,
					processoId,
					motivo,
					estado: EstadoDoFollowUp.ATIVO,
					proximoContatoEm: somarDias(diaNoNegocio(new Date()), 30),
				})
			}
		})

		it('aprovado não agenda, e o evento não fala de follow-up', async () => {
			const processoId = await abrir()
			await registrar(processoId, R.APROVADO_30)
			expect(fs.todos()).toHaveLength(0)
			const [evento] = await eventosDe('registrar_analise_de_credito')
			expect(evento?.dados).toEqual({
				etapa: E.ANALISE_CREDITO,
				resultado: R.APROVADO_30,
				comDescricao: false,
				comPrint: false,
			})
		})

		it('o follow-up vivo do cliente continua; o retomado dá lugar ao novo', async () => {
			const primeiro = await abrir()
			await registrar(primeiro, R.RECUSADO)
			const [vivo] = fs.todos()

			const segundo = await abrir()
			await registrar(segundo, R.RECUSADO, gerente)
			expect(fs.todos().map(f => f.id.value)).toEqual([vivo?.id.value as string])
			expect((await eventosDe('registrar_analise_de_credito')).map(e => e.dados.followUpNovo)).toEqual([
				true,
				false,
			])

			fs.retomados.add(vivo?.id.value as string)
			const terceiro = await abrir()
			await registrar(terceiro, R.CONDICIONADO, gerente, 'Fiador')
			const [antigo, novo] = fs.todos()
			expect(antigo?.toProps()).toMatchObject({ estado: EstadoDoFollowUp.ENCERRADO, encerramento: 'RETOMOU' })
			expect(novo?.toProps()).toMatchObject({ estado: EstadoDoFollowUp.ATIVO, processoId: terceiro })
		})

		it('a análise recusada por outro motivo não deixa follow-up para trás', async () => {
			const processoId = await abrir()
			expect((await erroDe(registrar(processoId, R.RECUSADO, correspondente, 'texto'))).message).toContain(
				'ANALISE_DE_CREDITO_INVALIDA',
			)
			expect(fs.todos()).toHaveLength(0)
		})
	})

	/**
	 * Task 105 (Cauet, 19/10): "o correspondente DEVE aprovar todos os documentos". A primeira leva aprovada
	 * destrava a análise, qualquer que seja o resultado e quem registra; só o correspondente aprova.
	 */
	describe('a primeira leva aprovada (task 105)', () => {
		const clienteId = () => n.clienteId.value
		const recusa = async (processoId: string, resultado: string, quem = correspondente) => {
			const erro = (await erroDe(registrar(processoId, resultado, quem))) as Error & {
				code?: string
				details?: unknown
			}
			return { code: erro.code, details: erro.details }
		}

		it('anexada e ainda em revisão: recusa com o que falta aprovar, para o correspondente e o Gerente', async () => {
			ds = new MockDocumentoRepository()
			await anexarPrimeiraLevaEm(ds, clienteId(), n.id.value, { aprovada: false })
			await ds.save(documentoAprovado(clienteId(), n.id.value, TipoDocumento.RG_CPF))
			const processoId = await abrir()

			const esperado = {
				code: 'DOCUMENTOS_NAO_APROVADOS',
				details: {
					faltam: [
						{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, faltam: 1 },
						{ tipo: TipoDocumento.CONTRACHEQUE, faltam: 2 },
					],
				},
			}
			expect(await recusa(processoId, R.APROVADO_30)).toEqual(esperado)
			expect(await recusa(processoId, R.RECUSADO, gerente)).toEqual(esperado)
			expect((await ps.findById(processoId))?.etapa).toBe(E.DOCUMENTOS_RECEBIDOS)
			expect(await eventosDe('registrar_analise_de_credito')).toHaveLength(0)
			expect(fs.todos()).toHaveLength(0)
		})

		it('faltando documento: recusa com o que falta anexar, antes do que falta aprovar', async () => {
			ds = new MockDocumentoRepository()
			await ds.save(documentoChegado(clienteId(), n.id.value, TipoDocumento.RG_CPF))
			const processoId = await abrir()

			expect(await recusa(processoId, R.APROVADO_30)).toEqual({
				code: 'DOCUMENTACAO_INCOMPLETA',
				details: {
					faltam: [
						{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, faltam: 1 },
						{ tipo: TipoDocumento.CONTRACHEQUE, faltam: 2 },
					],
				},
			})
		})

		it('sem renda declarada: recusa como a sinalização', async () => {
			cs = new MockClienteRepository()
			const processoId = await abrir()

			expect(await recusa(processoId, R.APROVADO_30)).toEqual({
				code: 'RENDA_NAO_DECLARADA',
				details: undefined,
			})
		})
	})
})
