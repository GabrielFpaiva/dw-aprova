import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { EstadoUnidade } from '@estoque/enums'
import { EtapaProcesso } from '@financiamento/enums'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { AbrirProcessoCaixa } from '@financiamento/usecases'
import { FollowUpRepository } from '@followup/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { notificacao } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { correspondente, corretor, prepararFinanciamento } from '@test/support/financiamento'
import { eq } from 'drizzle-orm'
import { CancelarNegociacao } from './CancelarNegociacao'

/**
 * O cancelamento e a abertura do processo disputam a mesma negociação. A ordem de travas é a do
 * financiamento — processo antes da negociação (`AbrirProcessoCaixa`, `RegistrarContratoAssinado`)
 * —, e o que estes testes garantem é o invariante: nunca sobra negociação cancelada com processo
 * vivo na Caixa, nem negociação viva com a unidade devolvida.
 *
 * O portão segura a primeira gravação da negociação, com a trava dela já tomada, no ponto em que
 * a outra transação tem chance de entrar. Mesmo molde de `AbrirProcessoCaixa.corrida.test.ts`.
 */
describe('CancelarNegociacao · corrida no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	beforeEach(async () => {
		env = await prepararFinanciamento()
	})
	afterEach(async () => env.bed.destroy())

	const processos = () => env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository)
	const cancelar = () =>
		new CancelarNegociacao(
			env.ns,
			env.us,
			processos(),
			env.bed.resolve<FollowUpRepository>(FollowUpRepository),
		).execute({ id: env.n.id.value, motivo: 'cliente desistiu' }, corretor)
	const abrir = () =>
		env.bed
			.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa)
			.execute({ negociacaoId: env.n.id.value }, correspondente)

	/**
	 * Espera a primeira transação chegar ao portão — ou falhar antes dele. Sem a segunda saída, um
	 * erro antes do `save` (conexão caída, regra recusando) deixava `noPortao` pendurado para sempre,
	 * e o teste estourava os 60 s sem dizer por quê.
	 */
	const ateOPortao = (noPortao: Promise<void>, primeira: Promise<unknown>) =>
		Promise.race([
			noPortao,
			primeira.then(
				() => {
					throw new Error('a primeira transação terminou sem passar pelo portão')
				},
				(erro: unknown) => {
					throw erro
				},
			),
		])

	const portaoNoSave = () => {
		const gravar = env.ns.save.bind(env.ns)
		let chegou: () => void = () => {}
		const noPortao = new Promise<void>(resolve => {
			chegou = resolve
		})
		let soltar: () => void = () => {}
		const portao = new Promise<void>(resolve => {
			soltar = resolve
		})
		env.ns.save = async (negociacao, tx) => {
			env.ns.save = gravar
			chegou()
			await portao
			return gravar(negociacao, tx)
		}
		const restaurar = () => {
			env.ns.save = gravar
		}
		return { noPortao, soltar, restaurar }
	}

	it('cancelar primeiro: a abertura paralela esbarra na negociação cancelada e o processo não nasce', async () => {
		const p = portaoNoSave()
		let resultados: PromiseSettledResult<unknown>[] = []
		try {
			const cancelamento = cancelar()
			await ateOPortao(p.noPortao, cancelamento)
			const abertura = abrir()
			await Bun.sleep(200)
			p.soltar()
			resultados = await Promise.allSettled([cancelamento, abertura])
		} finally {
			p.restaurar()
		}

		expect(resultados[0]?.status).toBe('fulfilled')
		expect(((resultados[1] as PromiseRejectedResult).reason as BaseError).code).toBe('NEGOCIACAO_ENCERRADA')
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).toBeNull()
		expect((await env.us.findById(env.n.unidadeId.value))?.estado).toBe(EstadoUnidade.DISPONIVEL)
	})

	it('abrir primeiro: o cancelamento que não viu o processo recusa, e a nova tentativa o encerra', async () => {
		const p = portaoNoSave()
		let resultados: PromiseSettledResult<unknown>[] = []
		try {
			const abertura = abrir()
			await ateOPortao(p.noPortao, abertura)
			const cancelamento = cancelar()
			await Bun.sleep(200)
			p.soltar()
			resultados = await Promise.allSettled([abertura, cancelamento])
		} finally {
			p.restaurar()
		}

		expect(resultados[0]?.status).toBe('fulfilled')
		expect(((resultados[1] as PromiseRejectedResult).reason as BaseError).code).toBe(
			'PROCESSO_ABERTO_DURANTE_O_CANCELAMENTO',
		)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.FINANCIAMENTO_EM_ANDAMENTO)
		expect(await processos().findVivoDaNegociacao(env.n.id.value)).not.toBeNull()
		expect((await env.us.findById(env.n.unidadeId.value))?.estado).toBe(EstadoUnidade.EM_NEGOCIACAO)

		const segunda = await cancelar()
		expect(segunda.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect((await processos().findById(segunda.processoEncerradoId as string))?.etapa).toBe(
			EtapaProcesso.CANCELADO,
		)
	})

	it('cancelar com processo vivo encerra o processo e avisa o correspondente', async () => {
		const { id } = await abrir()

		const { processoEncerradoId } = await cancelar()

		expect(processoEncerradoId).toBe(id)
		const processo = await processos().findById(id)
		expect(processo?.etapa).toBe(EtapaProcesso.CANCELADO)
		expect(processo?.encerradoEm).toBeInstanceOf(Date)
		const avisos = await db.select().from(notificacao).where(eq(notificacao.tipo, 'NEGOCIACAO_CANCELADA'))
		expect(avisos.map(a => [a.destinatarioId, a.entidade, a.entidadeId])).toEqual([
			[correspondente.usuario.id, 'processo_caixa', id],
		])
	})
})
