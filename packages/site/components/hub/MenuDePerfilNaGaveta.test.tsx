import { describe, expect, it, mock } from 'bun:test'
import { UserRound } from 'lucide-react'
import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { BotaoSair, MenuDePerfil, saidaUnica } = await import('./MenuDePerfil')

/**
 * Task 106.13: com a navbar em gaveta (`data-gaveta`), o "Sair" é um botão direto, à vista, e sai num
 * toque, sem abrir o submenu do perfil. Os dois "Sair" (o da gaveta e o do menu do desktop) são o mesmo
 * `BotaoSair`: em andamento, `aria-disabled` + `aria-busy`, nunca `disabled` nativo, e o segundo toque
 * não chama a saída de novo.
 *
 * Os dois ficam montados, e o CSS (`catalogo.css`, pelo `data-gaveta`) mostra um só: a barra que entra ou
 * sai da gaveta sozinha esconde o "Sair" que tinha o foco, e a `Navbar` leva o foco ao botão da gaveta ou
 * ao menu (review da #233). Desmontado, o foco caía no `body` (review da frente A, P2-A1).
 */
describe('hub · o "Sair" da gaveta', () => {
	it('com o menu fechado, só o Sair direto está no HTML', () => {
		const html = renderToStaticMarkup(<MenuDePerfil iniciais="GP" />)
		expect(html).toContain('dwhub-perfil-sair-direto')
		expect(html.split('>Sair<')).toHaveLength(2)
		expect(html).toContain('aria-expanded="false"')
		expect(html).not.toContain('dwhub-perfil-menu')
	})

	it('com o menu aberto, os dois Sair estão montados: o do submenu e o direto', () => {
		const html = renderToStaticMarkup(
			<MenuDePerfil iniciais="GP" abertoDeInicio perfilHref="/dwhub/disponibilidade" />,
		)
		expect(html.split('>Sair<')).toHaveLength(3)
		expect(html).toMatch(
			/<div class="dwhub-perfil-menu"[^>]*>.*class="dwhub-perfil-item dwhub-perfil-sair".*<\/div>/,
		)
		expect(html).toContain('dwhub-perfil-sair-direto')
		expect(html).toContain('href="/dwhub/disponibilidade"')
		expect(html).toContain('Meu perfil')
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

	it('dois toques no mesmo tick, antes do render de "Saindo…", saem uma vez só', async () => {
		const comecou = mock(() => {})
		const sair = mock(() => Promise.resolve())
		const aoSair = saidaUnica(comecou, sair)
		// o mesmo botão parado, tocado duas vezes sem render no meio: o `saindo` ainda é `false`
		const parado = BotaoSair({ saindo: false, aoSair }) as ReactElement<{ onClick: () => void }>
		parado.props.onClick()
		parado.props.onClick()
		await Promise.resolve()
		expect(comecou).toHaveBeenCalledTimes(1)
		expect(sair).toHaveBeenCalledTimes(1)
	})
})

/**
 * Review da frente A, P2-A2: na gaveta, o "Sair" sai do submenu. Sem item nenhum (os do papel ainda a
 * caminho de `GET /equipe/me`, ou a leitura falhou) e sem `perfilHref`, o submenu seria uma caixa vazia;
 * ele sai marcado `data-vazio`, e o CSS não o desenha na gaveta. No desktop ele segue com o "Sair". Na
 * gaveta, sem item, o avatar não se diz aberto: o toque busca os itens e abre o menu quando eles chegam.
 * Dentro do layout, os itens saem do papel de quem está logado, sem esperar a leitura.
 */
describe('hub · o submenu do perfil sem item', () => {
	it('sem item e sem perfilHref, o submenu aberto sai marcado como vazio', () => {
		const html = renderToStaticMarkup(<MenuDePerfil iniciais="GP" abertoDeInicio />)
		expect(html).toMatch(/<div class="dwhub-perfil-menu"[^>]* data-vazio="true"/)
	})

	it('com os itens do papel, o submenu não é vazio', () => {
		const html = renderToStaticMarkup(
			<MenuDePerfil
				iniciais="GP"
				abertoDeInicio
				itens={[{ rotulo: 'Meu perfil', href: '/dwhub/perfil', icone: UserRound }]}
			/>,
		)
		expect(html).toContain('dwhub-perfil-menu')
		expect(html).not.toContain('data-vazio')
	})

	it('na gaveta, sem item, o avatar não se diz aberto nem aponta para um submenu', () => {
		const html = renderToStaticMarkup(<MenuDePerfil iniciais="GP" naGaveta abertoDeInicio />)
		expect(html).toContain('aria-expanded="false"')
		expect(html).not.toContain('aria-controls')
		// o submenu que já estava aberto segue montado (o foco nele não cai no `body`), e o CSS não o desenha
		expect(html).toContain('data-vazio="true"')
	})

	it('com o papel de quem está logado, os itens dele estão lá sem esperar a leitura', () => {
		const html = renderToStaticMarkup(<MenuDePerfil iniciais="GP" naGaveta abertoDeInicio papel="CORRETOR" />)
		expect(html).toContain('aria-expanded="true"')
		expect(html).toContain('href="/dwhub/perfil"')
		expect(html).toContain('href="/dwhub/alertas"')
		expect(html).not.toContain('data-vazio')
	})

	it('com o perfilHref, o submenu não é vazio', () => {
		const html = renderToStaticMarkup(
			<MenuDePerfil iniciais="GP" abertoDeInicio perfilHref="/dwhub/disponibilidade" />,
		)
		expect(html).toContain('dwhub-perfil-menu')
		expect(html).not.toContain('data-vazio')
	})
})
