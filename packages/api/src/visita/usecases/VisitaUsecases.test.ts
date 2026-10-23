import 'reflect-metadata'
import { beforeEach, describe, expect, it } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
import { MockInteresseRepository } from '@interesse/repositories'
import { Papel } from '@shared/auth/Papel'
import type { BaseError } from '@shared/types/BaseError'
import { tryCatchAsync } from '@shared/utils/TryCatch'
import { ADMIN_ID, eventosDe, truncar } from '@test/support'
import { Visita } from '@visita/entities'
import { TipoLembrete } from '@visita/enums'
import { MockLembreteRepository, MockVisitaRepository } from '@visita/repositories'
import { AgendarVisita } from './AgendarVisita'
import { CancelarVisita } from './CancelarVisita'
import { ListarVisitas } from './ListarVisitas'
import { ReagendarVisita } from './ReagendarVisita'
import { RegistrarDesfecho } from './RegistrarDesfecho'

const CORRETOR = '9b2e7d41-6c3a-4f58-8e07-1a5b9c2d3e4f'
const OUTRO_CORRETOR = '1d4c8b72-3e5f-4a69-9b80-2c7d1e5f6a3b'
const CORRESPONDENTE = '8f1e2d3c-4b5a-4968-8778-6a5b4c3d2e1f'

const corretor = { usuario: { id: CORRETOR, email: 'corretor@dw.com', papel: Papel.CORRETOR } }
const outroCorretor = { usuario: { id: OUTRO_CORRETOR, email: 'outro@dw.com', papel: Papel.CORRETOR } }
const correspondente = {
	usuario: { id: CORRESPONDENTE, email: 'corresp@dw.com', papel: Papel.CORRESPONDENTE },
}
/** Hub sem admin: o Gerente vê, não opera (decisão 11). */
const gerente = { usuario: { id: ADMIN_ID, email: 'gerente@dw.com', papel: Papel.GERENTE } }

const daquiA = (horas: number) => new Date(Date.now() + horas * 60 * 60 * 1000)

