import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ResultadoDoCredito } from '@/lib/hub/analiseDeCredito'
import { DialogoDeAnaliseDeCredito } from './DialogoDeAnaliseDeCredito'

describe('hub · diálogo "Registrar análise de crédito" (task 65)', () => {
	const dialogo = (resultado: ResultadoDoCredito | '', condicao = '', salvando = false) =>
		renderToStaticMarkup(
			<DialogoDeAnaliseDeCredito
				subtitulo="Ana · T2 · 704"
				resultado={resultado}
				condicao={condicao}
				salvando={salvando}
			/>,
		)

	it('sem resultado, o primário espera a escolha, e o texto diz o que cada um faz', () => {
		const html = dialogo('')
		expect(html).toMatch(/<button[^>]*disabled[^>]*title="Escolha o resultado da análise."/)
		expect(html).toContain('Recusado ou condicionado encerra o processo')
		expect(html).toContain('Aprovado · 30% do imóvel')
		expect(html).not.toContain('Condição')
	})

	it('aprovado liga o primário, sem o campo da condição', () => {
		const html = dialogo('APROVADO_25')
		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>.*Registrar análise/)
		expect(html).toContain('segue para a simulação')
		expect(html).not.toContain('Condição')
	})

	it('condicionado mostra a condição e espera por ela; o contador conta depois de aparar', () => {
		const vazio = dialogo('CONDICIONADO', '   ')
		expect(vazio).toContain('Condição')
		expect(vazio).toContain('0 de 500 caracteres')
		expect(vazio).toMatch(/<button[^>]*disabled[^>]*title="Escreva a condição do crédito."/)
		expect(dialogo('CONDICIONADO', 'Entrada de R$ 20 mil')).toContain('20 de 500 caracteres')
		expect(dialogo('CONDICIONADO', 'x'.repeat(501))).toContain('Use até 500 caracteres (tem 501).')
	})

	it('registrando, a condição fica só de leitura e o primário gira', () => {
		const html = dialogo('CONDICIONADO', 'Entrada de R$ 20 mil', true)
		expect(html).toContain('readOnly')
		expect(html).toContain('Registrando…')
	})
})

/** Task 96 (reunião de 08/10): o print e a descrição, em qualquer resultado e opcionais. */
describe('hub · diálogo da análise · print e descrição (task 96)', () => {
	const dialogo = (props: Partial<Parameters<typeof DialogoDeAnaliseDeCredito>[0]> = {}) =>
		renderToStaticMarkup(
			<DialogoDeAnaliseDeCredito
				subtitulo="Ana · T2 · 704"
				resultado="APROVADO_30"
				condicao=""
				comAnexos
				{...props}
			/>,
		)

	it('com a API que aceita, os dois campos aparecem, opcionais, mesmo no aprovado', () => {
		const html = dialogo()
		expect(html).toContain('Descrição (opcional)')
		expect(html).toContain('Anexar print (opcional)')
		expect(html).toContain('accept="image/png,image/jpeg,application/pdf"')
		expect(html).not.toMatch(/<button[^>]*disabled[^>]*>.*Registrar análise/)
	})

	it('com a API de antes, nenhum dos dois', () => {
		const html = dialogo({ comAnexos: false })
		expect(html).not.toContain('Descrição (opcional)')
		expect(html).not.toContain('Anexar print')
	})

	it('o print escolhido aparece pelo nome, com troca e remoção', () => {
		const html = dialogo({ print: new File([new Uint8Array(1)], 'tela-do-banco.png', { type: 'image/png' }) })
		expect(html).toContain('tela-do-banco.png')
		expect(html).toContain('Trocar print')
		expect(html).toContain('Remover')
	})

	it('a descrição conta os caracteres, e acima do limite o primário espera', () => {
		expect(dialogo({ descricao: 'Ver print' })).toContain('9 de 1000 caracteres')
		const longa = dialogo({ descricao: 'x'.repeat(1001) })
		expect(longa).toContain('Use até 1000 caracteres na descrição (tem 1001).')
		expect(longa).toMatch(/<button[^>]*disabled[^>]*title="Use até 1000 caracteres na descrição/)
	})

	/**
	 * Review da #220: cada campo mostra o próprio erro. O `conferirAnaliseDeCredito` devolve um erro só, o
	 * primeiro; sem resultado escolhido, a descrição longa dizia "Escolha o resultado da análise.", e com a
	 * condição e a descrição longas a condição dizia o erro da descrição.
	 */
	it('a descrição longa diz o próprio erro, mesmo sem resultado escolhido', () => {
		const html = dialogo({ resultado: '', descricao: 'x'.repeat(1001) })
		expect(html).toContain('Use até 1000 caracteres na descrição (tem 1001).')
		expect(html.match(/Escolha o resultado da análise\./g) ?? []).toHaveLength(1)
	})

	it('a condição e a descrição longas dizem cada uma o seu erro', () => {
		const html = dialogo({
			resultado: 'CONDICIONADO',
			condicao: 'y'.repeat(501),
			descricao: 'x'.repeat(1001),
		})
		expect(html).toContain('Use até 500 caracteres (tem 501).')
		expect(html).toContain('Use até 1000 caracteres na descrição (tem 1001).')
	})
})
