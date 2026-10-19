import { describe, expect, it } from 'bun:test'
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { DialogoDeDesfecho } from './DialogoDeDesfecho'

/** O `<button>` que contém o texto, para afirmar o `disabled` de cada botão e não de qualquer um. */
const botaoCom = (html: string, texto: string) =>
	(html.match(/<button[\s\S]*?<\/button>/g) ?? []).find(b => b.includes(texto)) ?? ''

const DETALHE = 'Ana Souza · Torre A, 101 · visita de 18/10'

/** Todo elemento do tipo dado na árvore que o componente devolve (ele não usa hook, dá para chamar direto). */
function acharTodos(no: ReactNode, tipo: string, achados: ReactElement<Record<string, unknown>>[] = []) {
	for (const filho of Children.toArray(no)) {
		if (!isValidElement<Record<string, unknown>>(filho)) continue
		if (filho.type === tipo) achados.push(filho)
		acharTodos(filho.props.children as ReactNode, tipo, achados)
		// o primário e as props de `Dialogo` não são filhos; o corpo é
	}
	return achados
}

describe('corretor · diálogo de desfecho da visita', () => {
	it('pergunta como foi, com os dois rádios, o aviso e "Voltar"', () => {
		const html = renderToStaticMarkup(<DialogoDeDesfecho detalhe={DETALHE} escolha={null} />)

		expect(html).toContain('Como foi a visita?')
		expect(html).toContain(DETALHE)
		expect(html).toContain('O cliente compareceu')
		expect(html).toContain('O cliente não compareceu')
		expect(html).toContain('O interesse não avança sozinho.')
		expect(html).toContain('>Voltar<')
		expect(html).not.toContain('>Cancelar<')
	})

	it('sem escolha o "Registrar" fica desligado; com escolha, liga', () => {
		const sem = renderToStaticMarkup(<DialogoDeDesfecho detalhe={DETALHE} escolha={null} />)
		const com = renderToStaticMarkup(<DialogoDeDesfecho detalhe={DETALHE} escolha={false} />)

		expect(botaoCom(sem, 'Registrar')).toMatch(/\sdisabled=""/)
		expect(botaoCom(com, 'Registrar')).not.toMatch(/\sdisabled=""/)
		expect(com).toContain('checked=""')
	})

	it('cada rádio avisa a escolha: compareceu true, não compareceu false', () => {
		const escolhas: boolean[] = []
		const arvore = DialogoDeDesfecho({ detalhe: DETALHE, escolha: null, aoEscolher: v => escolhas.push(v) })
		const radios = acharTodos(arvore, 'input')

		expect(radios).toHaveLength(2)
		for (const radio of radios) (radio.props.onChange as () => void)()
		expect(escolhas).toEqual([true, false])
	})

	it('enviando, o botão gira e diz "Registrando…"; a recusa aparece', () => {
		const html = renderToStaticMarkup(
			<DialogoDeDesfecho detalhe={DETALHE} escolha enviando erro="Tente de novo." />,
		)

		expect(html).toContain('aria-busy="true"')
		expect(html).toContain('Registrando…')
		expect(html).toContain('Tente de novo.')
		const primario = botaoCom(html, 'Registrando…')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(primario).toContain('aria-disabled="true"')
		expect(primario).toContain('aria-busy="true"')
		expect(botaoCom(html, 'Voltar')).toMatch(/\sdisabled=""/)
	})
})
