import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import {
	corpoDoRetorno,
	correcaoComOCorretor,
	mensagemDoErroDoRetorno,
	retornoRegistravel,
} from './retornoDoProcesso'

describe('hub · conformidade com a correção do corretor em aberto (anexo B, item 35)', () => {
	it('a leitura sem a conformidade e com a inconformidade é a correção com o corretor', () => {
		expect(correcaoComOCorretor(['REGISTRAR_INCONFORMIDADE'])).toBe(true)
		expect(correcaoComOCorretor(['REGISTRAR_CONFORMIDADE', 'REGISTRAR_INCONFORMIDADE', 'REENVIAR'])).toBe(
			false,
		)
		expect(correcaoComOCorretor(['REGISTRAR_CONFORMIDADE', 'REGISTRAR_INCONFORMIDADE'])).toBe(false)
		// fora da análise não há conformidade nenhuma, e nada a dizer sobre a correção
		expect(correcaoComOCorretor(['CADASTRAR_SIMULACAO'])).toBe(false)
		expect(correcaoComOCorretor([])).toBe(false)
	})
	it('CORRECAO_EM_ABERTO na C05 diz que a conformidade espera o corretor', () => {
		expect(mensagemDoErroDoRetorno(new ErroDaApi(409, 'CORRECAO_EM_ABERTO'))).toBe(
			'A correção pedida ao corretor ainda está em aberto: registre a conformidade depois que ele marcar "Corrigido".',
		)
	})
})

/**
 * Anexo B, item 34: o "Registrar conformidade" da navbar da C05 não tinha a trava do botão lateral e
 * gravava inconformidade sem descrição com o texto "Em conformidade".
 */
describe('hub · C05 registrável e o corpo do registro', () => {
	const recebidoEm = new Date('2026-09-03T12:00:00Z')
	it('inconformidade sem o que não está em conformidade não se registra', () => {
		expect(retornoRegistravel('INCONFORMIDADE', '')).toBe(false)
		expect(retornoRegistravel('INCONFORMIDADE', '   ')).toBe(false)
		expect(retornoRegistravel('INCONFORMIDADE', 'Falta o contracheque')).toBe(true)
	})
	it('conformidade não pede observação', () => {
		expect(retornoRegistravel('CONFORMIDADE', '')).toBe(true)
	})
	it('a conformidade sem observação vai como "Em conformidade"; a inconformidade nunca', () => {
		expect(corpoDoRetorno({ tipo: 'CONFORMIDADE', paraOCorretor: true, descricao: ' ', recebidoEm })).toEqual(
			{
				tipo: 'CONFORMIDADE',
				abrePendencia: false,
				descricao: 'Em conformidade',
				recebidoEm,
			},
		)
		expect(
			corpoDoRetorno({ tipo: 'INCONFORMIDADE', paraOCorretor: true, descricao: ' Falta RG ', recebidoEm }),
		).toEqual({ tipo: 'INCONFORMIDADE', abrePendencia: true, descricao: 'Falta RG', recebidoEm })
		expect(
			corpoDoRetorno({ tipo: 'INCONFORMIDADE', paraOCorretor: false, descricao: '', recebidoEm }),
		).toBeNull()
	})
})

/** Anexo B, P2 do A5: cada recusa da C05 com o texto dela. */
describe('hub · C05 · erro ao registrar', () => {
	it('processo que mudou de etapa, negociação encerrada e processo de outro', () => {
		expect(mensagemDoErroDoRetorno(new ErroDaApi(409, 'TRANSICAO_DE_PROCESSO_INVALIDA'))).toBe(
			'O processo não está mais em análise. Volte ao processo e confira a etapa.',
		)
		expect(mensagemDoErroDoRetorno(new ErroDaApi(409, 'NEGOCIACAO_ENCERRADA'))).toBe(
			'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
		)
		expect(mensagemDoErroDoRetorno(new ErroDaApi(404, 'PROCESSO_NAO_ENCONTRADO'))).toBe(
			'Este processo não está mais com você. Volte para a lista de financiamentos.',
		)
	})
	it('o que não tem texto próprio pede para tentar de novo', () => {
		expect(mensagemDoErroDoRetorno(new ErroDaApi(500, null))).toBe(
			'Não foi possível registrar. Tente de novo.',
		)
	})
})
