import 'reflect-metadata'
import { afterAll, beforeEach, describe, expect, it } from 'bun:test'
import { ConsultaSerasa } from '@credito/entities'
import { ResultadoConsulta } from '@credito/enums'
import { db } from '@shared/db/drizzle'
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

for (const [nome, criar] of [
	['Mock', () => new MockConsultaSerasaRepository()],
	['Drizzle', () => new DrizzleConsultaSerasaRepository()],
] as const) {
	describe(`${nome}ConsultaSerasaRepository`, () => {
		let repo: ConsultaSerasaRepository

		beforeEach(async () => {
			await truncar(['consulta_serasa'])
			repo = criar()
		})
		afterAll(() => truncar(['consulta_serasa']))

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
