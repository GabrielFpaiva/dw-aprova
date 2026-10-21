import { describe, expect, it, mock } from 'bun:test'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { BotaoSair, MenuDePerfil } = await import('./MenuDePerfil')

/**
 * Task 106.13: com a navbar em gaveta (`data-gaveta`), o "Sair" é um botão direto, à vista, e sai num
 * toque, sem abrir o submenu do perfil. Os dois "Sair" (o da gaveta e o do menu do desktop) são o mesmo
 * `BotaoSair`: em andamento, `aria-disabled` + `aria-busy`, nunca `disabled` nativo, e o segundo toque
 * não chama a saída de novo.
 */
describe('hub · o "Sair" da gaveta', () => {
	it('na gaveta, o Sair está à vista sem abrir o menu do perfil', () => {
		const html = renderToStaticMarkup(<MenuDePerfil iniciais="GP" naGaveta />)
		expect(html).toContain('dwhub-perfil-sair-direto')
		expect(html).toContain('>Sair<')
		expect(html).toContain('aria-expanded="false"')
		expect(html).not.toContain('dwhub-perfil-menu')
	})

	it('na gaveta, com o menu aberto, o Sair aparece uma vez só e os outros itens seguem lá', () => {
		const html = renderToStaticMarkup(
			<MenuDePerfil iniciais="GP" naGaveta abertoDeInicio perfilHref="/dwhub/disponibilidade" />,
		)
		expect(html.split('>Sair<')).toHaveLength(2)
		expect(html).toContain('href="/dwhub/disponibilidade"')
		expect(html).toContain('Meu perfil')
	})

	it('sem gaveta, o menu do avatar é o de sempre: Sair só dentro do menu aberto', () => {
		const fechado = renderToStaticMarkup(<MenuDePerfil iniciais="GP" />)
		expect(fechado).not.toContain('>Sair<')
		expect(fechado).not.toContain('dwhub-perfil-sair-direto')

		const aberto = renderToStaticMarkup(<MenuDePerfil iniciais="GP" abertoDeInicio />)
		expect(aberto.split('>Sair<')).toHaveLength(2)
		expect(aberto).toContain('dwhub-perfil-sair')
		expect(aberto).not.toContain('dwhub-perfil-sair-direto')
	})

	it('em andamento: "Saindo…" com aria-disabled e aria-busy, nunca disabled nativo', () => {
		const html = renderToStaticMarkup(<BotaoSair saindo aoSair={() => {}} />)
		expect(html).toContain('Saindo…')
		expect(html).toContain('aria-disabled="true"')
		expect(html).toContain('aria-busy="true"')
		expect(html).not.toContain('disabled=""')
	})

	it('parado: "Sair", sem aria-busy', () => {
		const html = renderToStaticMarkup(<BotaoSair saindo={false} aoSair={() => {}} />)
		expect(html).toContain('>Sair<')
		expect(html).not.toContain('aria-busy="true"')
		expect(html).not.toContain('aria-disabled="true"')
	})

	it('o segundo toque, com a saída em andamento, não chama a saída de novo', () => {
		const aoSair = mock(() => {})
		const parado = BotaoSair({ saindo: false, aoSair }) as ReactElement<{ onClick: () => void }>
		parado.props.onClick()
		expect(aoSair).toHaveBeenCalledTimes(1)

		const andando = BotaoSair({ saindo: true, aoSair }) as ReactElement<{ onClick: () => void }>
		andando.props.onClick()
		expect(aoSair).toHaveBeenCalledTimes(1)
	})
})
