import 'reflect-metadata'
import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { db } from '@shared/db/drizzle'
import { empreendimento } from '@shared/db/drizzle/schema'
import { MockFotoStorage } from '@shared/storage/MockFotoStorage'
import { ListarEmpreendimentos, VitrineDeEmpreendimentos } from '../usecases'
import { DrizzleEmpreendimentoRepository, DrizzleUnidadeRepository } from './DrizzleEstoqueRepository'

/**
 * Produção, 21/10: o "PORTO RESORT I" publicado com `endereco.cep` nulo fazia o `Empreendimento.restore` lançar
 * `EMPREENDIMENTO_CORROMPIDO`, e um imóvel ruim derrubava com 500 a vitrine inteira do site. A leitura de vários pula o
 * que não restaura e avisa no log, com o id e o motivo; os outros saem.
 */
const VALIDO = randomUUID()
const SEM_CEP = randomUUID()
const endereco = {
	logradouro: 'Rua das Acácias',
	numero: '120',
	bairro: 'Mangabeira',
	cidade: 'João Pessoa',
	uf: 'PB',
	cep: '58055-000',
}

class Desfazer extends Error {}

async function comOsDois<T>(
	ler: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>,
): Promise<T> {
	let resultado!: T
	try {
		await db.transaction(async tx => {
			await tx.insert(empreendimento).values([
				{
					id: VALIDO,
					nome: 'Válido',
					endereco,
					descricao: 'ok',
					caracteristicas: [],
					galeria: [],
					publicado: true,
					valor: null,
				},
				{
					id: SEM_CEP,
					nome: 'PORTO RESORT I',
					endereco: { ...endereco, cep: null as unknown as string },
					descricao: 'ruim',
					caracteristicas: [],
					galeria: [],
					publicado: true,
					valor: null,
				},
			])
			resultado = await ler(tx)
			throw new Desfazer()
		})
	} catch (erro) {
		if (!(erro instanceof Desfazer)) throw erro
	}
	return resultado
}

describe('empreendimento que não restaura, numa lista (produção, 21/10)', () => {
	let log: ReturnType<typeof spyOn>
	beforeEach(() => {
		log = spyOn(console, 'error').mockImplementation(() => {})
	})
	afterEach(() => log.mockRestore())

	it('a vitrine devolve o válido e pula o corrompido, com o id e o motivo no log', async () => {
		const vitrine = new VitrineDeEmpreendimentos(
			new MockFotoStorage(),
			new DrizzleEmpreendimentoRepository(),
			new DrizzleUnidadeRepository(),
		)
		const r = await comOsDois(tx => vitrine.execute({}, { tx }))
		const ids = r.empreendimentos.map(e => e.id)
		expect(ids).toContain(VALIDO)
		expect(ids).not.toContain(SEM_CEP)
		const linhas: string[] = log.mock.calls.map((c: unknown[]) => JSON.stringify(c))
		expect(linhas.some(l => l.includes(SEM_CEP) && l.includes('endereço inválido'))).toBe(true)
		// o endereço do imóvel não vai para o log
		expect(linhas.some(l => l.includes('Rua das Acácias'))).toBe(false)
	})

	it('o repositório pula o corrompido também para quem lista tudo (o Hub)', async () => {
		const lidos = await comOsDois(tx => new DrizzleEmpreendimentoRepository().list({}, tx))
		const ids = lidos.map(e => e.id.value)
		expect(ids).toContain(VALIDO)
		expect(ids).not.toContain(SEM_CEP)
	})
})

// o `ListarEmpreendimentos` lê pelo mesmo `list`: a correção no repositório cobre os dois
void ListarEmpreendimentos
