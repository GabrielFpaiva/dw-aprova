import { DrizzleClienteRepository } from '@cliente/repositories'
import { FollowUpRepository } from '@followup/repositories'
import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { DrizzleDocumentoRepository } from '@documento/repositories'
import { DrizzleProcessosDoCorrespondente, DrizzleUsuarioRepository } from '@equipe/repositories'
import { EscolherCorrespondente } from '@equipe/usecases'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { EtapaNegociacao } from '@negociacao/enums'
import { DrizzlePreAnaliseRepository } from '@pre-analise/repositories'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { cliente, negociacao, notificacao, processoCaixa, usuario } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import {
	CLIENTE_ID,
	CORRESPONDENTE_ID,
	CORRETOR_ID,
	criarDocumento,
	OUTRO_CORRETOR,
	semearContaDeAcesso,
} from '@test/support'
import { erroDe } from '@test/support/erro'
import { corretor, prepararFinanciamento } from '@test/support/financiamento'
import { eq, sql } from 'drizzle-orm'
import { CancelarNegociacao } from './CancelarNegociacao'
import { SinalizarDocumentacaoAnexada } from './SinalizarDocumentacaoAnexada'

/**
 * A sinalização abre o processo e só então trava a negociação para atribuir o correspondente —
 * a ordem do financiamento. `prepararFinanciamento` deixa `OUTRO_CORRETOR` como correspondente
 * disponível; a negociação volta a ficar sem ele, como `IniciarNegociacao` a deixa desde a 1D.
 */
