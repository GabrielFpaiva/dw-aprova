import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { DrizzleAvisosDeDesistencia } from '@conducao/repositories'
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import { FollowUpRepository } from '@followup/repositories'
import { EtapaNegociacao } from '@negociacao/enums'
import { db } from '@shared/db/drizzle'
import { negociacao as negociacaoTabela } from '@shared/db/drizzle/schema'
import type { BaseError } from '@shared/types/BaseError'
import { eventosDe } from '@test/support'
import { corretor, gerente, prepararFinanciamento } from '@test/support/financiamento'
import { eq } from 'drizzle-orm'
import { AvisarDesistencia } from './AvisarDesistencia'
import { CancelarNegociacao } from './CancelarNegociacao'
import { ManterVenda } from './ManterVenda'

/**
 * Review da #250 (seção 1 da `revisar-pr`, "Etapa esperada conferida sem trava", #133): o "Manter venda" lia
 * a negociação sem trava. Um cancelamento que confirmava entre a leitura e o `INSERT` da trilha deixava uma
 * negociação cancelada com um "manter" depois, e o corretor recebia "Venda mantida"; dois Gerentes juntos
 * gravavam dois. Agora a decisão trava a negociação e reconfere a etapa e o aviso depois da trava.
 *
 * O portão segura a primeira transação com a trava da negociação já tomada, no ponto em que a segunda tem
 * chance de entrar. Mesmo molde de `CancelarNegociacao.corrida.test.ts`.
 */
describe('ManterVenda · corrida no Postgres', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	let avisoId: string
	beforeEach(async () => {
		env = await prepararFinanciamento()
		await db
			.update(negociacaoTabela)
			.set({ etapa: EtapaNegociacao.CONTRATO_ASSINADO, contratoAssinadoEm: new Date(), vgv: '175000.00' })
			.where(eq(negociacaoTabela.id, env.n.id.value))
		await new AvisarDesistencia(env.ns).execute({ id: env.n.id.value, motivo: 'parcela alta' }, corretor)
		avisoId = (await new DrizzleAvisosDeDesistencia().pendente(env.n.id.value))?.id as string
	})
	afterEach(async () => env.bed.destroy())

	const manter = (avisos = new DrizzleAvisosDeDesistencia()) =>
		new ManterVenda(env.ns, avisos).execute(
			{ id: env.n.id.value, motivo: 'renegociamos a entrada', avisoId },
			gerente,
		)
	const cancelar = () =>
		new CancelarNegociacao(
			env.ns,
			env.us,
			env.bed.resolve<ProcessoCaixaRepository>(ProcessoCaixaRepository),
			env.bed.resolve<FollowUpRepository>(FollowUpRepository),
		).execute({ id: env.n.id.value, motivo: 'cliente desistiu' }, gerente)

	/** Um portão: `chegou` avisa que a primeira transação está nele; `soltar` a deixa seguir. */
	const portao = () => {
		let chegou: () => void = () => {}
		const noPortao = new Promise<void>(resolve => {
			chegou = resolve
		})
		let soltar: () => void = () => {}
		const aberto = new Promise<void>(resolve => {
			soltar = resolve
		})
		return { noPortao, chegou, aberto, soltar }
	}

	/** Espera a primeira chegar ao portão, ou falhar antes dele (sem isso, um erro pendurava o teste). */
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

	it('cancelar primeiro: o "manter" espera a trava, vê a negociação cancelada e não grava nada', async () => {
		const p = portao()
		const gravar = env.ns.save.bind(env.ns)
		env.ns.save = async (negociacao, tx) => {
			env.ns.save = gravar
			p.chegou()
			await p.aberto
			return gravar(negociacao, tx)
		}
		let resultados: PromiseSettledResult<unknown>[] = []
		try {
			const cancelamento = cancelar()
			await ateOPortao(p.noPortao, cancelamento)
			const mantendo = manter()
			await Bun.sleep(200)
			p.soltar()
			resultados = await Promise.allSettled([cancelamento, mantendo])
		} finally {
			env.ns.save = gravar
		}

		expect(resultados[0]?.status).toBe('fulfilled')
		expect(((resultados[1] as PromiseRejectedResult).reason as BaseError).code).toBe(
			'ETAPA_NAO_ADMITE_MANTER_VENDA',
		)
		expect((await env.ns.findById(env.n.id.value))?.etapa).toBe(EtapaNegociacao.CANCELADA)
		expect(await eventosDe('manter_venda')).toHaveLength(0)
	})

	it('dois Gerentes ao mesmo tempo: um mantém, o outro encontra o aviso já tratado', async () => {
		const p = portao()
		const primeiroAvisos = new DrizzleAvisosDeDesistencia()
		const ler = primeiroAvisos.pendente.bind(primeiroAvisos)
		// o primeiro para depois de ler o aviso, com a trava da negociação já tomada
		primeiroAvisos.pendente = async (id, tx) => {
			const lido = await ler(id, tx)
			p.chegou()
			await p.aberto
			return lido
		}
		const primeiro = manter(primeiroAvisos)
		await ateOPortao(p.noPortao, primeiro)
		const segundo = manter()
		await Bun.sleep(200)
		p.soltar()
		const resultados = await Promise.allSettled([primeiro, segundo])

		expect(resultados[0]?.status).toBe('fulfilled')
		expect(((resultados[1] as PromiseRejectedResult).reason as BaseError).code).toBe(
			'SEM_AVISO_DE_DESISTENCIA',
		)
		expect(await eventosDe('manter_venda')).toHaveLength(1)
	})
})
