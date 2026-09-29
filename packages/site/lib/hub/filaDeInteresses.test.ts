import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { acoesDaLinha, mensagemDoAtendimento } from './filaDeInteresses'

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
