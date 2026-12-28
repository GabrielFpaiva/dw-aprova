import { afterAll, afterEach, describe, expect, it, spyOn } from 'bun:test'
import { Mensagem } from '@atendimento/entities'
import { AutorMensagem } from '@atendimento/enums'
import { MockChaveDaDuda, MockMensagemRepository } from '@atendimento/repositories'
import type { Responder } from '@atendimento/usecases'
import { Atendente } from './Atendente'

const UMA_HORA = 60 * 60_000
const dormir = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** O `Responder` de mentira: anota cada rodada, com início e fim, e pode demorar ou falhar. */
function responderFalso(opcoes: { demora?: number; falhaEm?: string } = {}) {
	const rodadas: { conversaId: string; inicio: number; fim: number }[] = []
	const responder = {
		async execute({ conversaId }: { conversaId: string }) {
			const inicio = performance.now()
			await dormir(opcoes.demora ?? 0)
			rodadas.push({ conversaId, inicio, fim: performance.now() })
			if (conversaId === opcoes.falhaEm) throw new Error('falhou')
			return { enviadas: 1 }
		},
	}
	return { rodadas, responder: responder as unknown as Responder }
}

class AtendenteDeTeste extends Atendente {
	protected override espera = 30
}

describe('Atendente', () => {
	const logs: string[] = []
	const erroDoConsole = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
		logs.push(args.join(' '))
	})

	afterEach(() => {
		logs.length = 0
		erroDoConsole.mockClear()
	})

	afterAll(() => {
		erroDoConsole.mockRestore()
	})

	it('mensagens seguidas da mesma conversa viram uma rodada só, depois da espera', async () => {
		const { rodadas, responder } = responderFalso()
		const atendente = new AtendenteDeTeste(responder, new MockMensagemRepository(), new MockChaveDaDuda())

		atendente.agendar('a')
		await dormir(10)
		atendente.agendar('a')
		atendente.agendar('a')
		expect(rodadas).toEqual([])
		await atendente.ocioso()

		expect(rodadas.map(r => r.conversaId)).toEqual(['a'])
	})

	it('conversas diferentes rodam cada uma a sua, em paralelo', async () => {
		const { rodadas, responder } = responderFalso({ demora: 40 })
		const atendente = new AtendenteDeTeste(responder, new MockMensagemRepository(), new MockChaveDaDuda())

		atendente.agendar('a')
		atendente.agendar('b')
		await atendente.ocioso()

		const [a, b] = rodadas
		expect(rodadas.map(r => r.conversaId).sort()).toEqual(['a', 'b'])
		expect((b?.inicio ?? 0) < (a?.fim ?? 0)).toBe(true)
	})

	it('mensagem nova durante a rodada: outra rodada depois, nunca duas ao mesmo tempo', async () => {
		const { rodadas, responder } = responderFalso({ demora: 60 })
		const atendente = new AtendenteDeTeste(responder, new MockMensagemRepository(), new MockChaveDaDuda())

		atendente.agendar('a')
		await dormir(45)
		atendente.agendar('a')
		await atendente.ocioso()

		const [primeira, segunda] = rodadas
		expect(rodadas).toHaveLength(2)
		expect((segunda?.inicio ?? 0) >= (primeira?.fim ?? Number.POSITIVE_INFINITY)).toBe(true)
	})

	it('a rodada que falha vai ao log sem conteúdo e não trava a próxima', async () => {
		const { rodadas, responder } = responderFalso({ falhaEm: 'a' })
		const atendente = new AtendenteDeTeste(responder, new MockMensagemRepository(), new MockChaveDaDuda())

		atendente.agendar('a')
		await atendente.ocioso()
		atendente.agendar('a')
		await atendente.ocioso()

		expect(rodadas).toHaveLength(2)
		expect(logs.join('\n')).toContain('[atendimento] rodada falhou')
	})

	it('a rodada que pede outra volta à fila', async () => {
		let rodadas = 0
		const responder = {
			execute: async () => (++rodadas === 1 ? { enviadas: 1, responderDeNovo: true } : { enviadas: 1 }),
		} as unknown as Responder
		const atendente = new AtendenteDeTeste(responder, new MockMensagemRepository(), new MockChaveDaDuda())

		atendente.agendar('a')
		await atendente.ocioso()

		expect(rodadas).toBe(2)
	})

	it('retoma quem escreveu há menos de 1 h e ficou sem resposta', async () => {
		const { rodadas, responder } = responderFalso()
		const mensagens = new MockMensagemRepository()
		const agora = Date.now()
		const escreve = (conversaId: string, autor: AutorMensagem, atras: number) =>
			mensagens.registrar(Mensagem.criar({ conversaId, autor, texto: 'oi', em: new Date(agora - atras) }))
		const [recente, antiga, respondida] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()]
		await escreve(recente, AutorMensagem.PESSOA, 30 * 60_000)
		await escreve(antiga, AutorMensagem.PESSOA, 2 * UMA_HORA)
		await escreve(respondida, AutorMensagem.PESSOA, 10 * 60_000)
		await escreve(respondida, AutorMensagem.BOT, 9 * 60_000)
		const atendente = new AtendenteDeTeste(responder, mensagens, new MockChaveDaDuda())

		expect(await atendente.retomar()).toBe(1)
		await atendente.ocioso()

		expect(rodadas.map(r => r.conversaId)).toEqual([recente])
	})

	it('religada há pouco, a retomada só olha o que chegou depois disso', async () => {
		const chave = new MockChaveDaDuda()
		const mensagens = new MockMensagemRepository()
		const lidas = spyOn(mensagens, 'aguardandoResposta').mockResolvedValue([])
		const { responder } = responderFalso()
		const atendente = new AtendenteDeTeste(responder, mensagens, chave)
		const religada = new Date(Date.now() - 5 * 60_000)

		chave.desde = religada
		await atendente.retomar()
		expect(lidas.mock.calls[0]?.[0]).toEqual(religada)

		// religada antes da janela de uma hora, vale a janela
		chave.desde = new Date(Date.now() - 48 * 60 * 60_000)
		await atendente.retomar()
		expect(lidas.mock.calls[1]?.[0].getTime()).toBeGreaterThan(Date.now() - 61 * 60_000)
	})
})
