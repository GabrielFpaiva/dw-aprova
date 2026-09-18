import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { TipoLembrete } from '@visita/enums'
import { MockLembreteRepository, MockVisitaRepository } from '@visita/repositories'
import { AgendarVisita } from './AgendarVisita'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}

const daquiA = (horas: number) => new Date(Date.now() + horas * 60 * 60 * 1000)

describe('visita · usecases', () => {
	let visitas: MockVisitaRepository
	let lembretes: MockLembreteRepository
	let interesses: MockInteresseRepository
	let agendar: AgendarVisita
	let clienteId: string

	/** Um interesse em `CONTATO_REALIZADO`, que é o único estado de onde se agenda. */
	const comContato = async (corretorId: string | null = CORRETOR) => {
		const interesse = Interesse.criar({ clienteId, unidadeId: randomUUID(), corretorId })
		interesse.avancar()
		await interesses.save(interesse)
		return interesse
	}

	const entrada = (interesseId: string, inicioEm = daquiA(72)) => ({
		interesseId,
		inicioEm,
		local: 'Estande de vendas',
	})

	beforeEach(() => {
		visitas = new MockVisitaRepository()
		lembretes = new MockLembreteRepository()
		interesses = new MockInteresseRepository()
		agendar = new AgendarVisita(visitas, lembretes, interesses)
		clienteId = randomUUID()
	})

	it('agenda, devolve o link da agenda e avança a etapa do interesse', async () => {
		const interesse = await comContato()

		const saida = await agendar.execute(entrada(interesse.id.value), corretor)

		expect(saida.linkDaAgenda).toContain('calendar.google.com')
		expect(saida.fimEm.getTime() - saida.inicioEm.getTime()).toBe(60 * 60 * 1000)

		const salvo = await interesses.findById(interesse.id.value)
		expect(salvo?.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
	})

	it('copia cliente, unidade e corretor do interesse, e não da entrada', async () => {
		const interesse = await comContato()

		const saida = await agendar.execute(entrada(interesse.id.value), corretor)
		const visita = await visitas.findById(saida.id)

		expect(visita?.clienteId.value).toBe(clienteId)
		expect(visita?.unidadeId.value).toBe(interesse.unidadeId.value)
		expect(visita?.corretorId?.value).toBe(CORRETOR)
	})

	it('enfileira a confirmação e as duas antecedências', async () => {
		const interesse = await comContato()

		const saida = await agendar.execute(entrada(interesse.id.value), corretor)

		expect((await lembretes.pendentesDaVisita(saida.id)).map(l => l.tipo)).toEqual([
			TipoLembrete.CONFIRMACAO,
			TipoLembrete.LEMBRETE_24H,
			TipoLembrete.LEMBRETE_2H,
		])
	})

	it('interesse ainda em RECEBIDO recusa: ninguém contatou o cliente', async () => {
		const interesse = Interesse.criar({ clienteId, unidadeId: randomUUID(), corretorId: CORRETOR })
		await interesses.save(interesse)

		const { error } = await tryCatchAsync(() => agendar.execute(entrada(interesse.id.value), corretor))

		expect((error as BaseError<string>).code).toBe('INTERESSE_SEM_CONTATO')
	})

	it('interesse encerrado recusa', async () => {
		const interesse = await comContato()
		interesse.encerrar()
		await interesses.save(interesse)

		const { error } = await tryCatchAsync(() => agendar.execute(entrada(interesse.id.value), corretor))

		expect((error as BaseError<string>).code).toBe('INTERESSE_ENCERRADO')
	})

	it('remarcar depois de cancelar não tenta avançar a etapa de novo', async () => {
		const interesse = await comContato()
		const primeira = await agendar.execute(entrada(interesse.id.value), corretor)

		const visita = await visitas.findById(primeira.id)
		visita?.cancelar('cliente desmarcou')
		if (visita) await visitas.save(visita)

		const segunda = await agendar.execute(entrada(interesse.id.value, daquiA(96)), corretor)

		expect(segunda.id).not.toBe(primeira.id)
		expect((await interesses.findById(interesse.id.value))?.estado).toBe(EstadoInteresse.VISITA_AGENDADA)
	})

	it('o interesse de outro corretor não existe para quem pergunta', async () => {
		const interesse = await comContato(OUTRO_CORRETOR)

		const { error } = await tryCatchAsync(() => agendar.execute(entrada(interesse.id.value), corretor))

		expect((error as BaseError<string>).code).toBe('INTERESSE_NAO_ENCONTRADO')
	})

	it('o correspondente não agenda visita', async () => {
		const interesse = await comContato()

		const { error } = await tryCatchAsync(() => agendar.execute(entrada(interesse.id.value), correspondente))

		expect((error as BaseError<string>).code).toBe('NAO_AUTORIZADO')
	})

	it('não agenda no passado', async () => {
		const interesse = await comContato()

		const { error } = await tryCatchAsync(() =>
			agendar.execute(entrada(interesse.id.value, daquiA(-2)), corretor),
		)

		expect((error as BaseError<string>).code).toBe('VISITA_NO_PASSADO')
	})

	it('o admin geral agenda em interesse de qualquer corretor', async () => {
		const interesse = await comContato(OUTRO_CORRETOR)
		const admin = { usuario: { id: randomUUID(), email: 'admin@dw.com', papel: Papel.ADMIN_GERAL } }

		const saida = await agendar.execute(entrada(interesse.id.value), admin)

		expect((await visitas.findById(saida.id))?.corretorId?.value).toBe(OUTRO_CORRETOR)
	})
})
