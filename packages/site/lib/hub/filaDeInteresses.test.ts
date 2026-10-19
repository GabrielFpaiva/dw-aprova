import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	acoesDaLinha,
	erroDoCancelamento,
	esperaAte,
	MAIOR_ESPERA_MS,
	mensagemDaVisita,
	mensagemDoAtendimento,
	mensagemDoDesfecho,
	mensagemDoEncerramento,
	proximoInicioDeVisita,
	releDepoisDe,
} from './filaDeInteresses'

const AGORA = new Date('2026-10-18T12:00:00Z')
const VISITA_FUTURA = { inicioEm: new Date('2026-10-18T12:01:00Z') }
const VISITA_NA_HORA = { inicioEm: AGORA }

const ids = (estado: Parameters<typeof acoesDaLinha>[0], visita: { inicioEm: Date } | null = null) =>
	acoesDaLinha(estado, visita, AGORA).map(a => `${a.id}:${a.rotulo}`)

/**
 * Anexo B, item 21: o "Atender" avançava uma etapa por clique, e o segundo marcava "visita agendada"
 * sem visita. O rótulo diz o passo, e a API leva o contato e depois a unidade escolhida.
 */
describe('hub · B05 o que cada linha da fila de interesses oferece', () => {
	it('recebido: registrar o contato', () => {
		expect(ids('RECEBIDO')).toContain('ATENDER:Registrar contato')
	})

	/** Anexo B, item 20: a API recusa agendar antes do contato (INTERESSE_SEM_CONTATO). */
	it('recebido não oferece agendar visita; depois do contato, oferece', () => {
		expect(ids('RECEBIDO')).toEqual(['ATENDER:Registrar contato', 'ENCERRAR:Encerrar'])
		expect(ids('CONTATO_REALIZADO')).toContain('AGENDAR:Agendar visita')
	})

	it('depois do contato, ou da visita que já passou: o cliente escolheu a unidade', () => {
		expect(ids('CONTATO_REALIZADO')).toContain('ATENDER:Cliente escolheu o imóvel')
		expect(ids('VISITA_AGENDADA')).toContain('ATENDER:Cliente escolheu o imóvel')
	})

	it('regra 2: visita que ainda não começou, reagendar ou cancelar', () => {
		expect(ids('VISITA_AGENDADA', VISITA_FUTURA)).toEqual(['REAGENDAR:Reagendar', 'CANCELAR:Cancelar'])
		expect(acoesDaLinha('VISITA_AGENDADA', VISITA_FUTURA, AGORA)[1]?.tom).toBe('danger')
	})

	it('regra 1: visita que já começou, registrar o desfecho (na hora exata também)', () => {
		expect(ids('VISITA_AGENDADA', VISITA_NA_HORA)).toEqual([
			'DESFECHO:Registrar desfecho',
			'REAGENDAR:Reagendar',
		])
		const passada = { inicioEm: new Date('2026-10-17T12:00:00Z') }
		expect(ids('VISITA_AGENDADA', passada)).toEqual(['DESFECHO:Registrar desfecho', 'REAGENDAR:Reagendar'])
	})

	it('regra 3: unidade escolhida, iniciar a negociação ou encerrar', () => {
		expect(ids('UNIDADE_ESCOLHIDA')).toEqual(['INICIAR_NEGOCIACAO:Iniciar negociação', 'ENCERRAR:Encerrar'])
		const acoes = acoesDaLinha('UNIDADE_ESCOLHIDA', null, AGORA)
		expect(acoes[0]?.tom).toBe('green')
		expect(acoes[1]?.tom).toBe('danger')
	})

	it('regra 6: sem visita viva, agendar, escolher o imóvel ou encerrar', () => {
		expect(ids('CONTATO_REALIZADO')).toEqual([
			'AGENDAR:Agendar visita',
			'ATENDER:Cliente escolheu o imóvel',
			'ENCERRAR:Encerrar',
		])
		expect(ids('VISITA_AGENDADA')).toEqual([
			'AGENDAR:Agendar visita',
			'ATENDER:Cliente escolheu o imóvel',
			'ENCERRAR:Encerrar',
		])
	})

	it('encerrado: nada', () => {
		expect(ids('CONVERTIDO')).toEqual([])
		expect(ids('NAO_SELECIONADO')).toEqual([])
	})

	it('a etapa que mudou em outra aba tem texto próprio', () => {
		expect(mensagemDoAtendimento(new ErroDaApi(409, 'INTERESSE_MUDOU_DE_ETAPA'))).toBe(
			'Este interesse mudou de etapa em outra tela. A lista foi atualizada.',
		)
		expect(mensagemDoAtendimento(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
	})

	it('A3: interesse que saiu da fila tem texto próprio no atendimento', () => {
		expect(mensagemDoAtendimento(new ErroDaApi(404, 'INTERESSE_NAO_ENCONTRADO'))).toBe(
			'Este interesse não está mais na sua lista. A lista foi atualizada.',
		)
	})
})

/**
 * Review do Codex na #276: a B05 não relê sozinha e o relógio da linha nasce no render. A tela marca um render
 * para a hora em que a próxima visita começa, quando o Cancelar vira Registrar desfecho.
 */
describe('hub · B05 a hora em que a linha muda sozinha', () => {
	it('é o primeiro início de visita depois de agora, entre as visitas da fila', () => {
		const daqui = (ms: number) => ({ inicioEm: new Date(AGORA.getTime() + ms) })
		expect(proximoInicioDeVisita([daqui(3_600_000), null, daqui(60_000), daqui(-60_000)], AGORA)).toEqual(
			new Date(AGORA.getTime() + 60_000),
		)
	})

	it('a visita que já começou, ou começa agora, não marca nada: a linha já mostra o desfecho', () => {
		expect(
			proximoInicioDeVisita([VISITA_NA_HORA, { inicioEm: new Date(AGORA.getTime() - 1) }], AGORA),
		).toBeNull()
		expect(proximoInicioDeVisita([null], AGORA)).toBeNull()
		expect(proximoInicioDeVisita([], AGORA)).toBeNull()
	})

	it('a espera é o tempo até lá, nunca negativa e com o teto do setTimeout (visita a mais de ~24,8 dias)', () => {
		expect(esperaAte(VISITA_FUTURA.inicioEm, AGORA)).toBe(60_000)
		expect(esperaAte(new Date(AGORA.getTime() - 5_000), AGORA)).toBe(0)
		expect(esperaAte(new Date(AGORA.getTime() + 40 * 24 * 3_600_000), AGORA)).toBe(MAIOR_ESPERA_MS)
		expect(MAIOR_ESPERA_MS).toBe(2 ** 31 - 1)
	})
})

describe('hub · B05 desfecho, encerramento e releitura', () => {
	it('desfecho: um texto por código', () => {
		expect(mensagemDoDesfecho(new ErroDaApi(409, 'TRANSICAO_DE_VISITA_INVALIDA'))).toBe(
			'Esta visita ainda não começou ou já foi encerrada. A lista foi atualizada.',
		)
		expect(mensagemDoDesfecho(new ErroDaApi(404, 'VISITA_NAO_ENCONTRADA'))).toBe(
			'Esta visita mudou em outra tela. A lista foi atualizada.',
		)
		expect(mensagemDoDesfecho(new ErroDaApi(500, 'OUTRO'))).toBe(
			'Não foi possível registrar o desfecho. Tente de novo.',
		)
		expect(mensagemDoDesfecho(new Error('rede'))).toBe(
			'Não foi possível registrar o desfecho. Tente de novo.',
		)
	})

	it('encerramento: um texto por código', () => {
		expect(mensagemDoEncerramento(new ErroDaApi(409, 'TRANSICAO_DE_INTERESSE_INVALIDA'))).toBe(
			'Este interesse já foi encerrado. A lista foi atualizada.',
		)
		expect(mensagemDoEncerramento(new ErroDaApi(404, 'INTERESSE_NAO_ENCONTRADO'))).toBe(
			'Este interesse não está mais na sua fila. A lista foi atualizada.',
		)
		expect(mensagemDoEncerramento(new ErroDaApi(500, 'OUTRO'))).toBe(
			'Não foi possível encerrar o interesse. Tente de novo.',
		)
		expect(mensagemDoEncerramento(new Error('rede'))).toBe(
			'Não foi possível encerrar o interesse. Tente de novo.',
		)
	})

	it('releitura que falhou: a frase "A lista foi atualizada." vira o pedido de atualizar a página', () => {
		const pede = 'Atualize a página para ver a situação de agora.'
		const visita = (codigo: string, status: number, relida: boolean) =>
			mensagemDaVisita(new ErroDaApi(status, codigo), relida)
		expect(visita('INTERESSE_ENCERRADO', 409, true)).toBe(
			'Este interesse foi encerrado. A lista foi atualizada.',
		)
		expect(visita('INTERESSE_ENCERRADO', 409, false)).toBe(`Este interesse foi encerrado. ${pede}`)
		expect(visita('TRANSICAO_DE_VISITA_INVALIDA', 409, true)).toBe(
			'Esta visita mudou em outra tela. A lista foi atualizada.',
		)
		expect(visita('TRANSICAO_DE_VISITA_INVALIDA', 409, false)).toBe(
			`Esta visita mudou em outra tela. ${pede}`,
		)
		expect(visita('VISITA_NAO_ENCONTRADA', 404, false)).toBe(`Esta visita mudou em outra tela. ${pede}`)
		expect(visita('INTERESSE_NAO_ENCONTRADO', 404, true)).toBe(
			'Este interesse não está mais na sua lista. A lista foi atualizada.',
		)
		expect(visita('INTERESSE_NAO_ENCONTRADO', 404, false)).toBe(
			`Este interesse não está mais na sua lista. ${pede}`,
		)
		// texto sem a frase não muda
		expect(visita('VISITA_NO_PASSADO', 422, false)).toBe(
			'Essa data e hora já passaram. Escolha um horário futuro.',
		)

		const desfecho = (codigo: string, status: number, relida: boolean) =>
			mensagemDoDesfecho(new ErroDaApi(status, codigo), relida)
		expect(desfecho('TRANSICAO_DE_VISITA_INVALIDA', 409, true)).toBe(
			'Esta visita ainda não começou ou já foi encerrada. A lista foi atualizada.',
		)
		expect(desfecho('TRANSICAO_DE_VISITA_INVALIDA', 409, false)).toBe(
			`Esta visita ainda não começou ou já foi encerrada. ${pede}`,
		)
		expect(desfecho('VISITA_NAO_ENCONTRADA', 404, true)).toBe(
			'Esta visita mudou em outra tela. A lista foi atualizada.',
		)
		expect(desfecho('VISITA_NAO_ENCONTRADA', 404, false)).toBe(`Esta visita mudou em outra tela. ${pede}`)

		const encerra = (codigo: string, status: number, relida: boolean) =>
			mensagemDoEncerramento(new ErroDaApi(status, codigo), relida)
		expect(encerra('TRANSICAO_DE_INTERESSE_INVALIDA', 409, true)).toBe(
			'Este interesse já foi encerrado. A lista foi atualizada.',
		)
		expect(encerra('TRANSICAO_DE_INTERESSE_INVALIDA', 409, false)).toBe(
			`Este interesse já foi encerrado. ${pede}`,
		)
		expect(encerra('INTERESSE_NAO_ENCONTRADO', 404, true)).toBe(
			'Este interesse não está mais na sua fila. A lista foi atualizada.',
		)
		expect(encerra('INTERESSE_NAO_ENCONTRADO', 404, false)).toBe(
			`Este interesse não está mais na sua fila. ${pede}`,
		)
	})

	it('relê a lista em 404 e 409, não em 422 nem em erro comum', () => {
		expect(releDepoisDe(new ErroDaApi(404, 'X'))).toBe(true)
		expect(releDepoisDe(new ErroDaApi(409, null))).toBe(true)
		expect(releDepoisDe(new ErroDaApi(422, 'X'))).toBe(false)
		expect(releDepoisDe(new Error('rede'))).toBe(false)
	})

	it('relê também na falha depois do commit: a ação pode já ter acontecido (revisão da PR B)', () => {
		expect(releDepoisDe(new ErroDaApi(500, 'AUDITORIA_NAO_REGISTRADA'))).toBe(true)
		expect(releDepoisDe(new ErroDaApi(500, 'SAIDA_INVALIDA'))).toBe(true)
		expect(releDepoisDe(new ErroDaApi(500, 'ERRO_INESPERADO'))).toBe(false)
		expect(releDepoisDe(new ErroDaApi(500, null))).toBe(false)
	})
})

/** Anexo B, item 20: todo erro da visita era "Não foi possível salvar agora". */
describe('hub · B06/B13 erros da visita', () => {
	it('cada recusa da API tem o seu texto', () => {
		expect(mensagemDaVisita(new ErroDaApi(400, 'VISITA_NO_PASSADO'))).toBe(
			'Essa data e hora já passaram. Escolha um horário futuro.',
		)
		expect(mensagemDaVisita(new ErroDaApi(409, 'VISITA_JA_AGENDADA'))).toBe(
			'Este interesse já tem uma visita marcada. Reagende a que existe.',
		)
		expect(mensagemDaVisita(new ErroDaApi(409, 'INTERESSE_SEM_CONTATO'))).toBe(
			'Registre o contato com o cliente antes de agendar a visita.',
		)
		expect(mensagemDaVisita(new ErroDaApi(409, 'INTERESSE_ENCERRADO'))).toBe(
			'Este interesse foi encerrado. A lista foi atualizada.',
		)
		expect(mensagemDaVisita(new ErroDaApi(409, 'TRANSICAO_DE_VISITA_INVALIDA'))).toBe(
			'Esta visita mudou em outra tela. A lista foi atualizada.',
		)
		expect(mensagemDaVisita(new ErroDaApi(404, 'INTERESSE_NAO_ENCONTRADO'))).toBe(
			'Este interesse não está mais na sua lista. A lista foi atualizada.',
		)
		expect(mensagemDaVisita(new Error('rede'))).toBe('Não foi possível salvar agora. Tente de novo.')
	})

	it('cancelar pede um motivo de ao menos 3 letras, antes de chamar a API', () => {
		expect(erroDoCancelamento('')).toBe('Escreva o motivo do cancelamento, com ao menos 3 letras.')
		expect(erroDoCancelamento('  ok ')).toBe('Escreva o motivo do cancelamento, com ao menos 3 letras.')
		expect(erroDoCancelamento('cliente viajou')).toBeUndefined()
	})
})