describe('SinalizarDocumentacaoAnexada · corrida no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento()
		await db.update(negociacao).set({ correspondenteId: null }).where(eq(negociacao.id, env.n.id.value))
		// Renda informal: a primeira leva é identidade, residência e o extrato (task 105), sem contracheque.
		await db.update(cliente).set({ rendaTipo: 'INFORMAL' }).where(eq(cliente.id, CLIENTE_ID))
		for (const tipo of ['RG_CPF', 'COMPROVANTE_RESIDENCIA', 'EXTRATO_BANCARIO'] as const)
			await criarDocumento({
				clienteId: CLIENTE_ID,
				negociacaoId: env.n.id.value,
				tipo,
				situacao: 'AGUARDANDO_REVISAO',
				origem: 'WHATSAPP',
				anexadoPor: CORRETOR_ID,
			})
	})
	afterEach(async () => env.bed.destroy())

	const processos = () => env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
	const sinalizar = () =>
		new SinalizarDocumentacaoAnexada(
			env.ns,
			new DrizzleDocumentoRepository(),
			processos(),
			env.bed.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa),
			new EscolherCorrespondente(
				new DrizzleUsuarioRepository(),
				new DrizzleProcessosDoCorrespondente(),
				new DrizzlePreAnaliseRepository(),
			),
			new DrizzleUsuarioRepository(),
			new DrizzleClienteRepository(),
			new DrizzlePreAnaliseRepository(),
		).execute({ id: env.n.id.value }, corretor)
	const cancelar = () =>
		new CancelarNegociacao(
			env.ns,
			env.us,
			processos(),
			env.bed.resolve<FollowUpRepository>(FollowUpRepository),
		).execute({ id: env.n.id.value, motivo: 'cliente desistiu' }, corretor)
	const codigos = (resultados: PromiseSettledResult<unknown>[]) =>
		resultados
			.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
			.map(r => (r.reason as BaseError).code)

	it('duas sinalizações ao mesmo tempo: um processo, um correspondente, a outra recebe 409', async () => {
		const resultados = await Promise.allSettled([sinalizar(), sinalizar()])

		expect(resultados.filter(r => r.status === 'fulfilled')).toHaveLength(1)
		const [codigo] = codigos(resultados)
		expect(['PROCESSO_JA_ABERTO', 'DOCUMENTACAO_JA_SINALIZADA']).toContain(codigo as string)
		const linhas = await db.select().from(processoCaixa).where(eq(processoCaixa.negociacaoId, env.n.id.value))
		expect(linhas).toHaveLength(1)
		const final = await env.ns.findById(env.n.id.value)
		expect(final?.correspondenteId?.value).toBe(OUTRO_CORRETOR)
		expect(final?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
	})

	it('sinalizar e cancelar ao mesmo tempo nunca deixam negociação cancelada com processo vivo', async () => {
		const resultados = await Promise.allSettled([sinalizar(), cancelar()])

		for (const codigo of codigos(resultados))
			expect(['NEGOCIACAO_ENCERRADA', 'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO']).toContain(codigo)
		const cancelada = (await env.ns.findById(env.n.id.value))?.etapa === EtapaNegociacao.CANCELADA
		const vivo = await processos().findVivoDaNegociacao(env.n.id.value)
		expect(cancelada && vivo !== null).toBe(false)
	})

	it('a sinalização avisa o correspondente, e o aviso abre o processo', async () => {
		const { processoId } = await sinalizar()

		const avisos = await db.select().from(notificacao).where(eq(notificacao.tipo, 'PROCESSO_ATRIBUIDO'))
		expect(avisos.map(a => [a.destinatarioId, a.entidade, a.entidadeId])).toEqual([
			[OUTRO_CORRETOR, 'processo_caixa', processoId],
		])
	})

	/**
	 * Revisão da #297, a mesma do Codex no `conferirLevas`: a sinalização confere a primeira leva pela renda lida com
	 * trava. A renda declarada em voo (`DeclararRenda` trava o cliente e o reescreve) termina antes, e a leva cobrada é
	 * a da renda nova: sem a trava, o processo abria sem os contracheques que ela pede.
	 */
	it('a renda declarada em voo termina antes, e a sinalização cobra a primeira leva da renda nova', async () => {
		let sinalizacao: Promise<Error & { code?: string; details?: unknown }> = Promise.resolve(new Error())
		await db.transaction(async tx => {
			await tx.execute(sql`select 1 from cliente where id = ${CLIENTE_ID} for update`)
			await tx.update(cliente).set({ rendaTipo: 'FORMAL_E_INFORMAL' }).where(eq(cliente.id, CLIENTE_ID))
			sinalizacao = erroDe(sinalizar())
			await Bun.sleep(300)
		})

		expect(await sinalizacao).toMatchObject({
			code: 'DOCUMENTACAO_INCOMPLETA',
			details: { faltam: [{ tipo: 'CONTRACHEQUE', faltam: 2 }] },
		})
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).toBeNull()
	})

	/**
	 * Decisão 7 (decidida em 24/09): sem correspondente disponível, a sinalização recusa e ninguém é
	 * avisado — nem administrador, nem Gerente. Contra as regras reais, no Postgres: nenhuma linha em
	 * `notificacao`, de tipo nenhum.
	 */
	it('sem correspondente disponível: recusa, nada muda e ninguém é avisado', async () => {
		await db.update(usuario).set({ disponivel: false }).where(eq(usuario.id, OUTRO_CORRETOR))

		expect((await erroDe(sinalizar())).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
		expect((await env.ns.findById(env.n.id.value))?.correspondenteId).toBeNull()
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).toBeNull()
		expect(await db.select().from(notificacao)).toEqual([])
	})

	/**
	 * Decisão 6, revista na review interna de 24/09: a negociação atribuída antes da 1D a quem saiu
	 * da equipe vai para quem está disponível, e o aviso vai para o novo, contra as regras reais.
	 */
	it('correspondente atribuído inativo: a sinalização escolhe outro, e o aviso vai para ele', async () => {
		await semearContaDeAcesso(CORRESPONDENTE_ID)
		await db.insert(usuario).values({
			id: CORRESPONDENTE_ID,
			nome: 'Correspondente de Teste',
			email: 'correspondente@dwimoveisjp.com.br',
			papel: Papel.CORRESPONDENTE,
		})
		await db.update(usuario).set({ ativo: false }).where(eq(usuario.id, OUTRO_CORRETOR))
		await db
			.update(negociacao)
			.set({ correspondenteId: OUTRO_CORRETOR })
			.where(eq(negociacao.id, env.n.id.value))

		const { processoId, correspondenteId } = await sinalizar()

		expect(correspondenteId).toBe(CORRESPONDENTE_ID)
		expect((await env.ns.findById(env.n.id.value))?.correspondenteId?.value).toBe(CORRESPONDENTE_ID)
		const avisos = await db.select().from(notificacao).where(eq(notificacao.tipo, 'PROCESSO_ATRIBUIDO'))
		expect(avisos.map(a => [a.destinatarioId, a.entidadeId])).toEqual([[CORRESPONDENTE_ID, processoId]])
	})

	it('correspondente atribuído indisponível e ninguém mais: recusa, nada muda e ninguém é avisado', async () => {
		await db.update(usuario).set({ disponivel: false }).where(eq(usuario.id, OUTRO_CORRETOR))
		await db
			.update(negociacao)
			.set({ correspondenteId: OUTRO_CORRETOR })
			.where(eq(negociacao.id, env.n.id.value))

		expect((await erroDe(sinalizar())).code).toBe('SEM_CORRESPONDENTE_DISPONIVEL')
		expect((await env.ns.findById(env.n.id.value))?.correspondenteId?.value).toBe(OUTRO_CORRETOR)
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).toBeNull()
		expect(await db.select().from(notificacao)).toEqual([])
	})
})
