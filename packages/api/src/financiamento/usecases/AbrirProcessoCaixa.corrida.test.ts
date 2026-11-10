import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoRepository } from '@documento/repositories'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaNegociacao } from '@negociacao/enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { db } from '@shared/db/drizzle'
import { cliente, preAnalise, regraOperacional, retornoCaixa, unidade } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { CLIENTE_ID, criarDocumento, eventosDe } from '@test/support'
import { erroDe } from '@test/support/erro'
import {
	anexarAsDuasLevas,
	anexarPrimeiraLeva,
	assinarFormulario,
	comRendaFormal,
	correspondente,
	corretor,
	documentoAprovado,
	prepararFinanciamento,
	simulacaoComPdf,
} from '@test/support/financiamento'
import { eq, sql } from 'drizzle-orm'
import { EtapaProcesso } from '../enums'
import { ProcessoCaixaRepository, RetornoCaixaRepository, SimulacaoRepository } from '../repositories'
import {
	AbrirProcessoCaixa,
	AvancarEtapaBancaria,
	RegistrarAceiteDaSimulacao,
	RegistrarAnaliseDeCredito,
	RegistrarContratoAssinado,
	RegistrarEnvioACaixa,
	RegistrarRetorno,
	RegistrarSimulacao,
	ResolverPendencia,
} from './index'

