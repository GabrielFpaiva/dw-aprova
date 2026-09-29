import { describe, expect, it } from 'bun:test'
import { CircleHelp, User } from 'lucide-react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Campo } from './Campo'
import { CampoDeEscolha } from './CampoDeEscolha'

/** O `id` que um atributo aponta, e o elemento que tem esse `id`. */
function descrito(html: string, marca: string) {
	const alvo = html.match(new RegExp(`<${marca}[^>]*aria-describedby="([^"]+)"`))?.[1]
	return { alvo, texto: alvo ? html.match(new RegExp(`id="${alvo}"[^>]*>([^<]*)<`))?.[1] : undefined }
}

/**
 * O erro e a ajuda do campo são lidos junto com ele pelo leitor de tela (anexo B da supertask de
 * 29/09, item 68): sem `aria-describedby`, quem não vê a tela ouvia "CPF, inválido" e não o porquê.
 */
describe('hub · Campo descreve o valor', () => {
	it('o campo aponta para o texto do erro', () => {
		const html = renderToStaticMarkup(
			<Campo rotulo="CPF" icone={User} ajuda="só números" erro="CPF inválido." />,
		)
		expect(descrito(html, 'input').texto).toBe('CPF inválido.')
	})

	it('sem erro, aponta para a ajuda', () => {
		const html = renderToStaticMarkup(<Campo rotulo="CPF" icone={User} ajuda="só números" />)
		expect(descrito(html, 'input').texto).toBe('só números')
	})

	it('sem erro nem ajuda, não aponta para nada', () => {
		const html = renderToStaticMarkup(<Campo rotulo="CPF" icone={User} />)
		expect(html).not.toContain('aria-describedby')
	})

	it('a escolha também aponta para o erro', () => {
		const html = renderToStaticMarkup(
			<CampoDeEscolha
				rotulo="Servidor?"
				icone={CircleHelp}
				opcoes={[{ valor: 'sim', rotulo: 'Sim' }]}
				erro="Responda sim ou não."
			/>,
		)
		expect(descrito(html, 'select').texto).toBe('Responda sim ou não.')
	})
})
