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

/**
 * Re-review da #183: o lead em atendimento sem jornada não tem "Liberar" nem, em `EM_AVALIACAO`,
 * "Registrar". Sem o nome como link, a linha ficava sem ação nenhuma: o nome leva ao cliente.
 */
describe('hub · B02 meus leads · o nome leva ao cliente', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = base.leads[0]!

	it('com cliente, o nome é o link para a tela dele', () => {
		const html = renderToStaticMarkup(
			<Leads
				{...base}
				leads={[{ ...primeiro, podeLiberar: false, contato: null, href: '/dwhub/clientes/c-1' }]}
			/>,
		)
		expect(html).toContain('href="/dwhub/clientes/c-1"')
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/clientes\/c-1"[^>]*>Ana Paula Moreira<\/a>/)
	})

	it('com a origem ao lado, o link continua só no nome', () => {
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, origem: 'Instagram', href: '/dwhub/clientes/c-1' }]} />,
		)
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/clientes\/c-1"[^>]*>Ana Paula Moreira<\/a>/)
		expect(html).toContain('data-slot="origem-do-lead"')
	})

	it('sem cliente, o nome fica sem link', () => {
		const html = renderToStaticMarkup(<Leads {...base} leads={[{ ...primeiro, href: null }]} />)
		expect(html).not.toContain('/dwhub/clientes/')
	})
})

/** Task 63: os envios do Gerente, com aceite em 5 minutos, e o lead da captura na fila. */
describe('hub · B02 · envios do Gerente', () => {
	const base = Padrao.args as PropsDaB02

	it('sem envio, o painel não aparece e a tela fica como no pen', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).not.toContain('Enviados pelo Gerente')
	})

	it('com envio, o painel mostra quem enviou, o prazo e as duas respostas', () => {
		const html = renderToStaticMarkup(
			<Leads
				{...base}
				enviados={[
					{
						id: 'e1',
						nome: 'Carla',
						origem: 'Instagram',
						enviadoPor: 'Enviado por Marina',
						prazo: 'expira em 4 min',
					},
				]}
			/>,
		)
		expect(html).toContain('Enviados pelo Gerente')
		expect(html).toContain('Enviado por Marina')
		expect(html).toContain('expira em 4 min')
		expect(html).toContain('>Aceitar<')
		expect(html).toContain('>Recusar<')
	})

	it('o lead da captura sai sem link e com o WhatsApp abaixo do nome', () => {
		const primeiro = base.leads[0]!
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, href: null, whatsapp: '(83) 9 9999-8888', cpf: '—' }]} />,
		)
		expect(html).toContain('WhatsApp (83) 9 9999-8888')
		expect(html).not.toContain('dwhub-celula-link')
	})

	/** Task 92 (reunião de 08/10): o WhatsApp do lead vira o link do contato rápido, em todo lead. */
	it('o WhatsApp do lead é um link para a conversa, também no lead que abre o cliente', () => {
		const primeiro = base.leads[0]!
		const html = renderToStaticMarkup(
			<Leads {...base} leads={[{ ...primeiro, whatsapp: '(83) 9 9999-8888' }]} />,
		)
		expect(html).toContain('href="https://wa.me/5583999998888"')
		expect(html).toContain('WhatsApp (83) 9 9999-8888')
		if (primeiro.href) expect(html).toContain('dwhub-celula-link')
	})
})
