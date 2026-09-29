import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { acoesDaLinha, erroDoCancelamento, mensagemDaVisita, mensagemDoAtendimento } from './filaDeInteresses'

const ids = (estado: Parameters<typeof acoesDaLinha>[0], temVisita = false) =>
	acoesDaLinha(estado, temVisita).map(a => `${a.id}:${a.rotulo}`)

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
		expect(ids('RECEBIDO')).toEqual(['ATENDER:Registrar contato'])
		expect(ids('CONTATO_REALIZADO')).toContain('AGENDAR:Agendar visita')
	})

	it('depois do contato, ou da visita que já passou: o cliente escolheu a unidade', () => {
		expect(ids('CONTATO_REALIZADO')).toContain('ATENDER:Cliente escolheu a unidade')
		expect(ids('VISITA_AGENDADA')).toContain('ATENDER:Cliente escolheu a unidade')
	})

	it('com a visita marcada, reagendar ou cancelar', () => {
		expect(ids('VISITA_AGENDADA', true)).toEqual(['REAGENDAR:Reagendar', 'CANCELAR:Cancelar'])
	})

	it('unidade escolhida: iniciar a negociação; encerrado: nada', () => {
		expect(ids('UNIDADE_ESCOLHIDA')).toEqual(['INICIAR_NEGOCIACAO:Iniciar negociação'])
		expect(ids('CONVERTIDO')).toEqual([])
		expect(ids('NAO_SELECIONADO')).toEqual([])
	})

	it('a etapa que mudou em outra aba tem texto próprio', () => {
		expect(mensagemDoAtendimento(new ErroDaApi(409, 'INTERESSE_MUDOU_DE_ETAPA'))).toBe(
			'Este interesse mudou de etapa em outra tela. A lista foi atualizada.',
		)
		expect(mensagemDoAtendimento(new Error('rede'))).toBe('Não foi possível concluir. Tente de novo.')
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
		expect(mensagemDaVisita(new Error('rede'))).toBe('Não foi possível salvar agora. Tente de novo.')
	})

	it('cancelar pede um motivo de ao menos 3 letras, antes de chamar a API', () => {
		expect(erroDoCancelamento('')).toBe('Escreva o motivo do cancelamento, com ao menos 3 letras.')
		expect(erroDoCancelamento('  ok ')).toBe('Escreva o motivo do cancelamento, com ao menos 3 letras.')
		expect(erroDoCancelamento('cliente viajou')).toBeUndefined()
	})
})
