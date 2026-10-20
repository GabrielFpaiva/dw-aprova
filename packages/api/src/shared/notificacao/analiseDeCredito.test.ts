import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { AbrirProcessoCaixa, RegistrarAnaliseDeCredito } from '@financiamento/usecases'
import { Papel } from '@shared/auth'
import { db } from '@shared/db/drizzle'
import { notificacao, usuario } from '@shared/db/drizzle/schema'
import { ADMIN_ID, CORRETOR_ID, OUTRO_CORRETOR } from '@test/support'
import {
	anexarPrimeiraLeva,
	correspondente,
	gerente,
	prepararFinanciamento,
} from '@test/support/financiamento'

/**
 * Task 65 · o resultado da análise de crédito avisa o corretor da negociação, que conversa com o
 * cliente. O aprovado avisa também o correspondente, que simula a seguir — salvo quando foi ele quem
 * registrou (a derivação tira o autor).
 */
describe('aviso da análise de crédito', () => {
	let env: Awaited<ReturnType<typeof prepararFinanciamento>>
	let processoId: string
	beforeEach(async () => {
		env = await prepararFinanciamento('integration')
		// O Gerente que registra; `prepararFinanciamento` semeia só corretor e correspondente.
		await db.insert(usuario).values({
			id: ADMIN_ID,
			nome: 'Gerente de Teste',
			email: 'gerente@dwimoveisjp.com.br',
			papel: Papel.GERENTE,
		})
		// a primeira leva aprovada: a análise a confere (task 105)
		await anexarPrimeiraLeva(env.bed, env.n)
		processoId = (
			await env.bed
				.resolve<AbrirProcessoCaixa>(AbrirProcessoCaixa)
				.execute({ negociacaoId: env.n.id.value }, correspondente)
		).id
		await db.delete(notificacao)
	})
	afterEach(() => env.bed.destroy())
	const registrar = (resultado: string, quem = gerente, condicao?: string) =>
		env.bed
			.resolve<RegistrarAnaliseDeCredito>(RegistrarAnaliseDeCredito)
			.execute({ id: processoId, resultado, condicao } as never, quem)
	const avisos = () => db.select().from(notificacao)

	it('aprovado pelo Gerente avisa o corretor e o correspondente', async () => {
		await registrar('APROVADO_30')
		const lidos = await avisos()
		expect(lidos.map(a => a.destinatarioId).sort()).toEqual([CORRETOR_ID, OUTRO_CORRETOR].sort())
		const doCorretor = lidos.find(a => a.destinatarioId === CORRETOR_ID)
		expect(doCorretor).toMatchObject({
			tipo: 'CONSULTA_DE_CREDITO',
			titulo: 'Crédito aprovado',
			entidade: 'negociacao',
			entidadeId: env.n.id.value,
		})
		expect(doCorretor?.descricao).toContain('30% do imóvel')
		expect(lidos.find(a => a.destinatarioId === OUTRO_CORRETOR)).toMatchObject({
			entidade: 'processo_caixa',
			entidadeId: processoId,
		})
		expect(lidos.map(a => a.destinatarioId)).not.toContain(ADMIN_ID)
	})

	it('aprovado pelo correspondente avisa só o corretor', async () => {
		await registrar('APROVADO_25', correspondente)
		const lidos = await avisos()
		expect(lidos.map(a => a.destinatarioId)).toEqual([CORRETOR_ID])
		expect(lidos[0]?.descricao).toContain('25% do imóvel')
	})

	it('recusado e condicionado avisam o corretor, sem o texto da condição', async () => {
		await registrar('CONDICIONADO', correspondente, 'Entrada mínima de R$ 20 mil')
		const [aviso, ...resto] = await avisos()
		expect(resto).toHaveLength(0)
		expect(aviso).toMatchObject({ destinatarioId: CORRETOR_ID, titulo: 'Crédito condicionado' })
		expect(aviso?.descricao).not.toContain('R$ 20 mil')
	})
})
