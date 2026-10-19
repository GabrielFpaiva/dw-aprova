import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { MockClienteRepository } from '@cliente/repositories'
import { MockDocumentoRepository } from '@documento/repositories'
import { MockUnidadeRepository } from '@estoque/repositories'
import { EtapaFinanceiro } from '@financeiro/enums'
import { MockFinanceiroRepository } from '@financeiro/repositories'
import { MockFollowUpRepository } from '@followup/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { Papel } from '@shared/auth'
import { MockDocumentoStorage } from '@shared/storage'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import { erroDe } from '@test/support/erro'
import {
	anexarPrimeiraLevaEm,
	anexarSegundaLevaEm,
	comRendaFormal,
	subirPdf,
	valores,
} from '@test/support/financiamento'
import { ZodError } from 'zod'
import { chaveDoFormulario } from '../entities'
import { Banco, EtapaProcesso, SituacaoNoApp } from '../enums'
import {
	MockProcessoCaixaRepository,
	MockRetornoCaixaRepository,
	MockSimulacaoRepository,
} from '../repositories'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	ObterMeuFinanciamento,
	ObterProcesso,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from './index'

const id = () => crypto.randomUUID()
const dono = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const numeros = valores
describe('financiamento · usecases', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		ss: MockSimulacaoRepository,
		rs: MockRetornoCaixaRepository,
		storage: MockDocumentoStorage,
		fs: MockFinanceiroRepository,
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
		rs = new MockRetornoCaixaRepository(ps, ns)
		fs = new MockFinanceiroRepository()
		n = Negociacao.criar({
			clienteId: id(),
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: dono.usuario.id,
		})
		await ns.save(n)
		// A renda, o estado civil e as duas levas aprovadas: a análise, o aceite e o envio as conferem (tasks 45 e 105).
		cs = new MockClienteRepository()
		ds = new MockDocumentoRepository()
		await cs.save(comRendaFormal(n.clienteId.value))
		await anexarPrimeiraLevaEm(ds, n.clienteId.value, n.id.value)
		await anexarSegundaLevaEm(ds, n.clienteId.value, n.id.value)
	})
	const abrir = () =>
		new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
			{ negociacaoId: n.id.value },
			dono,
		)
	/** A simulação espera a análise de crédito aprovada (task 65). */
	const simular = async (id: string) => {
		await new RegistrarAnaliseDeCredito(
			ps,
			ns,
			new MockFollowUpRepository(),
			new MockDocumentoStorage(),
			cs,
			ds,
		).execute({ id, resultado: 'APROVADO_30' }, dono)
		return new RegistrarSimulacao(ps, ns, ss, storage).execute(
			{ id, ...numeros, pdf: subirPdf(storage, id) },
			dono,
		)
	}
	/** Os marcos 2 e 4 da task 03, direto na entidade: o envio só sai com o assinado recebido. */
	const assinar = async (id: string) => {
		const p = (await ps.findById(id))!
		p.liberarFormulario(chaveDoFormulario(id, crypto.randomUUID()), dono.usuario.id)
		p.registrarAssinadoRecebido(dono.usuario.id)
		await ps.salvar(p)
	}
	const analisar = async () => {
		const { id } = await abrir()
		await simular(id)
		await new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id }, corretor)
		await assinar(id)
		await new RegistrarEnvioACaixa(ps, ns, cs, ds).execute(
			{ id, protocolo: '123', enviadoEm: new Date(), banco: 'CAIXA' },
			dono,
		)
		await new AvancarEtapaBancaria(ps, ns, rs).execute({ id }, dono)
		return id
	}
	const retorno = (id: string, tipo: string) =>
		new RegistrarRetorno(ps, ns, rs, fs).execute(
			{ id, tipo, abrePendencia: tipo === 'INCONFORMIDADE', descricao: 'Resposta', recebidoEm: new Date() },
			dono,
		)
	it('cada passo do processo deixa evento no cliente da negociação, e abrir registra também a etapa', async () => {
		const id = await analisar()
		const clienteId = n.clienteId.value

		for (const acao of [
			'abrir_processo_caixa',
			'registrar_analise_de_credito',
			'registrar_simulacao',
			'registrar_aceite_da_simulacao',
			'registrar_envio_a_caixa',
			'avancar_etapa_bancaria',
		]) {
			expect((await eventosDe(acao))[0]).toMatchObject({
				entidade: 'processo_caixa',
				entidadeId: id,
				clienteId,
			})
		}
		expect((await eventosDe('registrar_envio_a_caixa'))[0]?.dados).toMatchObject({
			protocolo: '123',
			banco: 'CAIXA',
		})
		// A negociação empurrada por `abrir` fica registrada como ela mesma, na mesma transação.
		expect((await eventosDe('avancar_etapa'))[0]).toMatchObject({
			entidadeId: n.id.value,
			dados: { de: EtapaNegociacao.INICIADA, para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO },
		})
	})

	/** Task 33: o banco do envio é obrigatório, fica no processo e no evento. */
	describe('o banco do envio (task 33)', () => {
		const ateOEnvio = async () => {
			const { id } = await abrir()
			await simular(id)
			await new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id }, corretor)
			await assinar(id)
			return id
		}
		const enviar = (input: Record<string, unknown>) =>
			new RegistrarEnvioACaixa(ps, ns, cs, ds).execute(input as never, dono)

		it('sem banco, ou com um fora da lista, a entrada é recusada e o processo não anda', async () => {
			const id = await ateOEnvio()
			for (const banco of [undefined, 'NUBANK', 'caixa'])
				expect(await erroDe(enviar({ id, protocolo: '123', enviadoEm: new Date(), banco }))).toBeInstanceOf(
					ZodError,
				)
			expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.AGUARDANDO_ASSINATURA)
		})

		it('com banco, o processo e o evento de auditoria levam o banco', async () => {
			const id = await ateOEnvio()
			await enviar({ id, protocolo: '123', enviadoEm: new Date(), banco: 'BANCO_DO_BRASIL' })
			expect((await ps.findById(id))?.banco).toBe(Banco.BANCO_DO_BRASIL)
			expect((await eventosDe('registrar_envio_a_caixa'))[0]?.dados).toMatchObject({
				protocolo: '123',
				banco: 'BANCO_DO_BRASIL',
			})
		})
	})

	it('abre e empurra a negociação; app sem simulação tem valores nulos', async () => {
		await abrir()
		expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(
			await new ObterMeuFinanciamento(ps, ss).execute({}, { clienteId: n.clienteId.value }),
		).toMatchObject({ situacao: 'EM_ANDAMENTO', valorUnidade: null, entrada: null, parcelaEstimada: null })
	})
	it('não deixa outro correspondente ler nem gravar', async () => {
		const { id } = await abrir()
		const estranho = { usuario: { ...dono.usuario, id: crypto.randomUUID() } }
		expect((await erroDe(new ObterProcesso(ps, ns, ss, rs).execute({ id }, estranho))).message).toContain(
			'PROCESSO_NAO_ENCONTRADO',
		)
		expect(
			(
				await erroDe(
					new RegistrarSimulacao(ps, ns, ss, storage).execute(
						{ id, ...numeros, pdf: subirPdf(storage, id) },
						estranho,
					),
				)
			).message,
		).toContain('PROCESSO_NAO_ENCONTRADO')
	})
	/** Corrigido pelo corretor não é reenviado: quem reenvia, e leva de volta à análise, é o correspondente. */
	it('a correção do corretor não reenvia: o processo espera o correspondente em INCONFORME', async () => {
		const id = await analisar()
		const a = await retorno(id, 'INCONFORMIDADE')
		const b = await retorno(id, 'INCONFORMIDADE')
		const resolver = new ResolverPendencia(ps, ns, rs)
		const reenviar = () => new AvancarEtapaBancaria(ps, ns, rs).execute({ id }, dono)
		await resolver.execute({ id, retornoId: a.id }, corretor)
		// Com uma correção do corretor ainda aberta, reenviar a esconderia da fila dele.
		expect((await erroDe(reenviar())).message).toContain('CORRECAO_EM_ABERTO')
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.INCONFORME)
		await resolver.execute({ id, retornoId: b.id }, corretor)
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.INCONFORME)
		await reenviar()
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.EM_ANALISE)
		expect((await erroDe(resolver.execute({ id, retornoId: b.id }, dono))).message).toContain(
			'PENDENCIA_JA_RESOLVIDA',
		)
	})
	/** Anexo B, item 35: conformidade com a correção do corretor aberta encerrava com ela viva. */
	it('conformidade com correção do corretor aberta é recusada; resolvida, encerra', async () => {
		const id = await analisar()
		const exigencia = await retorno(id, 'INCONFORMIDADE')
		expect((await erroDe(retorno(id, 'CONFORMIDADE'))).message).toContain('CORRECAO_EM_ABERTO')
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.INCONFORME)
		expect(await rs.listarDoProcesso(id)).toHaveLength(1)
		await new ResolverPendencia(ps, ns, rs).execute({ id, retornoId: exigencia.id }, corretor)
		await retorno(id, 'CONFORMIDADE')
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
	})
	it('inconformidade que o correspondente mesmo corrige não trava a conformidade', async () => {
		const id = await analisar()
		await new RegistrarRetorno(ps, ns, rs, fs).execute(
			{
				id,
				tipo: 'INCONFORMIDADE',
				abrePendencia: false,
				descricao: 'Falta assinatura',
				recebidoEm: new Date(),
			},
			dono,
		)
		await retorno(id, 'CONFORMIDADE')
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
	})
	it('registrar retorno e resolver pendência deixam evento, sem o texto livre do retorno', async () => {
		const id = await analisar()
		const exigencia = await retorno(id, 'INCONFORMIDADE')
		await new ResolverPendencia(ps, ns, rs).execute({ id, retornoId: exigencia.id }, dono)

		const [registrado] = await eventosDe('registrar_retorno')
		expect(registrado).toMatchObject({
			entidadeId: id,
			clienteId: n.clienteId.value,
			dados: { tipoRetorno: 'INCONFORMIDADE' },
		})
		expect(JSON.stringify(registrado?.dados)).not.toContain('Resposta')
		expect((await eventosDe('resolver_pendencia'))[0]).toMatchObject({
			entidadeId: id,
			dados: { retornoId: exigencia.id, etapa: EtapaProcesso.INCONFORME },
		})
	})
	/** Task 68: o financeiro da negociação nasce na conformidade, aguardando a prefeitura. */
	it('em conformidade abre o financeiro da negociação; não estar em conformidade, não', async () => {
		const id = await analisar()
		await new RegistrarRetorno(ps, ns, rs, fs).execute(
			{
				id,
				tipo: 'INCONFORMIDADE',
				abrePendencia: false,
				descricao: 'Falta assinatura',
				recebidoEm: new Date(),
			},
			dono,
		)
		expect(await fs.daNegociacao(n.id.value)).toBeNull()

		await retorno(id, 'CONFORMIDADE')

		const financeiro = await fs.daNegociacao(n.id.value)
		expect(financeiro?.etapa).toBe(EtapaFinanceiro.AGUARDANDO_PREFEITURA)
		expect(financeiro?.toProps().processoId).toBe(id)
		const eventos = await eventosDe('registrar_retorno')
		expect(eventos.map(e => e.dados.financeiroId)).toContain(financeiro?.id.value)
		expect(eventos.find(e => e.dados.tipoRetorno === 'INCONFORMIDADE')?.dados).not.toHaveProperty(
			'financeiroId',
		)
	})
	it('em conformidade encerra o processo, não mexe na venda, e o app enxerga o desfecho', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
		expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(
			(await new ObterMeuFinanciamento(ps, ss).execute({}, { clienteId: n.clienteId.value })).situacao,
		).toBe(SituacaoNoApp.CONFORME)
		expect(
			(
				await erroDe(
					new RegistrarSimulacao(ps, ns, ss, storage).execute(
						{ id, ...numeros, pdf: subirPdf(storage, id) },
						dono,
					),
				)
			).message,
		).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
	})
	it('não anexa retorno de transição inválida', async () => {
		const { id } = await abrir()
		expect((await erroDe(retorno(id, 'CONFORMIDADE'))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		expect(await rs.listarDoProcesso(id)).toHaveLength(0)
	})
	it('app ignora clienteId recebido no corpo e exige a identidade do contexto', async () => {
		await abrir()
		const uc = new ObterMeuFinanciamento(ps, ss)
		expect((await erroDe(uc.execute({ clienteId: n.clienteId.value }))).message).toContain('NAO_AUTENTICADO')
		expect(
			(await erroDe(uc.execute({ clienteId: n.clienteId.value }, { clienteId: id() }))).message,
		).toContain('PROCESSO_NAO_ENCONTRADO')
	})
	describe('abrir pelo corretor e pela sinalização (fase 1D)', () => {
		const abrirComo = (negociacaoId: string, ctx: ExecutionContext) =>
			new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).execute(
				{ negociacaoId },
				ctx,
			)
		const naSinalizacao = (
			negociacaoId: string,
			correspondenteId: string,
			ctx: ExecutionContext,
			substitui: string | null = null,
		) =>
			new AbrirProcessoCaixa(ps, ns, new AvancarEtapa(ns, new MockUnidadeRepository())).naSinalizacao(
				negociacaoId,
				correspondenteId,
				ctx,
				substitui,
			)
		/** A negociação como `IniciarNegociacao` a deixa desde a 1D: sem correspondente. */
		const semCorrespondente = async () => {
			const semDono = Negociacao.criar({
				clienteId: id(),
				unidadeId: id(),
				interesseId: id(),
				corretorId: corretor.usuario.id,
				correspondenteId: null,
			})
			await ns.save(semDono)
			return semDono.id.value
		}

		/** Decidido na review interna de 24/09: o corretor abre sempre pela sinalização. */
		it('o corretor não abre direto, com ou sem correspondente, e nada nasce', async () => {
			const semDono = await semCorrespondente()

			for (const negociacaoId of [n.id.value, semDono]) {
				expect((await erroDe(abrirComo(negociacaoId, corretor))).message).toContain('USE_A_SINALIZACAO')
				expect(await ps.findVivoDaNegociacao(negociacaoId)).toBeNull()
				expect((await ns.findById(negociacaoId))?.etapa).toBe(EtapaNegociacao.INICIADA)
			}
			expect(await eventosDe('abrir_processo_caixa')).toHaveLength(0)
		})

		it('o correspondente da negociação continua abrindo direto', async () => {
			const { id: processoId } = await abrirComo(n.id.value, dono)

			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.DOCUMENTOS_RECEBIDOS)
			expect((await ns.findById(n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		})

		it('pela sinalização, atribui o correspondente e avança a negociação', async () => {
			const semDono = await semCorrespondente()

			const { id: processoId } = await naSinalizacao(semDono, dono.usuario.id, corretor)

			const negociacao = await ns.findById(semDono)
			expect(negociacao?.correspondenteId?.value).toBe(dono.usuario.id)
			expect(negociacao?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
			expect((await ps.findVivoDaNegociacao(semDono))?.id.value).toBe(processoId)
			expect((await eventosDe('abrir_processo_caixa'))[0]).toMatchObject({ entidadeId: processoId })
		})

		it('pela sinalização, quem já tem correspondente fica com ele', async () => {
			await naSinalizacao(n.id.value, id(), corretor)

			expect((await ns.findById(n.id.value))?.correspondenteId?.value).toBe(dono.usuario.id)
		})

		it('pela sinalização, troca só o correspondente que ela mandou substituir', async () => {
			const novo = id()
			await naSinalizacao(n.id.value, novo, corretor, dono.usuario.id)
			expect((await ns.findById(n.id.value))?.correspondenteId?.value).toBe(novo)

			// Travada, a negociação está com outro, não com o que a sinalização viu: uma redistribuição no meio fica.
			const redistribuida = await semCorrespondente()
			const negociacao = await ns.findById(redistribuida)
			negociacao?.atribuirCorrespondente(dono.usuario.id)
			if (negociacao) await ns.save(negociacao)
			await naSinalizacao(redistribuida, novo, corretor, id())
			expect((await ns.findById(redistribuida))?.correspondenteId?.value).toBe(dono.usuario.id)
		})

		it('a entrada da sinalização é só do corretor, e o Gerente não abre', async () => {
			const semDono = await semCorrespondente()
			expect((await erroDe(naSinalizacao(semDono, dono.usuario.id, dono))).message).toContain(
				'NAO_AUTORIZADO',
			)

			const gerenteDaCasa = { usuario: { id: id(), email: 'gerente@dw.com', papel: Papel.GERENTE } }
			expect((await erroDe(abrirComo(n.id.value, gerenteDaCasa))).message).toContain('NAO_AUTORIZADO')
		})

		it('o corretor de outra carteira não abre pela sinalização', async () => {
			const semDono = await semCorrespondente()
			const estranho = { usuario: { ...corretor.usuario, id: id() } }

			expect((await erroDe(naSinalizacao(semDono, dono.usuario.id, estranho))).message).toContain(
				'NEGOCIACAO_NAO_ENCONTRADA',
			)
		})
	})
})