describe('visita · usecases', () => {
	let visitas: MockVisitaRepository
	let lembretes: MockLembreteRepository
	let interesses: MockInteresseRepository
	let agendar: AgendarVisita
	let reagendar: ReagendarVisita
	let cancelar: CancelarVisita
	let desfecho: RegistrarDesfecho
	let listar: ListarVisitas
	let clienteId: string

	/** Um interesse em `CONTATO_REALIZADO`, que é o único estado de onde se agenda. */
	const comContato = async (corretorId: string | null = CORRETOR) => {
		const interesse = Interesse.criar({ clienteId, unidadeId: randomUUID(), corretorId })
		interesse.avancar()
		await interesses.save(interesse)
		return interesse
	}

	/** Um interesse que já passou da visita e escolheu a unidade. */
	const comUnidadeEscolhida = async (corretorId: string | null = CORRETOR) => {
		const interesse = Interesse.criar({ clienteId, unidadeId: randomUUID(), corretorId })
		interesse.avancar()
		interesse.avancar()
		interesse.avancar()
		await interesses.save(interesse)
		return interesse
	}

	const entrada = (interesseId: string, inicioEm = daquiA(72)) => ({
		interesseId,
		inicioEm,
		local: 'Estande de vendas',
	})

	beforeEach(async () => {
		// Repositórios Mock, mas o evento vai ao Postgres pela transação do usecase.
		await truncar(['evento_auditoria'])
		visitas = new MockVisitaRepository()
		lembretes = new MockLembreteRepository()
		interesses = new MockInteresseRepository()
		agendar = new AgendarVisita(visitas, lembretes, interesses)
		reagendar = new ReagendarVisita(visitas, lembretes)
		cancelar = new CancelarVisita(visitas, lembretes)
		desfecho = new RegistrarDesfecho(visitas)
		listar = new ListarVisitas(visitas)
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
		expect(visita?.unidadeId?.value).toBe(interesse.unidadeId?.value)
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

	it('agenda com o interesse em UNIDADE_ESCOLHIDA sem mexer na etapa', async () => {
		const interesse = await comUnidadeEscolhida()

		await agendar.execute(entrada(interesse.id.value), corretor)

		expect((await interesses.findById(interesse.id.value))?.estado).toBe(EstadoInteresse.UNIDADE_ESCOLHIDA)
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

	/** #343 (gerente opera como corretor): o Gerente passa da checagem de papel; o correspondente segue de fora. */
	it('o Gerente passa da checagem de papel ao agendar, e o correspondente é recusado', async () => {
		const interesse = await comContato(OUTRO_CORRETOR)

		const doGerente = await tryCatchAsync(() => agendar.execute(entrada(interesse.id.value), gerente))
		expect((doGerente.error as BaseError<string> | null)?.code).not.toBe('NAO_AUTORIZADO')

		const doCorrespondente = await tryCatchAsync(() =>
			agendar.execute(entrada(interesse.id.value), {
				usuario: { id: OUTRO_CORRETOR, email: 'c@dw.com', papel: Papel.CORRESPONDENTE },
			}),
		)
		expect((doCorrespondente.error as BaseError<string>).code).toBe('NAO_AUTORIZADO')
	})

	it('reagendar move a visita, grava o histórico e troca a fila', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)

		const saida = await reagendar.execute(
			{ id, inicioEm: daquiA(96), motivo: 'cliente pediu outro dia' },
			corretor,
		)

		expect(saida.inicioEm.getTime()).toBeGreaterThan(daquiA(90).getTime())
		expect(await visitas.historicoDaVisita(id)).toHaveLength(1)

		const fila = await lembretes.pendentesDaVisita(id)
		expect(fila.map(l => l.tipo)).toEqual([
			TipoLembrete.AVISO_ALTERACAO,
			TipoLembrete.LEMBRETE_24H,
			TipoLembrete.LEMBRETE_2H,
		])
	})

	it('reagendar para o mesmo horário recusa e não deixa rastro nenhum', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)
		const visitaAntes = await visitas.findById(id)
		const filaAntes = await lembretes.pendentesDaVisita(id)

		const { error } = await tryCatchAsync(() =>
			reagendar.execute({ id, inicioEm: visitaAntes?.inicioEm }, corretor),
		)

		expect((error as BaseError<string>).code).toBe('TRANSICAO_DE_VISITA_INVALIDA')
		expect(await visitas.historicoDaVisita(id)).toHaveLength(0)
		expect(await lembretes.pendentesDaVisita(id)).toEqual(filaAntes)
		expect(await eventosDe('reagendar_visita')).toHaveLength(0)
	})

	it('cancelar esvazia os pendentes e deixa só o aviso de cancelamento', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)

		await cancelar.execute({ id, motivo: 'cliente desmarcou' }, corretor)

		expect((await lembretes.pendentesDaVisita(id)).map(l => l.tipo)).toEqual([
			TipoLembrete.AVISO_CANCELAMENTO,
		])
		expect((await visitas.findById(id))?.motivoEncerramento).toBe('cliente desmarcou')
	})

	it('agendar, reagendar e cancelar deixam evento no cliente do interesse', async () => {
		const interesse = await comContato()
		const inicio = daquiA(72)
		const { id } = await agendar.execute(entrada(interesse.id.value, inicio), corretor)
		const novo = daquiA(96)
		await reagendar.execute({ id, inicioEm: novo, motivo: 'cliente pediu outro dia' }, corretor)
		await cancelar.execute({ id, motivo: 'cliente desmarcou' }, corretor)

		expect((await eventosDe('agendar_visita'))[0]).toMatchObject({
			entidadeId: id,
			clienteId,
			autorId: CORRETOR,
			dados: { interesseId: interesse.id.value, inicioEm: inicio.toISOString() },
		})
		expect((await eventosDe('reagendar_visita'))[0]?.dados).toEqual({
			inicioAnterior: inicio.toISOString(),
			inicioNovo: novo.toISOString(),
			motivo: 'cliente pediu outro dia',
		})
		expect((await eventosDe('cancelar_visita'))[0]?.dados).toMatchObject({ motivo: 'cliente desmarcou' })
	})

	it('o desfecho de uma visita que já aconteceu deixa evento', async () => {
		const interesse = await comContato()
		// Agendada há dez horas para duas horas atrás: `agora` é parâmetro do `criar`.
		const visita = Visita.criar(
			{
				interesseId: interesse.id.value,
				clienteId,
				unidadeId: interesse.unidadeId?.value,
				corretorId: CORRETOR,
				inicioEm: daquiA(-2),
				local: 'Estande de vendas',
			},
			daquiA(-10),
		)
		await visitas.save(visita)

		await desfecho.execute({ id: visita.id.value, compareceu: true }, corretor)

		expect((await eventosDe('registrar_desfecho_da_visita'))[0]).toMatchObject({
			entidadeId: visita.id.value,
			clienteId,
			dados: { compareceu: true },
		})
	})

	it('cancelar com motivo só de espaço em branco recusa: não é um motivo de verdade', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)

		const { error } = await tryCatchAsync(() => cancelar.execute({ id, motivo: '   ' }, corretor))

		expect((error as Error).name).toBe('ZodError')
	})

	it('cancelar visita já encerrada recusa', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)
		await cancelar.execute({ id, motivo: 'cliente desmarcou' }, corretor)

		const { error } = await tryCatchAsync(() => cancelar.execute({ id, motivo: 'de novo' }, corretor))

		expect((error as BaseError<string>).code).toBe('TRANSICAO_DE_VISITA_INVALIDA')
	})

	it('o desfecho não vale antes da hora marcada', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)

		const { error } = await tryCatchAsync(() => desfecho.execute({ id, compareceu: true }, corretor))

		expect((error as BaseError<string>).code).toBe('TRANSICAO_DE_VISITA_INVALIDA')
	})

	it('a visita de outro corretor não existe para quem pergunta', async () => {
		const interesse = await comContato()
		const { id } = await agendar.execute(entrada(interesse.id.value), corretor)

		const { error } = await tryCatchAsync(() => cancelar.execute({ id, motivo: 'qualquer' }, outroCorretor))

		expect((error as BaseError<string>).code).toBe('VISITA_NAO_ENCONTRADA')
	})

	it('listar devolve a agenda ordenada, com o link montado', async () => {
		const primeiro = await comContato()
		const segundo = await comContato()
		const distante = await agendar.execute(entrada(segundo.id.value, daquiA(120)), corretor)
		const proxima = await agendar.execute(entrada(primeiro.id.value, daquiA(72)), corretor)

		const saida = await listar.execute({}, corretor)

		expect(saida.visitas.map(v => v.id)).toEqual([proxima.id, distante.id])
		expect(saida.visitas[0]?.linkDaAgenda).toContain('calendar.google.com')
	})

	it('listar filtra por interesse', async () => {
		const primeiro = await comContato()
		const segundo = await comContato()
		const alvo = await agendar.execute(entrada(primeiro.id.value), corretor)
		await agendar.execute(entrada(segundo.id.value, daquiA(96)), corretor)

		const saida = await listar.execute({ interesseId: primeiro.id.value }, corretor)

		expect(saida.visitas.map(v => v.id)).toEqual([alvo.id])
	})

	it('o correspondente não lista visita nenhuma', async () => {
		const interesse = await comContato()
		await agendar.execute(entrada(interesse.id.value), corretor)

		const { error } = await tryCatchAsync(() => listar.execute({}, correspondente))

		expect((error as BaseError<string>).code).toBe('NAO_AUTORIZADO')
	})

	/** Hub sem admin: o Gerente lê a agenda de qualquer carteira (decisão 11). */
	it('o Gerente lista as visitas de qualquer carteira', async () => {
		const interesse = await comContato()
		await agendar.execute(entrada(interesse.id.value), corretor)

		const lidas = await listar.execute({}, gerente)

		expect(Array.isArray(lidas.visitas)).toBe(true)
	})
})
