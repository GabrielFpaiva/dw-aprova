import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { MockFollowUpRepository } from '@followup/repositories'
import { Negociacao } from '@negociacao/entities'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { MockDocumentoStorage } from '@shared/storage'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import { subirPdf, valores } from '@test/support/financiamento'
import { EtapaProcesso } from '../enums'
import { MockProcessoCaixaRepository, MockSimulacaoRepository } from '../repositories'
import {
	AbrirProcessoCaixa,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarSimulacao,
} from './index'

const id = () => crypto.randomUUID()
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const T = TipoDocumento

/**
 * Task 45, opção A (Gabriel, 12/10): o aceite espera a primeira leva completa, pela mesma conta da
 * sinalização (`exigencias('PRIMEIRA', perfil)` e `oQueFalta`), e desde a task 105 aprovada
 * (`oQueFaltaAprovar`). A análise de crédito já exigiu a leva aprovada, e o aprovado não volta atrás: com
 * o processo em `SIMULACAO`, faltar documento quer dizer que a renda mudou e passou a pedir outro.
 */
describe('financiamento · o aceite espera a primeira leva (task 45)', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		cs: MockClienteRepository,
		ds: MockDocumentoRepository,
		n: Negociacao,
		clienteId: string,
		processoId: string

	const comRenda = (tipo: TipoRenda | null) =>
		cs.save(
			Cliente.restore({
				id: clienteId,
				cpf: '52998224725',
				nome: 'Ana Paula',
				email: null,
				telefone: null,
				corretorId: corretor.usuario.id,
				renda: tipo ? { tipo, valorMensalCentavos: null } : null,
			}),
		)

	const anexar = async (tipo: TipoDocumento, situacao: 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO') => {
		const d = Documento.criar({
			clienteId,
			negociacaoId: n.id.value,
			tipo,
			origem: OrigemDocumento.WHATSAPP,
			nomeArquivo: 'arquivo.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: corretor.usuario.id,
			tentativa: 1,
		})
		d.confirmarEnvio()
		if (situacao === 'APROVADO') d.aprovar(correspondente.usuario.id)
		if (situacao === 'DEVOLVIDO') d.devolver(correspondente.usuario.id, 'ilegível')
		await ds.save(d)
	}

	const aceitar = () => new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id: processoId }, corretor)
	/** O código e o contexto da recusa. */
	const recusa = async () => {
		const erro = (await erroDe(aceitar())) as Error & { code?: string; details?: unknown }
		return { code: erro.code, details: erro.details }
	}

	beforeEach(async () => {
		await truncar(['evento_auditoria'])
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		cs = new MockClienteRepository()
		ds = new MockDocumentoRepository()
		clienteId = id()
		await comRenda(TipoRenda.INFORMAL)
		n = Negociacao.criar({
			clienteId,
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: correspondente.usuario.id,
		})
		await ns.save(n)
		// A primeira leva do informal, aprovada: o que a análise de crédito exige (task 105).
		await anexar(T.RG_CPF, 'APROVADO')
		await anexar(T.COMPROVANTE_RESIDENCIA, 'APROVADO')
		await anexar(T.EXTRATO_BANCARIO, 'APROVADO')
		;({ id: processoId } = await new AbrirProcessoCaixa(
			ps,
			ns,
			new AvancarEtapa(ns, new MockUnidadeRepository()),
		).execute({ negociacaoId: n.id.value }, correspondente))
		await new RegistrarAnaliseDeCredito(
			ps,
			ns,
			new MockFollowUpRepository(),
			new MockDocumentoStorage(),
			cs,
			ds,
		).execute({ id: processoId, resultado: 'APROVADO_30' }, correspondente)
		const storage = new MockDocumentoStorage()
		await new RegistrarSimulacao(ps, ns, new MockSimulacaoRepository(), storage).execute(
			{ id: processoId, ...valores, pdf: subirPdf(storage, processoId) },
			correspondente,
		)
	})

	it('com a primeira leva aprovada, aceita', async () => {
		expect(await aceitar()).toEqual({ etapa: EtapaProcesso.AGUARDANDO_ASSINATURA })
		expect(await eventosDe('registrar_aceite_da_simulacao')).toHaveLength(1)
	})

	it('a renda trocada para as duas pede os contracheques: sem eles, a anexar; em revisão, a aprovar; aprovados, aceita', async () => {
		await comRenda(TipoRenda.FORMAL_E_INFORMAL)
		await anexar(T.CONTRACHEQUE, 'APROVADO')

		expect(await recusa()).toEqual({
			code: 'DOCUMENTACAO_INCOMPLETA',
			details: { faltam: [{ tipo: T.CONTRACHEQUE, faltam: 1 }] },
		})
		expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.SIMULACAO)
		expect(await eventosDe('registrar_aceite_da_simulacao')).toHaveLength(0)

		await anexar(T.CONTRACHEQUE, 'AGUARDANDO_REVISAO')
		expect(await recusa()).toEqual({
			code: 'DOCUMENTOS_NAO_APROVADOS',
			details: { faltam: [{ tipo: T.CONTRACHEQUE, faltam: 1 }] },
		})

		await anexar(T.CONTRACHEQUE, 'APROVADO')
		expect(await aceitar()).toEqual({ etapa: EtapaProcesso.AGUARDANDO_ASSINATURA })
	})

	it('a segunda leva (certidão e FGTS) não trava o aceite: ela é do envio ao banco', async () => {
		await comRenda(TipoRenda.FORMAL_E_INFORMAL)
		await anexar(T.CONTRACHEQUE, 'APROVADO')
		await anexar(T.CONTRACHEQUE, 'APROVADO')

		expect(await aceitar()).toEqual({ etapa: EtapaProcesso.AGUARDANDO_ASSINATURA })
	})

	it('sem renda declarada recusa como a sinalização: sem ela não se sabe se a leva pede contracheque', async () => {
		await comRenda(null)

		expect(await recusa()).toEqual({ code: 'RENDA_NAO_DECLARADA', details: undefined })
		expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.SIMULACAO)
	})
})
