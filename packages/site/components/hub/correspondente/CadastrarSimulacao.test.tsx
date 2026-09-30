import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({
	usePathname: () => '/dwhub/financiamentos/p1/simulacao',
	useRouter: () => ({}),
}))
const { Padrao, PeloCorretor } = await import('./CadastrarSimulacao.stories')
const { CadastrarSimulacao } = await import('./CadastrarSimulacao')

type Props = ComponentProps<typeof CadastrarSimulacao>
const html = (args: unknown) => renderToStaticMarkup(<CadastrarSimulacao {...(args as Props)} />)
/** O item do menu em destaque: o `aria-current` da navbar. */
const ativo = (h: string) =>
	h.match(/aria-current="page"[^>]*>.*?dwhub-item-menu-rotulo">([^<]*)</)?.[1] ?? null

/** Task 66 (decisão 8 de 29/09): a C04 aberta pelo corretor leva o menu dele. */
describe('hub · C04 pelo corretor', () => {
	it('o correspondente vê Financiamentos em destaque, e sem Leads', () => {
		const h = html(Padrao.args)
		expect(h).toContain('href="/dwhub/financiamentos"')
		expect(h).not.toContain('href="/dwhub/leads"')
		expect(ativo(h)).toContain('Financiamentos')
	})

	it('o corretor vê o menu dele, com Clientes em destaque e sem Financiamentos', () => {
		const h = html(PeloCorretor.args)
		expect(h).toContain('href="/dwhub/leads"')
		expect(h).toContain('href="/dwhub/imoveis"')
		expect(h).not.toContain('href="/dwhub/financiamentos"')
		expect(ativo(h)).toContain('Clientes')
		expect(h).toContain('Cadastrar simulação')
	})
})
