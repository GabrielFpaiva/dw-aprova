import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import { MockClienteRepository } from '@cliente/repositories'
import { Documento } from '@documento/entities'
import { OrigemDocumento, TipoDocumento } from '@documento/enums'
import { MockDocumentoRepository } from '@documento/repositories'
import { Usuario } from '@equipe/entities'
import { MockProcessosDoCorrespondente, MockUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import { MockUnidadeRepository } from '@estoque/repositories'
import { EtapaProcesso } from '@financiamento/enums'
import { MockProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { MockJornadaRepository } from '@jornada/repositories'
import { Negociacao } from '@negociacao/entities'
import { EtapaNegociacao } from '@negociacao/enums'
import { MockNegociacaoRepository } from '@negociacao/repositories'
import { AvancarEtapa } from '@negociacao/usecases'
import { PreAnalise } from '@pre-analise/entities'
import { MockPreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { eventosDe, truncar } from '@test/support'
import {
	CONDUCAO,
	comoCorrespondente,
	comoCorretor,
	comoGerente,
	comoOutroCorretor,
} from '@test/support/conducao'
import { erroDe } from '@test/support/erro'
import { SinalizarDocumentacaoAnexada } from './SinalizarDocumentacaoAnexada'

const JA_ATRIBUIDO = '6b3d9f27-1a4c-4e85-9c02-7f5a8d3e1b64'
const DA_PRE_ANALISE = '5c8e1f40-2b9d-4a76-8e13-9d4f6a2c7b05'

/**
 * A negociação em `INICIADA`, sem correspondente (como `IniciarNegociacao` a deixa desde a 1D), e
 * um correspondente disponível na equipe. Tudo em Mock; os eventos vão ao Postgres pela transação
 * do `Handler`.
 */
async function montar(
	opcoes: {
		/** A negociação já atribuída a `JA_ATRIBUIDO`, com a situação dele na equipe. */
		jaAtribuido?: { ativo: boolean; disponivel: boolean }
		equipeVazia?: boolean
		/** A renda declarada do cliente; `FORMAL` por padrão, que é o caso que pede contracheque. */
		renda?: TipoRenda | null
	} = {},
) {
	const negociacoes = new MockNegociacaoRepository()
	const documentos = new MockDocumentoRepository()
	const processos = new MockProcessoCaixaRepository(negociacoes)
	const usuarios = new MockUsuarioRepository()
	const cargas = new MockProcessosDoCorrespondente()
	const clientes = new MockClienteRepository()
	const preAnalises = new MockPreAnaliseRepository()
	const jornadas = new MockJornadaRepository()
	const renda = opcoes.renda === undefined ? TipoRenda.FORMAL : opcoes.renda
	await clientes.save(
		Cliente.restore({
			id: CONDUCAO.CLIENTE,
			cpf: '52998224725',
			nome: 'Cliente',
			email: null,
			telefone: null,
			corretorId: CONDUCAO.CORRETOR,
			renda: renda ? { tipo: renda, valorMensalCentavos: null } : null,
		}),
	)

	if (!opcoes.equipeVazia)
		await usuarios.save(
			Usuario.restore({
				id: CONDUCAO.CORRESPONDENTE,
				nome: 'Correspondente',
				email: 'corresp@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				ativo: true,
				disponivel: true,
			}),
		)

	if (opcoes.jaAtribuido)
		await usuarios.save(
			Usuario.restore({
				id: JA_ATRIBUIDO,
				nome: 'Correspondente de antes da 1D',
				email: 'antigo@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				...opcoes.jaAtribuido,
			}),
		)

	const negociacao = Negociacao.criar({
		clienteId: CONDUCAO.CLIENTE,
		unidadeId: randomUUID(),
		corretorId: CONDUCAO.CORRETOR,
		interesseId: CONDUCAO.INTERESSE,
		correspondenteId: opcoes.jaAtribuido ? JA_ATRIBUIDO : null,
	})
	await negociacoes.save(negociacao)
	const negociacaoId = negociacao.id.value

	/** Um documento que chegou (`AGUARDANDO_REVISAO`); `null` é o onboarding. */
	const anexar = async (tipo: TipoDocumento, daNegociacao: string | null = negociacaoId) => {
		const d = Documento.criar({
			clienteId: CONDUCAO.CLIENTE,
			negociacaoId: daNegociacao,
			tipo,
			origem: daNegociacao ? OrigemDocumento.WHATSAPP : OrigemDocumento.APP,
			nomeArquivo: 'arquivo.pdf',
			contentType: 'application/pdf',
			tamanhoBytes: 1000,
			anexadoPor: daNegociacao ? CONDUCAO.CORRETOR : null,
			tentativa: 1,
		})
		d.confirmarEnvio()
		await documentos.save(d)
	}
	/** A primeira leva de um cliente de renda formal: identidade, residência e dois contracheques. */
	const anexarLevaCompleta = async () => {
		await anexar(TipoDocumento.RG_CPF)
		await anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)
		await anexar(TipoDocumento.CONTRACHEQUE)
		await anexar(TipoDocumento.CONTRACHEQUE)
	}

	/** Direto na entidade, sem `AvancarEtapa`: o que importa é a etapa de partida. */
	const levarA = async (
		etapa: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO | EtapaNegociacao.CONTRATO_ASSINADO,
	) => {
		const n = await negociacoes.findById(negociacaoId)
		if (!n) throw new Error('negociação do cenário não encontrada')
		while (n.etapa !== etapa) {
			if (n.etapa === EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
				n.assinarContrato({ vgv: '180000.00', comissaoPercentual: null, em: new Date() })
			else n.avancar(30)
		}
		await negociacoes.save(n)
	}
	const cancelar = async () => {
		const n = await negociacoes.findById(negociacaoId)
		if (!n) throw new Error('negociação do cenário não encontrada')
		n.cancelar('cliente desistiu', 30)
		await negociacoes.save(n)
	}

	/**
	 * A pré-análise do cliente (task 106.5) com o correspondente `DA_PRE_ANALISE`, que entra na equipe com a situação
	 * pedida e um documento do onboarding aguardando (a carga dele é 1; a do `CONDUCAO.CORRESPONDENTE`, 0: sem o
	 * reaproveitamento, a escolha nunca cairia nele).
	 */
	const comPreAnalise = async (situacao: { ativo: boolean; disponivel: boolean }, aberta = true) => {
		await usuarios.save(
			Usuario.restore({
				id: DA_PRE_ANALISE,
				nome: 'Correspondente da pré-análise',
				email: 'pre@dwimoveisjp.com.br',
				papel: Papel.CORRESPONDENTE,
				codigoCorretor: null,
				...situacao,
			}),
		)
		await anexar(TipoDocumento.CERTIDAO_NASCIMENTO, null)
		const pa = PreAnalise.abrir({
			clienteId: CONDUCAO.CLIENTE,
			correspondenteId: DA_PRE_ANALISE,
			agora: new Date(),
		})
		if (!aberta) pa.encerrar(new Date())
		await preAnalises.save(pa)
	}

	const sinalizar = (ctx: ExecutionContext = comoCorretor) =>
		new SinalizarDocumentacaoAnexada(
			negociacoes,
			documentos,
			processos,
			new AbrirProcessoCaixa(
				processos,
				negociacoes,
				new AvancarEtapa(negociacoes, new MockUnidadeRepository()),
				documentos,
				jornadas,
				preAnalises,
				usuarios,
				cargas,
			),
			new EscolherCorrespondente(usuarios, cargas, preAnalises),
			usuarios,
			clientes,
			preAnalises,
		).execute({ id: negociacaoId }, ctx)

	return {
		negociacoes,
		processos,
		preAnalises,
		negociacaoId,
		anexar,
		anexarLevaCompleta,
		levarA,
		cancelar,
		comPreAnalise,
		sinalizar,
	}
}

describe('SinalizarDocumentacaoAnexada · a leva entregue ao correspondente', () => {
	beforeEach(async () => {
		await truncar(['evento_auditoria'])
	})

	it('atribui o correspondente, abre o processo e leva a negociação ao financiamento', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()

		const saida = await c.sinalizar()

		expect(saida.correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId?.value).toBe(CONDUCAO.CORRESPONDENTE)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		const processo = await c.processos.findVivoDaNegociacao(c.negociacaoId)
		expect(processo?.id.value).toBe(saida.processoId)
		expect(processo?.etapa).toBe(EtapaProcesso.DOCUMENTOS_RECEBIDOS)
	})

	it('audita a sinalização, a abertura do processo e o avanço da negociação', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()

		const { processoId } = await c.sinalizar()

		expect((await eventosDe('sinalizar_documentacao_anexada'))[0]).toMatchObject({
			entidade: 'negociacao',
			entidadeId: c.negociacaoId,
			clienteId: CONDUCAO.CLIENTE,
			dados: { processoId, correspondenteId: CONDUCAO.CORRESPONDENTE, atribuido: true },
		})
		expect((await eventosDe('abrir_processo_caixa'))[0]).toMatchObject({ entidadeId: processoId })
		expect((await eventosDe('avancar_etapa'))[0]?.dados).toEqual({
			de: EtapaNegociacao.INICIADA,
			para: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		})
	})

	it('o documento do onboarding conta na leva', async () => {
		const c = await montar({ renda: TipoRenda.INFORMAL })
		await c.anexar(TipoDocumento.RG_CPF, null)
		await c.anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)
		await c.anexar(TipoDocumento.EXTRATO_BANCARIO)

		expect((await c.sinalizar()).correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
	})

	it('cliente sem renda declarada é recusado antes de contar documento', async () => {
		const c = await montar({ renda: null })
		await c.anexarLevaCompleta()

		const erro = (await erroDe(c.sinalizar())) as BaseError
		expect(erro.code).toBe('RENDA_NAO_DECLARADA')
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
		expect(await eventosDe('sinalizar_documentacao_anexada')).toHaveLength(0)
	})

	it('renda formal com um contracheque só: falta 1', async () => {
		const c = await montar()
		await c.anexar(TipoDocumento.RG_CPF)
		await c.anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)
		await c.anexar(TipoDocumento.CONTRACHEQUE)

		const erro = (await erroDe(c.sinalizar())) as BaseError
		expect(erro.code).toBe('DOCUMENTACAO_INCOMPLETA')
		expect(erro.details).toEqual({ faltam: [{ tipo: TipoDocumento.CONTRACHEQUE, faltam: 1 }] })
	})

	/** Task 105: o extrato do informal é da primeira leva; contracheque, não. */
	it('renda informal passa sem contracheque, mas não sem o extrato', async () => {
		const c = await montar({ renda: TipoRenda.INFORMAL })
		await c.anexar(TipoDocumento.RG_CPF)
		await c.anexar(TipoDocumento.COMPROVANTE_RESIDENCIA)

		const erro = (await erroDe(c.sinalizar())) as BaseError
		expect(erro.code).toBe('DOCUMENTACAO_INCOMPLETA')
		expect(erro.details).toEqual({ faltam: [{ tipo: TipoDocumento.EXTRATO_BANCARIO, faltam: 1 }] })

		await c.anexar(TipoDocumento.EXTRATO_BANCARIO)
		expect((await c.sinalizar()).correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
	})

	it('leva incompleta é recusada e nada muda', async () => {
		const c = await montar()
		await c.anexar(TipoDocumento.RG_CPF)

		const erro = (await erroDe(c.sinalizar())) as BaseError
		expect(erro.code).toBe('DOCUMENTACAO_INCOMPLETA')
		expect(erro.details).toEqual({
			faltam: [
				{ tipo: TipoDocumento.COMPROVANTE_RESIDENCIA, faltam: 1 },
				{ tipo: TipoDocumento.CONTRACHEQUE, faltam: 2 },
			],
		})
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId).toBeNull()
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
		expect(await eventosDe('sinalizar_documentacao_anexada')).toHaveLength(0)
	})

	it('negociação que já tem correspondente ativo e disponível fica com ele', async () => {
		const c = await montar({ jaAtribuido: { ativo: true, disponivel: true } })
		await c.anexarLevaCompleta()

		expect((await c.sinalizar()).correspondenteId).toBe(JA_ATRIBUIDO)
		expect((await c.negociacoes.findById(c.negociacaoId))?.correspondenteId?.value).toBe(JA_ATRIBUIDO)
		expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toMatchObject({ atribuido: false })
	})

	/**
	 * Task 106.5, E-7 (C-E11): sem correspondente na negociação, fica o da pré-análise do cliente, se ativo e
	 * disponível — ele já analisou os documentos. O processo aberto encerra a pré-análise (E-4, C-E4), e a trilha da
	 * sinalização diz quem perdeu o acesso dela (E-12).
	 */
	describe('a pré-análise do cliente (task 106.5)', () => {
		it('a negociação sem correspondente fica com o da pré-análise, e a pré-análise encerra', async () => {
			const c = await montar()
			await c.anexarLevaCompleta()
			await c.comPreAnalise({ ativo: true, disponivel: true })

			const saida = await c.sinalizar()

			expect(saida.correspondenteId).toBe(DA_PRE_ANALISE)
			expect((await c.negociacoes.findById(c.negociacaoId))?.correspondenteId?.value).toBe(DA_PRE_ANALISE)
			expect((await c.preAnalises.findDoCliente(CONDUCAO.CLIENTE))?.aberta).toBe(false)
			expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toEqual({
				processoId: saida.processoId,
				correspondenteId: DA_PRE_ANALISE,
				atribuido: true,
				preAnalise: { correspondenteAntes: DA_PRE_ANALISE, correspondenteDepois: null },
			})
		})

		it('a pré-análise já encerrada também passa o correspondente que a analisou', async () => {
			const c = await montar()
			await c.anexarLevaCompleta()
			await c.comPreAnalise({ ativo: true, disponivel: true }, false)

			expect((await c.sinalizar()).correspondenteId).toBe(DA_PRE_ANALISE)
			expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toMatchObject({
				preAnalise: { correspondenteAntes: null, correspondenteDepois: null },
			})
		})

		for (const [situacao, estado] of [
			['inativo', { ativo: false, disponivel: true }],
			['indisponível', { ativo: true, disponivel: false }],
		] as const)
			it(`o correspondente da pré-análise ${situacao} é trocado pela escolha, e a pré-análise encerra`, async () => {
				const c = await montar()
				await c.anexarLevaCompleta()
				await c.comPreAnalise(estado)

				expect((await c.sinalizar()).correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
				expect((await c.preAnalises.findDoCliente(CONDUCAO.CLIENTE))?.aberta).toBe(false)
				expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toMatchObject({
					preAnalise: { correspondenteAntes: DA_PRE_ANALISE, correspondenteDepois: null },
				})
			})

		it('a negociação que já tem correspondente ativo fica com ele, mesmo com a pré-análise de outro', async () => {
			const c = await montar({ jaAtribuido: { ativo: true, disponivel: true } })
			await c.anexarLevaCompleta()
			await c.comPreAnalise({ ativo: true, disponivel: true })

			expect((await c.sinalizar()).correspondenteId).toBe(JA_ATRIBUIDO)
		})

		it('sem pré-análise, a trilha diz que ninguém tinha nem ficou com o acesso', async () => {
			const c = await montar()
			await c.anexarLevaCompleta()

			await c.sinalizar()

			expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toMatchObject({
				preAnalise: { correspondenteAntes: null, correspondenteDepois: null },
			})
		})
	})

	/** Decisão 6, revista na review interna de 24/09: quem saiu da equipe ou da fila não recebe o processo. */
	for (const [situacao, jaAtribuido] of [
		['inativo', { ativo: false, disponivel: true }],
		['indisponível', { ativo: true, disponivel: false }],
	] as const)
		it(`correspondente atribuído ${situacao} é trocado por quem está disponível`, async () => {
			const c = await montar({ jaAtribuido })
			await c.anexarLevaCompleta()

			const saida = await c.sinalizar()

			expect(saida.correspondenteId).toBe(CONDUCAO.CORRESPONDENTE)
			const negociacao = await c.negociacoes.findById(c.negociacaoId)
			expect(negociacao?.correspondenteId?.value).toBe(CONDUCAO.CORRESPONDENTE)
			expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).not.toBeNull()
			expect((await eventosDe('sinalizar_documentacao_anexada'))[0]?.dados).toMatchObject({
				correspondenteId: CONDUCAO.CORRESPONDENTE,
				atribuido: true,
			})
		})

	it('correspondente atribuído indisponível e ninguém mais: recusa, nada muda e nada é registrado', async () => {
		const c = await montar({ jaAtribuido: { ativo: true, disponivel: false }, equipeVazia: true })
		await c.anexarLevaCompleta()

		expect((await erroDe(c.sinalizar())).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId?.value).toBe(JA_ATRIBUIDO)
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
		expect(await eventosDe('sinalizar_documentacao_anexada')).toHaveLength(0)
		expect(await eventosDe('abrir_processo_caixa')).toHaveLength(0)
	})

	/**
	 * Desde a fase 1D o passo comercial não chega aqui (`FINANCIAMENTO_SO_PELA_SINALIZACAO`). Sobra a
	 * negociação que ele levou antes da fase, e a que ficou sem processo depois de um `RECUSADO`.
	 */
	it('em financiamento sem processo, abre sem avançar a negociação', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.levarA(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)

		await c.sinalizar()

		expect((await c.negociacoes.findById(c.negociacaoId))?.etapa).toBe(
			EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
		)
		expect(await eventosDe('avancar_etapa')).toHaveLength(0)
	})

	it('com processo vivo, a documentação já foi sinalizada', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.sinalizar()

		expect((await erroDe(c.sinalizar())).code).toBe('DOCUMENTACAO_JA_SINALIZADA')
	})

	/** Decisão 7: recusa sem efeito e sem evento. Sem evento, nenhuma regra de notificação roda. */
	it('sem correspondente disponível, recusa, nada muda e nada é registrado', async () => {
		const c = await montar({ equipeVazia: true })
		await c.anexarLevaCompleta()

		expect((await erroDe(c.sinalizar())).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
		const negociacao = await c.negociacoes.findById(c.negociacaoId)
		expect(negociacao?.correspondenteId).toBeNull()
		expect(negociacao?.etapa).toBe(EtapaNegociacao.INICIADA)
		expect(await c.processos.findVivoDaNegociacao(c.negociacaoId)).toBeNull()
		expect(await eventosDe('sinalizar_documentacao_anexada')).toHaveLength(0)
		expect(await eventosDe('abrir_processo_caixa')).toHaveLength(0)
	})

	it('depois do contrato assinado não há o que sinalizar', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.levarA(EtapaNegociacao.CONTRATO_ASSINADO)

		expect((await erroDe(c.sinalizar())).code).toBe('ETAPA_NAO_ADMITE_SINALIZACAO')
	})

	it('negociação cancelada não sinaliza', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()
		await c.cancelar()

		expect((await erroDe(c.sinalizar())).code).toBe('NEGOCIACAO_ENCERRADA')
	})

	it('fora da carteira é 404; correspondente e administrador geral não sinalizam', async () => {
		const c = await montar()
		await c.anexarLevaCompleta()

		expect((await erroDe(c.sinalizar(comoOutroCorretor))).code).toBe('NEGOCIACAO_NAO_ENCONTRADA')
		expect((await erroDe(c.sinalizar(comoCorrespondente))).code).toBe('NAO_AUTORIZADO')
		expect((await erroDe(c.sinalizar(comoGerente))).code).toBe('NAO_AUTORIZADO')
	})
})
