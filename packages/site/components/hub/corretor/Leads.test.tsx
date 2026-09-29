import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/leads', useRouter: () => ({}) }))
const { Padrao } = await import('./Leads.stories')
const { LeadsDoCorretor: Leads, Liberacao } = await import('./Leads')

type PropsDaB02 = ComponentProps<typeof Leads>

describe('hub · B02 meus leads · origem e observação do "Novo lead"', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = base.leads[0]!

	it('a origem aparece junto do nome, e o lead sem origem fica como no pen', () => {
		const semOrigem = renderToStaticMarkup(<Leads {...base} />)
		expect(semOrigem).not.toContain('data-slot="origem-do-lead"')

		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, origem: 'Instagram' }, ...base.leads.slice(1)]} />,
		)
		expect(html).toContain('data-slot="origem-do-lead"')
		expect(html).toContain('Instagram')
	})

	it('a B03 mostra a origem e a observação quando o lead tem', () => {
		const liberacao = {
			lead: 'Ana Paula Moreira · CPF •••.318.•••-••',
			explicacao: 'O lead foi bloqueado.',
			motivo: '',
			registro: 'Registro imutável',
		}
		const semDados = renderToStaticMarkup(<Liberacao {...liberacao} />)
		expect(semDados).not.toContain('Observação')
		// sem dado do cadastro, o corpo não rola: fica como no pen (ZcQjY), que está na régua
		expect(semDados).not.toContain('data-rolavel')

		const html = renderToStaticMarkup(
			<Liberacao {...liberacao} origem="Indicação" observacao="Quer 2 quartos, liga depois das 18h" />,
		)
		expect(html).toContain('Origem: Indicação')
		expect(html).toContain('Observação: Quer 2 quartos, liga depois das 18h')
		expect(html).toContain('data-rolavel')
	})
})
