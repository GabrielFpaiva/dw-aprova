import { describe, expect, it } from 'bun:test'
import { ErroDaApi } from './api'
import { correcaoComOCorretor, mensagemDoErroDoRetorno } from './retornoDoProcesso'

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
