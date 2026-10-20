import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { Cliente } from '@cliente/entities'
import { EstadoCivil, TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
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
import {
	anexarPrimeiraLevaEm,
	anexarSegundaLevaEm,
	documentoAprovado,
	PDF_MINIMO,
	subirPdf,
	valores,
} from '@test/support/financiamento'
import { ZodError } from 'zod'
import { chaveDoFormulario } from '../entities'
import { EtapaProcesso } from '../enums'
import {
	MockProcessoCaixaRepository,
	MockRetornoCaixaRepository,
	MockSimulacaoRepository,
} from '../repositories'
import {
	AbrirProcessoCaixa,
	BaixarAssinado,
	BaixarFormulario,
	IniciarAssinado,
	IniciarFormulario,
	LiberarFormulario,
	ObterProcesso,
	RefazerSimulacao,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarAssinadoRecebido,
	RegistrarEntrevistaDaRendaInformal,
	RegistrarEnvioACaixa,
	RegistrarSimulacao,
} from './index'

const id = () => crypto.randomUUID()
const correspondente = { usuario: { id: id(), email: 'c@dw.com', papel: Papel.CORRESPONDENTE } }
const corretor = { usuario: { id: id(), email: 'r@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: id(), email: 'o@dw.com', papel: Papel.CORRETOR } }
const CPF_VALIDO = '52998224725'
/** Outro PDF, diferente do formulário em branco: o download prova que veio o assinado. */
const PDF_ASSINADO = new TextEncoder().encode('%PDF-1.4\n% assinado pelo cliente\n%%EOF')

describe('financiamento · a etapa de assinatura (task 03)', () => {
	let ns: MockNegociacaoRepository,
		ps: MockProcessoCaixaRepository,
		ss: MockSimulacaoRepository,
		cs: MockClienteRepository,
		ds: MockDocumentoRepository,
		storage: MockDocumentoStorage,
		n: Negociacao,
		clienteId: string

	const comRenda = async (tipo: TipoRenda | null, estadoCivil: EstadoCivil | null = EstadoCivil.SOLTEIRO) =>
		cs.save(
			Cliente.restore({
				id: clienteId,
				cpf: CPF_VALIDO,
				nome: 'Ana Paula',
				email: null,
				telefone: null,
				corretorId: corretor.usuario.id,
				renda: tipo ? { tipo, valorMensalCentavos: null } : null,
				estadoCivil,
			}),
		)

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		ns = new MockNegociacaoRepository()
		ps = new MockProcessoCaixaRepository(ns)
		ss = new MockSimulacaoRepository()
		cs = new MockClienteRepository()
		ds = new MockDocumentoRepository()
		storage = new MockDocumentoStorage()
		clienteId = id()
		await comRenda(TipoRenda.FORMAL)
		n = Negociacao.criar({
			clienteId,
			unidadeId: id(),
			interesseId: id(),
			corretorId: corretor.usuario.id,
			correspondenteId: correspondente.usuario.id,
		})
		await ns.save(n)
		// As duas levas aprovadas: a primeira destrava a análise e o aceite, e a segunda, o envio (tasks 45 e 105).
		await anexarPrimeiraLevaEm(ds, clienteId, n.id.value)
		await anexarSegundaLevaEm(ds, clienteId, n.id.value)
	})

	/** Um processo com a simulação aceita pelo cliente: onde a task 03 começa. */
	const aguardandoAssinatura = async () => {
		const { id: processoId } = await new AbrirProcessoCaixa(
			ps,
			ns,
			new AvancarEtapa(ns, new MockUnidadeRepository()),
		).execute({ negociacaoId: n.id.value }, correspondente)
		await new RegistrarAnaliseDeCredito(
			ps,
			ns,
			new MockFollowUpRepository(),
			new MockDocumentoStorage(),
			cs,
			ds,
		).execute({ id: processoId, resultado: 'APROVADO_30' }, correspondente)
		await new RegistrarSimulacao(ps, ns, ss, storage).execute(
			{ id: processoId, ...valores, pdf: subirPdf(storage, processoId) },
			correspondente,
		)
		await new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id: processoId }, corretor)
		return processoId
	}
	const iniciar = (processoId: string, quem = correspondente) =>
		new IniciarFormulario(ps, ns, storage).execute(
			{ id: processoId, contentType: 'application/pdf', tamanhoBytes: PDF_MINIMO.byteLength },
			quem,
		)
	/** Os dois passos: a URL, o navegador sobe o arquivo, e a liberação com a chave. */
	const liberar = async (processoId: string, quem = correspondente) => {
		const { chave } = await iniciar(processoId, quem)
		storage.enviados.set(chave, { bytes: PDF_MINIMO, contentType: 'application/pdf' })
		return new LiberarFormulario(ps, ns, storage).execute({ id: processoId, chave }, quem)
	}
	const entrevista = (processoId: string, quem = corretor) =>
		new RegistrarEntrevistaDaRendaInformal(ps, ns, cs).execute({ id: processoId }, quem)
	const assinado = (processoId: string, quem = correspondente) =>
		new RegistrarAssinadoRecebido(ps, ns, storage).execute({ id: processoId }, quem)
	/** O corretor (task 88): a URL, o navegador sobe o PDF assinado, e o registro com a chave. */
	const assinadoComPdf = async (processoId: string, quem = corretor, sobe = true) => {
		const { chave } = await new IniciarAssinado(ps, ns, storage).execute(
			{ id: processoId, contentType: 'application/pdf', tamanhoBytes: PDF_ASSINADO.byteLength },
			quem,
		)
		if (sobe) storage.enviados.set(chave, { bytes: PDF_ASSINADO, contentType: 'application/pdf' })
		await new RegistrarAssinadoRecebido(ps, ns, storage).execute({ id: processoId, chave }, quem)
		return chave
	}
	const enviar = (processoId: string) =>
		new RegistrarEnvioACaixa(ps, ns, cs, ds).execute(
			{ id: processoId, protocolo: `P-${id()}`, enviadoEm: new Date(), banco: 'CAIXA' },
			correspondente,
		)

	describe('marco 2 · o formulário', () => {
		it('o correspondente sobe e libera; o corretor baixa o mesmo arquivo', async () => {
			const processoId = await aguardandoAssinatura()
			await liberar(processoId)
			const baixado = await new BaixarFormulario(ps, ns, storage).execute({ id: processoId }, corretor)
			expect(baixado.bytes).toEqual(PDF_MINIMO)
			expect(baixado.contentType).toBe('application/pdf')
			const [evento] = await eventosDe('liberar_formulario')
			expect(evento).toMatchObject({
				autorId: correspondente.usuario.id,
				dados: { etapa: 'AGUARDANDO_ASSINATURA' },
			})
		})

		it('o download fica na auditoria como evento do formulário, não do processo', async () => {
			const processoId = await aguardandoAssinatura()
			await liberar(processoId)
			await new BaixarFormulario(ps, ns, storage).execute({ id: processoId }, corretor)
			const [evento] = await eventosDe('baixar_formulario')
			expect(evento).toMatchObject({ entidade: 'formulario', entidadeId: processoId })
		})

		it('antes do aceite do cliente nem a URL de envio sai', async () => {
			const { id: processoId } = await new AbrirProcessoCaixa(
				ps,
				ns,
				new AvancarEtapa(ns, new MockUnidadeRepository()),
			).execute({ negociacaoId: n.id.value }, correspondente)
			expect((await erroDe(iniciar(processoId))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		})

		it('o arquivo que nunca chegou ao storage não é liberado', async () => {
			const processoId = await aguardandoAssinatura()
			const { chave } = await iniciar(processoId)
			expect(
				(
					await erroDe(
						new LiberarFormulario(ps, ns, storage).execute({ id: processoId, chave }, correspondente),
					)
				).message,
			).toContain('FORMULARIO_NAO_ENVIADO')
			expect((await ps.findById(processoId))?.marcos.formulario).toBeNull()
		})

		it('a chave de outro processo é recusada', async () => {
			const processoId = await aguardandoAssinatura()
			const deOutro = `formulario/${id()}/${id()}.pdf`
			storage.enviados.set(deOutro, { bytes: PDF_MINIMO, contentType: 'application/pdf' })
			expect(
				(
					await erroDe(
						new LiberarFormulario(ps, ns, storage).execute(
							{ id: processoId, chave: deOutro },
							correspondente,
						),
					)
				).message,
			).toContain('FORMULARIO_INVALIDO')
		})

		it('o corretor não libera, e o outro corretor nem acha o formulário', async () => {
			const processoId = await aguardandoAssinatura()
			expect((await erroDe(iniciar(processoId, corretor))).message).toContain('NAO_AUTORIZADO')
			await liberar(processoId)
			expect(
				(await erroDe(new BaixarFormulario(ps, ns, storage).execute({ id: processoId }, outroCorretor)))
					.message,
			).toContain('PROCESSO_NAO_ENCONTRADO')
		})

		it('sem formulário liberado, o download não confirma nada', async () => {
			const processoId = await aguardandoAssinatura()
			expect(
				(await erroDe(new BaixarFormulario(ps, ns, storage).execute({ id: processoId }, corretor))).message,
			).toContain('FORMULARIO_INEXISTENTE')
		})
	})

	describe('marco 3 · a entrevista', () => {
		it('é recusada para o cliente de renda formal', async () => {
			const processoId = await aguardandoAssinatura()
			expect((await erroDe(entrevista(processoId))).message).toContain('ENTREVISTA_SO_RENDA_INFORMAL')
		})

		it('é recusada para o cliente que não declarou renda', async () => {
			// O aceite pede a renda (task 45): ela sai do cadastro depois dele.
			const processoId = await aguardandoAssinatura()
			await comRenda(null)
			expect((await erroDe(entrevista(processoId))).message).toContain('ENTREVISTA_SO_RENDA_INFORMAL')
		})

		for (const tipo of [TipoRenda.INFORMAL, TipoRenda.FORMAL_E_INFORMAL])
			it(`o corretor registra na renda ${tipo}, e o correspondente não`, async () => {
				await comRenda(tipo)
				const processoId = await aguardandoAssinatura()
				expect((await erroDe(entrevista(processoId, correspondente))).message).toContain('NAO_AUTORIZADO')
				await entrevista(processoId)
				expect((await ps.findById(processoId))?.marcos.entrevista?.por).toBe(corretor.usuario.id)
			})
	})

	describe('marco 4 · o assinado recebido', () => {
		it('é recusado sem o formulário liberado', async () => {
			const processoId = await aguardandoAssinatura()
			expect((await erroDe(assinado(processoId))).message).toContain('FORMULARIO_NAO_LIBERADO')
		})

		it('o correspondente registra sem arquivo, como na task 03', async () => {
			const processoId = await aguardandoAssinatura()
			await liberar(processoId)
			await assinado(processoId)
			const marco = (await ps.findById(processoId))?.marcos.assinadoRecebido
			expect(marco?.por).toBe(correspondente.usuario.id)
			expect(marco?.chave ?? null).toBeNull()
		})

		/** Task 88 (reunião de 08/10): o corretor registra o mesmo marco, subindo o PDF assinado. */
		describe('pelo corretor, com o PDF assinado (task 88)', () => {
			it('o corretor sobe e registra; o correspondente baixa o mesmo arquivo', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				const chave = await assinadoComPdf(processoId)
				const marco = (await ps.findById(processoId))?.marcos.assinadoRecebido
				expect(marco).toMatchObject({ por: corretor.usuario.id, chave })

				const baixado = await new BaixarAssinado(ps, ns, storage).execute({ id: processoId }, correspondente)
				expect(baixado.bytes).toEqual(PDF_ASSINADO)
				expect(baixado.contentType).toBe('application/pdf')
				const [registro] = await eventosDe('registrar_assinado_recebido')
				expect(registro).toMatchObject({
					autorId: corretor.usuario.id,
					dados: { etapa: 'AGUARDANDO_ASSINATURA', comArquivo: true },
				})
				expect(JSON.stringify(registro)).not.toContain(chave)
				const [download] = await eventosDe('baixar_assinado')
				expect(download).toMatchObject({
					entidade: 'formulario',
					autorId: correspondente.usuario.id,
					dados: {},
				})
			})

			it('o corretor sem o PDF é recusado: o arquivo é o que ele traz', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				expect((await erroDe(assinado(processoId, corretor))).message).toContain('ASSINADO_SEM_ARQUIVO')
				expect((await ps.findById(processoId))?.marcos.assinadoRecebido).toBeNull()
			})

			it('o PDF que nunca chegou ao storage não fecha o marco', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				expect((await erroDe(assinadoComPdf(processoId, corretor, false))).message).toContain(
					'FORMULARIO_NAO_ENVIADO',
				)
				expect((await ps.findById(processoId))?.marcos.assinadoRecebido).toBeNull()
			})

			it('o formulário em branco não vale como assinado', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				const emBranco = (await ps.findById(processoId))!.marcos.formulario!.chave
				const erro = await erroDe(
					new RegistrarAssinadoRecebido(ps, ns, storage).execute(
						{ id: processoId, chave: emBranco },
						corretor,
					),
				)
				expect(erro.message).toContain('FORMULARIO_INVALIDO')
			})

			it('quem registra primeiro fecha o marco: depois do correspondente, nem a URL sai', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				await assinado(processoId)
				expect((await erroDe(assinadoComPdf(processoId))).message).toContain('MARCO_JA_REGISTRADO')
			})

			it('antes do formulário liberado, nem a URL sai', async () => {
				const processoId = await aguardandoAssinatura()
				expect((await erroDe(assinadoComPdf(processoId))).message).toContain('FORMULARIO_NAO_LIBERADO')
			})

			/** Review da #219 (Codex): o correspondente só registra; o arquivo é do corretor. */
			it('o correspondente não anexa: com chave, é recusado e o marco não fecha', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				const chave = chaveDoFormulario(processoId, id())
				storage.enviados.set(chave, { bytes: PDF_ASSINADO, contentType: 'application/pdf' })
				const erro = await erroDe(
					new RegistrarAssinadoRecebido(ps, ns, storage).execute({ id: processoId, chave }, correspondente),
				)
				expect(erro.message).toContain('NAO_AUTORIZADO')
				expect((await ps.findById(processoId))?.marcos.assinadoRecebido).toBeNull()
				expect(await eventosDe('registrar_assinado_recebido')).toHaveLength(0)
			})

			/**
			 * Review da #219 (Codex): o tamanho declarado no passo 1 é só do navegador. O que subiu de verdade
			 * passa pelo limite da G05 no registro, e não só pelo teto global de 50 MB.
			 */
			it('o PDF que subiu acima do limite da G05 não fecha o marco, mesmo declarado pequeno', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				const { chave } = await new IniciarAssinado(ps, ns, storage).execute(
					{ id: processoId, contentType: 'application/pdf', tamanhoBytes: 1024 },
					corretor,
				)
				storage.enviados.set(chave, {
					bytes: new Uint8Array(11 * 1024 * 1024),
					contentType: 'application/pdf',
				})
				const erro = await erroDe(
					new RegistrarAssinadoRecebido(ps, ns, storage).execute({ id: processoId, chave }, corretor),
				)
				expect(erro.message).toContain('ARQUIVO_ACIMA_DO_LIMITE')
				expect((await ps.findById(processoId))?.marcos.assinadoRecebido).toBeNull()
			})

			it('o outro corretor não alcança; sem PDF assinado, o download não confirma nada', async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				expect((await erroDe(assinadoComPdf(processoId, outroCorretor))).message).toContain(
					'PROCESSO_NAO_ENCONTRADO',
				)
				await assinado(processoId)
				const semArquivo = await erroDe(
					new BaixarAssinado(ps, ns, storage).execute({ id: processoId }, corretor),
				)
				expect(semArquivo.message).toContain('ASSINADO_INEXISTENTE')
			})
		})
	})

	describe('o envio à Caixa', () => {
		it('é recusado sem o assinado, e sai com ele', async () => {
			const processoId = await aguardandoAssinatura()
			await liberar(processoId)
			expect((await erroDe(enviar(processoId))).message).toContain('ASSINADO_NAO_RECEBIDO')
			await assinado(processoId)
			expect(await enviar(processoId)).toEqual({ etapa: EtapaProcesso.DOCUMENTACAO_ENVIADA })
		})

		/** Task 105: a segunda leva é a certidão do estado civil e o FGTS, e sai aprovada pelo correspondente. */
		describe('a segunda leva (task 105)', () => {
			const recusa = async (processoId: string) => {
				const erro = (await erroDe(enviar(processoId))) as Error & { code?: string; details?: unknown }
				return { code: erro.code, details: erro.details }
			}
			/** Só a primeira leva, aprovada, e o que o teste anexar depois. */
			const soAPrimeira = async () => {
				ds = new MockDocumentoRepository()
				await anexarPrimeiraLevaEm(ds, clienteId, n.id.value)
			}
			const assinadoEPronto = async () => {
				const processoId = await aguardandoAssinatura()
				await liberar(processoId)
				await assinado(processoId)
				return processoId
			}

			it('sem estado civil: recusa, porque não se sabe qual certidão pedir', async () => {
				await comRenda(TipoRenda.FORMAL, null)
				const processoId = await assinadoEPronto()

				expect(await recusa(processoId)).toEqual({ code: 'ESTADO_CIVIL_NAO_DECLARADO', details: undefined })
				expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.AGUARDANDO_ASSINATURA)
			})

			it('solteiro com carteira assinada, sem a segunda leva: diz que falta a certidão de nascimento e o FGTS', async () => {
				await soAPrimeira()
				const processoId = await assinadoEPronto()

				expect(await recusa(processoId)).toEqual({
					code: 'SEGUNDA_LEVA_INCOMPLETA',
					details: {
						faltam: [
							{ tipo: TipoDocumento.CERTIDAO_NASCIMENTO, faltam: 1 },
							{ tipo: TipoDocumento.FGTS, faltam: 1 },
						],
					},
				})
				expect(await eventosDe('registrar_envio_a_caixa')).toHaveLength(0)
			})

			it('o casado com a certidão de nascimento: falta a de estado civil', async () => {
				await comRenda(TipoRenda.FORMAL, EstadoCivil.CASADO)
				await soAPrimeira()
				await ds.save(documentoAprovado(clienteId, n.id.value, TipoDocumento.CERTIDAO_NASCIMENTO))
				await ds.save(documentoAprovado(clienteId, n.id.value, TipoDocumento.FGTS))
				const processoId = await assinadoEPronto()

				expect(await recusa(processoId)).toEqual({
					code: 'SEGUNDA_LEVA_INCOMPLETA',
					details: { faltam: [{ tipo: TipoDocumento.CERTIDAO_ESTADO_CIVIL, faltam: 1 }] },
				})
			})

			it('anexada e em revisão: recusa com o que falta aprovar; aprovada, sai', async () => {
				await soAPrimeira()
				await anexarSegundaLevaEm(ds, clienteId, n.id.value, { aprovada: false })
				const processoId = await assinadoEPronto()

				expect(await recusa(processoId)).toEqual({
					code: 'DOCUMENTOS_NAO_APROVADOS',
					details: {
						faltam: [
							{ tipo: TipoDocumento.CERTIDAO_NASCIMENTO, faltam: 1 },
							{ tipo: TipoDocumento.FGTS, faltam: 1 },
						],
					},
				})

				await anexarSegundaLevaEm(ds, clienteId, n.id.value)
				expect(await enviar(processoId)).toEqual({ etapa: EtapaProcesso.DOCUMENTACAO_ENVIADA })
			})
		})
	})

	/**
	 * Task 87 (reunião de 08/10): depois do aceite, o "Cadastrar nova simulação" sai, e a volta à simulação
	 * (decisão 1 de 29/09) é o "Refazer simulação", com motivo, do correspondente.
	 */
	describe('o "Refazer simulação" (task 87)', () => {
		const MOTIVO = 'O banco mudou a taxa depois do aceite.'
		const refazer = (processoId: string, quem = correspondente, motivo = MOTIVO) =>
			new RefazerSimulacao(ps, ns).execute({ id: processoId, motivo }, quem)
		const simular = (processoId: string, quem = correspondente) =>
			new RegistrarSimulacao(ps, ns, ss, storage).execute(
				{ id: processoId, ...valores, pdf: subirPdf(storage, processoId) },
				quem,
			)

		it('volta o processo à simulação, zera os marcos e guarda o motivo no evento', async () => {
			const processoId = await aguardandoAssinatura()
			await liberar(processoId)
			expect(await refazer(processoId)).toEqual({ etapa: EtapaProcesso.SIMULACAO })
			const p = await ps.findById(processoId)
			expect(p?.etapa).toBe(EtapaProcesso.SIMULACAO)
			expect(p?.marcos).toEqual({ aceite: null, formulario: null, entrevista: null, assinadoRecebido: null })
			const [evento] = await eventosDe('refazer_simulacao')
			expect(evento).toMatchObject({
				entidade: 'processo_caixa',
				entidadeId: processoId,
				autorId: correspondente.usuario.id,
				dados: { etapa: 'SIMULACAO', motivo: MOTIVO },
			})
		})

		it('depois dele a simulação nova entra, e o corretor registra outro aceite', async () => {
			const processoId = await aguardandoAssinatura()
			await refazer(processoId)
			await simular(processoId)
			await new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id: processoId }, corretor)
			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.AGUARDANDO_ASSINATURA)
		})

		/**
		 * Review da #215: o "Refazer" volta à simulação sem a simulação nova, que entra depois pela C04. No
		 * meio, a etapa é `SIMULACAO` com só a antiga, e a B08 oferece "Cliente aceitou a simulação" por
		 * etapa: o aceite saía sobre os números que o banco acabou de mudar.
		 */
		it('depois dele, o aceite espera a simulação nova', async () => {
			const processoId = await aguardandoAssinatura()
			await refazer(processoId)
			const aceite = () =>
				new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id: processoId }, corretor)

			expect((await erroDe(aceite())).message).toContain('SIMULACAO_NAO_REFEITA')
			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.SIMULACAO)

			await simular(processoId)
			expect(await aceite()).toEqual({ etapa: EtapaProcesso.AGUARDANDO_ASSINATURA })
		})

		it('refeita duas vezes, a segunda também espera a simulação nova', async () => {
			const processoId = await aguardandoAssinatura()
			await refazer(processoId)
			await simular(processoId)
			await new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id: processoId }, corretor)
			await refazer(processoId)

			const recusa = await erroDe(
				new RegistrarAceiteDaSimulacao(ps, ns, cs, ds).execute({ id: processoId }, corretor),
			)
			expect(recusa.message).toContain('SIMULACAO_NAO_REFEITA')
		})

		it('sem ele, a simulação nova depois do aceite é recusada, e o aceite fica', async () => {
			const processoId = await aguardandoAssinatura()
			expect((await erroDe(simular(processoId))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
			const p = await ps.findById(processoId)
			expect(p?.etapa).toBe(EtapaProcesso.AGUARDANDO_ASSINATURA)
			expect(p?.marcos.aceite).not.toBeNull()
		})

		it('o corretor não refaz; o motivo em branco ou acima de 500 caracteres é recusado', async () => {
			const processoId = await aguardandoAssinatura()
			expect((await erroDe(refazer(processoId, corretor))).message).toContain('NAO_AUTORIZADO')
			expect(await erroDe(refazer(processoId, correspondente, '   '))).toBeInstanceOf(ZodError)
			expect(await erroDe(refazer(processoId, correspondente, 'x'.repeat(501)))).toBeInstanceOf(ZodError)
			expect((await ps.findById(processoId))?.etapa).toBe(EtapaProcesso.AGUARDANDO_ASSINATURA)
			expect(await eventosDe('refazer_simulacao')).toHaveLength(0)
		})

		it('depois do envio ao banco não há volta', async () => {
			const processoId = await aguardandoAssinatura()
			await liberar(processoId)
			await assinado(processoId)
			await enviar(processoId)
			expect((await erroDe(refazer(processoId))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		})
	})

	it('a leitura do processo traz os marcos com data e autor, sem a chave do arquivo', async () => {
		await comRenda(TipoRenda.INFORMAL)
		const processoId = await aguardandoAssinatura()
		await liberar(processoId)
		await entrevista(processoId)
		const { processo } = await new ObterProcesso(ps, ns, ss, new MockRetornoCaixaRepository(ps, ns)).execute(
			{ id: processoId },
			corretor,
		)
		expect(processo.aceite?.por).toBe(corretor.usuario.id)
		expect(processo.formulario?.por).toBe(correspondente.usuario.id)
		expect(processo.formulario).not.toHaveProperty('chave')
		expect(processo.entrevista?.por).toBe(corretor.usuario.id)
		expect(processo.assinadoRecebido).toBeNull()
	})
})
