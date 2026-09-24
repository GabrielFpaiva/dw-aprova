import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { db } from '@shared/db/drizzle'
import { cliente, jornada } from '@shared/db/drizzle/schema'
import { truncar } from '@test/support'
import type { ConsultaSerasaRepository } from './ConsultaSerasaRepository'
import { DrizzleConsultaSerasaRepository } from './DrizzleConsultaSerasaRepository'
import { MockConsultaSerasaRepository } from './MockConsultaSerasaRepository'

const CPF = '52998224725'
const OUTRO_CPF = '11144477735'
const AGORA = new Date('2026-09-23T12:00:00Z')
const HORA = 3_600_000

const consulta = (resultado: ResultadoConsulta, em: Date, cpf = CPF) =>
	ConsultaSerasa.registrar({
		cpf,
		resultado,
		em,
		janelaDias: 30,
		autorId: null,
		consentimento: null,
		erro: null,
	})

/** Um cliente com jornada em `CPF_INFORMADO`: quem ainda espera o resultado da consulta. */
async function esperandoConsulta(cpf: string, estado = 'CPF_INFORMADO') {
	const clienteId = crypto.randomUUID()
	await db.insert(cliente).values({ id: clienteId, cpf })
	await db.insert(jornada).values({ id: crypto.randomUUID(), clienteId, estado })
}

for (const [nome, criar] of [
	['Mock', () => new MockConsultaSerasaRepository()],
	['Drizzle', () => new DrizzleConsultaSerasaRepository()],
] as const) {
	describe(`${nome}ConsultaSerasaRepository`, () => {
		let repo: ConsultaSerasaRepository

		beforeEach(async () => {
			await truncar(['consulta_serasa', 'jornada', 'cliente'])
			repo = criar()
		})
		afterAll(() => truncar(['consulta_serasa', 'jornada', 'cliente']))

		it('findValida devolve a respondida dentro da janela, e ignora FALHOU e outro CPF', async () => {
			await repo.save(consulta(ResultadoConsulta.FALHOU, AGORA))
			await repo.save(consulta(ResultadoConsulta.LIBERADO, AGORA, OUTRO_CPF))
			expect(await repo.findValida(CPF, AGORA)).toBeNull()

			const valida = consulta(ResultadoConsulta.BLOQUEADO, new Date(AGORA.getTime() - HORA))
			await repo.save(valida)
			expect((await repo.findValida(CPF, AGORA))?.id.value).toBe(valida.id.value)
		})

		it('findValida recusa a vencida', async () => {
			await repo.save(consulta(ResultadoConsulta.LIBERADO, new Date(AGORA.getTime() - 31 * 24 * HORA)))
			expect(await repo.findValida(CPF, AGORA)).toBeNull()
		})

		it('findPendente acha a FALHOU do CPF, e save regrava a mesma linha', async () => {
			const pendente = consulta(ResultadoConsulta.FALHOU, AGORA)
			await repo.save(pendente)

			await db.transaction(async tx => {
				const lida = await repo.findPendente(CPF, tx)
				expect(lida?.id.value).toBe(pendente.id.value)
				lida!.registrarTentativa({
					resultado: ResultadoConsulta.LIBERADO,
					em: AGORA,
					janelaDias: 30,
					erro: null,
				})
				await repo.save(lida!, tx)
			})

			expect(await repo.findPendente(CPF)).toBeNull()
			expect((await repo.findValida(CPF, AGORA))?.tentativas).toBe(2)
		})

		it('pendentesVencidas respeita teto e intervalo, mais antigas primeiro', async () => {
			for (const cpf of [CPF, OUTRO_CPF, '39053344705']) await esperandoConsulta(cpf)
			const antiga = consulta(ResultadoConsulta.FALHOU, new Date(AGORA.getTime() - 3 * HORA))
			const recente = consulta(ResultadoConsulta.FALHOU, new Date(AGORA.getTime() - 10 * 60_000), OUTRO_CPF)
			await repo.save(antiga)
			await repo.save(recente)
			const esgotada = ConsultaSerasa.restore({
				id: crypto.randomUUID(),
				cpf: '39053344705',
				resultado: ResultadoConsulta.FALHOU,
				consultadaEm: new Date(AGORA.getTime() - 5 * HORA),
				validaAte: new Date(AGORA.getTime() - 5 * HORA),
				autorId: null,
				consentimento: null,
				tentativas: 5,
				erro: 'BUREAU_INDISPONIVEL',
			})
			await repo.save(esgotada)

			const vencidas = await repo.pendentesVencidas(AGORA, { teto: 5, intervaloMs: HORA, limite: 10 })
			expect(vencidas.map(c => c.id.value)).toEqual([antiga.id.value])
		})
	})
}

describe('DrizzleConsultaSerasaRepository.pendentesVencidas', () => {
	beforeEach(() => truncar(['consulta_serasa', 'jornada', 'cliente']))
	afterAll(() => truncar(['consulta_serasa', 'jornada', 'cliente']))

	it('deixa de fora a órfã e a de jornada que já andou, para não ocuparem a rodada', async () => {
		const repo = new DrizzleConsultaSerasaRepository()
		const vencida = new Date(AGORA.getTime() - 3 * HORA)
		const esperando = consulta(ResultadoConsulta.FALHOU, vencida)
		await esperandoConsulta(CPF)
		await repo.save(esperando)
		await repo.save(consulta(ResultadoConsulta.FALHOU, vencida, OUTRO_CPF))
		await esperandoConsulta('39053344705', 'PODE_CONTINUAR')
		await repo.save(consulta(ResultadoConsulta.FALHOU, vencida, '39053344705'))

		const vencidas = await repo.pendentesVencidas(AGORA, { teto: 5, intervaloMs: HORA, limite: 10 })
		expect(vencidas.map(c => c.id.value)).toEqual([esperando.id.value])
	})
})

// A trava só existe no Postgres: no Mock é no-op, e testá-la lá não afirmaria nada.
describe('DrizzleConsultaSerasaRepository.travarCpf', () => {
	it('segura a segunda transação do mesmo CPF até o commit da primeira, e não trava outro CPF', async () => {
		const repo = new DrizzleConsultaSerasaRepository()
		const ordem: string[] = []
		let travou!: () => void
		const travado = new Promise<void>(r => {
			travou = r
		})
		let soltar!: () => void
		const segurando = new Promise<void>(r => {
			soltar = r
		})

		const primeira = db.transaction(async tx => {
			await repo.travarCpf(CPF, tx)
			travou()
			await segurando
			ordem.push('primeira')
		})
		await travado

		await db.transaction(async tx => {
			await repo.travarCpf(OUTRO_CPF, tx)
			ordem.push('outro')
		})

		const segunda = db.transaction(async tx => {
			await repo.travarCpf(CPF, tx)
			ordem.push('segunda')
		})
		// Tempo de sobra para a segunda passar, se a trava não a segurasse.
		await Bun.sleep(500)
		ordem.push('solta')
		soltar()
		await Promise.all([primeira, segunda])

		expect(ordem).toEqual(['outro', 'solta', 'primeira', 'segunda'])
	})
})