describe('financiamento · transações e corrida no Postgres 5437', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento()
	})
	afterEach(async () => env.bed.destroy())
	const abrir = () =>
		env.bed
			.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa)
			.execute({ negociacaoId: env.n.id.value }, correspondente)
	const processos = () => env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
	const retornos = () => env.bed.resolve<RetornoCaixaRepository>(RetornoCaixaRepository)
	const retorno = (id: string, tipo: string, abrePendencia = false) =>
		env.bed
			.resolve<RegistrarRetorno>(RegistrarRetorno)
			.execute(
				{ id, tipo, abrePendencia, descricao: 'Resposta Caixa', recebidoEm: new Date() },
				correspondente,
			)
	const analisar = async () => {
		const { id } = await abrir()
		// as duas levas aprovadas: a análise, o aceite e o envio as conferem (tasks 45 e 105)
		await anexarAsDuasLevas(env.bed, env.n)
		await env.bed
			.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
			.execute({ id, resultado: 'APROVADO_30' }, correspondente)
		await env.bed
			.resolve<RegistrarSimulacao>(RegistrarSimulacao)
			.execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente)
		await env.bed.resolve<RegistrarAceiteDaSimulacao>(RegistrarAceiteDaSimulacao).execute({ id }, corretor)
		await assinarFormulario(env.bed, id)
		await env.bed
			.resolve<RegistrarEnvioACaixa>(RegistrarEnvioACaixa)
			.execute({ id, protocolo: 'protocolo-' + id, enviadoEm: new Date(), banco: 'CAIXA' }, correspondente)
		await env.bed.resolve<AvancarEtapaBancaria>(AvancarEtapaBancaria).execute({ id }, correspondente)
		return id
	}
	it('duas aberturas simultâneas: uma vence, a outra recebe PROCESSO_JA_ABERTO', async () => {
		const results = await Promise.allSettled([abrir(), abrir()])
		expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const falhas = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
		expect(falhas).toHaveLength(1)
		expect((falhas[0]?.reason as BaseError | undefined)?.code).toBe('PROCESSO_JA_ABERTO')
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})
	/**
	 * Task 106.5 (E-7, C-E4): o `POST /processos-caixa` do correspondente também encerra a pré-análise do cliente, na
	 * mesma transação: a análise segue no processo.
	 */
	it('a abertura pelo correspondente encerra a pré-análise aberta do cliente', async () => {
		await criarDocumento({ clienteId: CLIENTE_ID, tipo: 'RG_CPF', situacao: 'AGUARDANDO_REVISAO' })
		await db.insert(preAnalise).values({
			id: crypto.randomUUID(),
			clienteId: CLIENTE_ID,
			correspondenteId: correspondente.usuario.id,
			abertaEm: new Date(Date.now() - 60_000),
		})

		await abrir()

		const [linha] = await db.select().from(preAnalise).where(eq(preAnalise.clienteId, CLIENTE_ID))
		expect(linha?.encerradaEm).not.toBeNull()
		expect(linha?.correspondenteId).toBe(correspondente.usuario.id)
		// quem perdeu o acesso fica na trilha da abertura (E-12, LGPD), como na recusa
		expect((await eventosDe('abrir_processo_caixa'))[0]?.dados).toEqual({
			etapa: EtapaProcesso.DOCUMENTOS_RECEBIDOS,
			preAnalise: { correspondenteAntes: correspondente.usuario.id, correspondenteDepois: null },
		})
	})
	/**
	 * A corrida entre abrir o processo e aprovar um cancelamento.
	 *
	 * O portão solta a gravação da negociação no exato ponto em que o cancelamento paralelo
	 * tem chance de entrar. Sem a trava, as duas transações leem `INICIADA`, o cancelamento
	 * grava `CANCELADA` e a abertura regrava `FINANCIAMENTO_EM_ANDAMENTO` por cima — sobra
	 * negociação viva com processo aberto e unidade já devolvida.
	 */
	it('cancelamento paralelo não é sobrescrito pela abertura do processo', async () => {
		const ns = env.bed.resolve<NegociacaoRepository>(NegociacaoRepository)
		const gravar = ns.save.bind(ns)
		let chegouNoPortao: () => void = () => {}
		const noPortao = new Promise<void>(resolve => {
			chegouNoPortao = resolve
		})
		let soltar: () => void = () => {}
		const portao = new Promise<void>(resolve => {
			soltar = resolve
		})
		ns.save = async (negociacao, tx) => {
			ns.save = gravar
			chegouNoPortao()
			await portao
			return gravar(negociacao, tx)
		}

		try {
			const abertura = abrir()
			await noPortao

			const cancelamento = db.transaction(async tx => {
				const n = (await ns.findById(env.n.id.value, tx))!
				n.cancelar('cliente desistiu', 30)
				await gravar(n, tx)
			})

			await Bun.sleep(200)
			soltar()
			await Promise.allSettled([abertura, cancelamento])
		} finally {
			ns.save = gravar
		}

		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CANCELADA)
	})
	/** Decisão 9 da spec `2026-09-23-hub-sem-admin-design.md`: quem registra é o corretor, na carteira dele. */
	it('o corretor assina o contrato e reserva a unidade pela regra comercial', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		await env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, corretor)
		// A assinatura é comercial: o processo fica em CONFORME, a negociação é que avança.
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		expect((await env.us.findById(env.n.unidadeId?.value as string))?.estado).toBe(EstadoUnidade.RESERVADA)
		expect((await eventosDe('registrar_contrato_assinado'))[0]).toMatchObject({
			entidadeId: id,
			clienteId: env.n.clienteId.value,
			dados: { etapa: EtapaProcesso.CONFORME },
		})
		// A negociação empurrada pelo contrato fica registrada como ela mesma, na mesma transação.
		expect((await eventosDe('avancar_etapa')).map(e => e.dados)).toContainEqual({
			de: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			para: EtapaNegociacao.CONTRATO_ASSINADO,
			vgv: '180000.00',
			comissaoPercentual: null,
			comissao: null,
		})
	})
	/** Task 70, decisão 11 da supertask de 29/09: o VGV e a comissão congelam na assinatura. */
	it('o contrato congela a venda: o valor da unidade e a comissão pelo percentual da G05 naquele instante', async () => {
		await db.insert(regraOperacional).values({ id: 1, comissaoPercentual: '5.00' })
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		const antes = new Date()
		await env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, corretor)

		const venda = (await env.ns.findById(env.n.id.value))?.venda
		// O vendedor (task 73) é o corretor da negociação na assinatura.
		expect(venda).toMatchObject({
			vgv: '180000.00',
			comissaoPercentual: '5.00',
			comissao: '9000.00',
			vendedorId: env.n.corretorId.value,
		})
		expect(venda?.contratoAssinadoEm.getTime()).toBeGreaterThanOrEqual(antes.getTime() - 1000)
		expect((await eventosDe('avancar_etapa')).map(e => e.dados)).toContainEqual({
			de: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			para: EtapaNegociacao.CONTRATO_ASSINADO,
			vgv: '180000.00',
			comissaoPercentual: '5.00',
			comissao: '9000.00',
		})

		// Mudar o preço da unidade e o percentual depois não mexe no que foi assinado.
		await db
			.update(unidade)
			.set({ valor: '199000.00' })
			.where(eq(unidade.id, env.n.unidadeId?.value as string))
		await db.update(regraOperacional).set({ comissaoPercentual: '7.00' })
		expect((await env.ns.findById(env.n.id.value))?.venda).toMatchObject({
			vgv: '180000.00',
			comissao: '9000.00',
		})
	})
	/**
	 * Review da #188: a assinatura lê a unidade travada (negociação, depois unidade, a ordem do
	 * cancelamento). Uma edição de preço em voo termina antes, e o VGV é o valor que ela gravou — sem a
	 * trava, a assinatura lia o valor de antes e só esperava na hora de reservar.
	 */
	it('a edição do preço em voo termina antes da assinatura, que congela o valor novo', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		let assinatura: Promise<unknown> = Promise.resolve()
		await db.transaction(async tx => {
			await tx
				.update(unidade)
				.set({ valor: '199000.00' })
				.where(eq(unidade.id, env.n.unidadeId?.value as string))
			assinatura = env.bed
				.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado)
				.execute({ id }, corretor)
				.catch(e => e)
			await Bun.sleep(300)
		})
		await assinatura

		expect((await env.ns.findById(env.n.id.value))?.venda?.vgv).toBe('199000.00')
	})
	/**
	 * Review do Codex na #297 (P1): as levas se conferem pelo perfil do cliente lido com trava. A renda declarada em voo
	 * (`DeclararRenda` trava o cliente e o reescreve) termina antes, e a análise confere a primeira leva da renda nova:
	 * sem a trava, ela lia a renda de antes e passava sem o extrato que a renda nova pede.
	 */
	it('a renda declarada em voo termina antes da análise, que confere a primeira leva da renda nova', async () => {
		const { id } = await abrir()
		const clienteId = env.n.clienteId.value
		await env.bed.resolve<ClienteRepository>(ClienteRepository).save(comRendaFormal(clienteId))
		const documentos = env.bed.resolve<DocumentoRepository>(DocumentoRepository)
		const { RG_CPF, COMPROVANTE_RESIDENCIA, CONTRACHEQUE } = TipoDocumento
		for (const tipo of [RG_CPF, COMPROVANTE_RESIDENCIA, CONTRACHEQUE, CONTRACHEQUE])
			await documentos.save(documentoAprovado(clienteId, env.n.id.value, tipo))

		let analise: Promise<Error & { code?: string }> = Promise.resolve(new Error())
		await db.transaction(async tx => {
			await tx.execute(sql`select 1 from cliente where id = ${clienteId} for update`)
			await tx.update(cliente).set({ rendaTipo: 'FORMAL_E_INFORMAL' }).where(eq(cliente.id, clienteId))
			analise = erroDe(
				env.bed
					.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
					.execute({ id, resultado: 'APROVADO_30' }, correspondente),
			)
			await Bun.sleep(300)
		})

		expect(await analise).toMatchObject({
			code: 'DOCUMENTACAO_INCOMPLETA',
			details: { faltam: [{ tipo: TipoDocumento.EXTRATO_BANCARIO, faltam: 1 }] },
		})
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.DOCUMENTOS_RECEBIDOS)
	})
	/** A assinatura é comercial (fluxo do correspondente, item 13): o correspondente marca a conformidade, não o contrato. */
	it('o correspondente não registra o contrato', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')

		const erro = await erroDe(
			env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, correspondente),
		)

		expect(erro.message).toContain('NAO_AUTORIZADO')
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})
	it('o corretor de outra carteira não registra o contrato', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		const estranho = { usuario: { ...corretor.usuario, id: crypto.randomUUID() } }

		const erro = await erroDe(
			env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, estranho),
		)

		expect(erro.message).toContain('PROCESSO_NAO_ENCONTRADO')
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})
	it('falha ao reservar reverte processo e negociação', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		const u = (await env.us.findById(env.n.unidadeId?.value as string))!
		u.reservar()
		await env.us.save(u)
		expect(
			(
				await erroDe(
					env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, corretor),
				)
			).message,
		).toContain('TRANSICAO_DE_UNIDADE_INVALIDA')
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		// Nem o contrato nem a etapa ficam na auditoria: caíram junto com a ação.
		expect(await eventosDe('registrar_contrato_assinado')).toHaveLength(0)
		expect((await eventosDe('avancar_etapa')).map(e => e.dados)).not.toContainEqual({
			de: EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO,
			para: EtapaNegociacao.CONTRATO_ASSINADO,
		})
	})
	it('retorno inválido não grava o filho; falha após INSERT reverte filho e raiz', async () => {
		const { id } = await abrir()
		expect((await erroDe(retorno(id, 'CONFORMIDADE'))).message).toContain('TRANSICAO_DE_PROCESSO_INVALIDA')
		expect(await retornos().listarDoProcesso(id)).toHaveLength(0)
		await anexarPrimeiraLeva(env.bed, env.n)
		await env.bed
			.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
			.execute({ id, resultado: 'APROVADO_30' }, correspondente)
		const ps = processos()
		const original = ps.salvar.bind(ps)
		ps.salvar = async () => {
			throw new Error('falha de persistência')
		}
		try {
			expect(
				(
					await erroDe(
						env.bed
							.resolve<RegistrarSimulacao>(RegistrarSimulacao)
							.execute({ id, ...simulacaoComPdf(env.bed, id) }, correspondente),
					)
				).message,
			).toContain('falha de persistência')
		} finally {
			ps.salvar = original
		}
		expect(await env.bed.resolve<SimulacaoRepository>(SimulacaoRepository).listarDoProcesso(id)).toHaveLength(
			0,
		)
		expect((await ps.findById(id))?.etapa).toBe(EtapaProcesso.ANALISE_CREDITO)
	})
	it('duas resoluções da mesma correção não sobrescrevem autor e data', async () => {
		const id = await analisar()
		const r = await retorno(id, 'INCONFORMIDADE', true)
		const resolver = env.bed.resolve<ResolverPendencia>(ResolverPendencia)
		const results = await Promise.allSettled([
			resolver.execute({ id, retornoId: r.id }, correspondente),
			resolver.execute({ id, retornoId: r.id }, correspondente),
		])
		expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		expect(results.filter((r): r is PromiseRejectedResult => r.status === 'rejected')[0]?.reason.code).toBe(
			'PENDENCIA_JA_RESOLVIDA',
		)
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.INCONFORME)
	})
	it('inconformidades simultâneas não se perdem, nem resoluções diferentes deixam INCONFORME vazio', async () => {
		const id = await analisar()
		const rs = await Promise.all([retorno(id, 'INCONFORMIDADE', true), retorno(id, 'INCONFORMIDADE', true)])
		const resolver = env.bed.resolve<ResolverPendencia>(ResolverPendencia)
		await Promise.all(rs.map(r => resolver.execute({ id, retornoId: r.id }, correspondente)))
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.INCONFORME)
		const rows = await db.select().from(retornoCaixa).where(eq(retornoCaixa.processoId, id))
		expect(rows).toHaveLength(2)
		expect(rows.every(r => r.resolvidoEm !== null)).toBe(true)
	})
	it('em conformidade preserva o bloqueio da unidade até o contrato', async () => {
		const id = await analisar()
		await retorno(id, 'CONFORMIDADE')
		expect((await processos().findById(id))?.etapa).toBe(EtapaProcesso.CONFORME)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect((await env.us.findById(env.n.unidadeId?.value as string))?.estado).toBe(
			EstadoUnidade.EM_NEGOCIACAO,
		)
	})

	/** Task 93 (reunião de 08/10): sem unidade, o VGV é o valor do empreendimento, e nada sai do estoque. */
	describe('sem unidade', () => {
		const assinarSemUnidade = async (valorDoEmpreendimento: string | null) => {
			await env.bed.destroy()
			env = await prepararFinanciamento('integration', { semUnidade: true, valorDoEmpreendimento })
			const id = await analisar()
			await retorno(id, 'CONFORMIDADE')
			return id
		}

		it('o contrato congela o valor do empreendimento como VGV', async () => {
			const id = await assinarSemUnidade('250000.00')

			await env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, corretor)

			const negociacao = await env.ns.findById(env.n.id.value)
			expect(negociacao?.etapa).toBe(EtapaNegociacao.CONTRATO_ASSINADO)
			expect(negociacao?.unidadeId).toBeNull()
			expect(negociacao?.venda?.vgv).toBe('250000.00')
		})

		it('sem o valor do empreendimento, o contrato não assina', async () => {
			const id = await assinarSemUnidade(null)

			const erro = await erroDe(
				env.bed.resolve<RegistrarContratoAssinado>(RegistrarContratoAssinado).execute({ id }, corretor),
			)

			expect(erro.code).toBe('EMPREENDIMENTO_SEM_VALOR')
			expect((await env.ns.findById(env.n.id.value))?.etapa).not.toBe(EtapaNegociacao.CONTRATO_ASSINADO)
		})
	})
})
