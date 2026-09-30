import 'reflect-metadata'
import { describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Unidade } from '@estoque/entities'
import { db } from '@shared/db/drizzle'
import { empreendimento, unidade } from '@shared/db/drizzle/schema'
import type { Transaction } from '@shared/types/UnitOfWork'
import { DrizzleUnidadeRepository } from './DrizzleEstoqueRepository'
import type { UnidadeRepository } from './EstoqueRepository'
import { MockUnidadeRepository } from './MockEstoqueRepository'

/**
 * A faixa de quartos e de metragem das unidades disponíveis, de vários empreendimentos numa leitura
 * só. É o que a vitrine anônima da landing lê (task 74, review da #178): uma consulta por
 * empreendimento, em paralelo e sem sessão, tomava o pool do Postgres.
 */
type Linha = { empreendimento: string; quartos: number; metragem: number; estado?: 'DISPONIVEL' | 'VENDIDA' }

const A = randomUUID()
const B = randomUUID()
const C = randomUUID()
const SEM_UNIDADE = randomUUID()
const LINHAS: Linha[] = [
	{ empreendimento: A, quartos: 2, metragem: 42.5 },
	{ empreendimento: A, quartos: 3, metragem: 58 },
	{ empreendimento: A, quartos: 4, metragem: 90, estado: 'VENDIDA' },
	{ empreendimento: B, quartos: 1, metragem: 30 },
	{ empreendimento: C, quartos: 5, metragem: 120 },
]
const ESPERADO = new Map([
	[A, { quartos: { de: 2, ate: 3 }, metragem: { de: 42.5, ate: 58 } }],
	[B, { quartos: { de: 1, ate: 1 }, metragem: { de: 30, ate: 30 } }],
])

class Desfazer extends Error {}

describe('UnidadeRepository.faixasDasDisponiveis', () => {
	it('Mock: agrupa por empreendimento, só as disponíveis e só os pedidos', async () => {
		const repo = new MockUnidadeRepository()
		for (const [i, l] of LINHAS.entries()) {
			const u = Unidade.criar({
				empreendimentoId: l.empreendimento,
				bloco: 'A',
				numero: String(i),
				andar: 1,
				planta: '2Q',
				quartos: l.quartos,
				metragem: l.metragem,
				valor: '1.00',
			})
			if (l.estado === 'VENDIDA') u.entrarEmNegociacao()
			await repo.save(u)
		}
		await conferir(repo)
	})

	it('Drizzle: a mesma resposta, numa consulta só', async () => {
		try {
			await db.transaction(async tx => {
				for (const id of [A, B, C, SEM_UNIDADE])
					await tx.insert(empreendimento).values({
						id,
						nome: id,
						endereco: { logradouro: 'R', numero: '1', bairro: 'B', cidade: 'C', uf: 'PB', cep: '58000000' },
						descricao: '',
						caracteristicas: [],
						galeria: [],
					})
				for (const [i, l] of LINHAS.entries())
					await tx.insert(unidade).values({
						id: randomUUID(),
						empreendimentoId: l.empreendimento,
						bloco: 'A',
						numero: String(i),
						andar: 1,
						planta: '2Q',
						quartos: l.quartos,
						metragem: l.metragem.toFixed(2),
						valor: '1.00',
						estado: l.estado ?? 'DISPONIVEL',
					})
				await conferir(new DrizzleUnidadeRepository(), tx)
				throw new Desfazer()
			})
		} catch (erro) {
			if (!(erro instanceof Desfazer)) throw erro
		}
	})

	it('lista vazia: nada, sem consultar', async () => {
		expect((await new DrizzleUnidadeRepository().faixasDasDisponiveis([])).size).toBe(0)
	})
})

async function conferir(repo: UnidadeRepository, tx?: Transaction) {
	const faixas = await repo.faixasDasDisponiveis([A, B, SEM_UNIDADE], tx)
	expect(faixas).toEqual(ESPERADO)
}
