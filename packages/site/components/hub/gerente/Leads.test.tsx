import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/leads', useRouter: () => ({}) }))
const { Padrao } = await import('./Leads.stories')
const { LeadsParaRecuperar } = await import('./Leads')

const props = Padrao.args as ComponentProps<typeof LeadsParaRecuperar>
const html = renderToStaticMarkup(<LeadsParaRecuperar {...props} />)

/** Task 53: a fila de leads do Gerente. */
describe('hub · A02 leads do Gerente', () => {
	it('é só leitura: nem "Registrar", nem "Liberar", nem o botão verde (decisão 11)', () => {
		expect(html).not.toContain('Registrar')
		expect(html).not.toContain('Liberar')
		expect(html).not.toContain('Novo lead')
	})

	it('a linha vencendo o prazo tem o selo e a espera em destaque; a do prazo, o selo do estado', () => {
		expect(html.match(/Vencendo o prazo<\/span>/g)).toHaveLength(2)
		expect(html.match(/dwhub-espera-vencida/g)).toHaveLength(2)
		expect(html).toContain('data-tom="warn">Contato pendente')
	})

	it('a linha leva à A04 do cliente e mostra o corretor da carteira', () => {
		expect(html).toContain('href="/dwhub/clientes/1"')
		expect(html).toContain('Camila Rocha')
	})

	it('o menu do Gerente tem Leads, em destaque nesta tela', () => {
		expect(html).toMatch(
			/href="\/dwhub\/leads"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/dwhub\/leads"/,
		)
	})

	/** A origem do "Novo lead" junto do nome, como na B02; o lead sem origem fica como no pen. */
	it('a origem aparece junto do nome, e sem ela a linha fica como no pen', () => {
		const semOrigem = props.leads.filter(l => !l.origem)
		expect(renderToStaticMarkup(<LeadsParaRecuperar {...props} leads={semOrigem} />)).not.toContain(
			'data-slot="origem-do-lead"',
		)
		const primeiro = props.leads[0]!
		const comOrigem = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} leads={[{ ...primeiro, origem: 'Instagram' }, ...semOrigem.slice(1)]} />,
		)
		expect(comOrigem).toContain('data-slot="origem-do-lead"')
		expect(comOrigem).toContain('Instagram')
	})

	/** Task 60: o lead da página de captura chega antes do CPF e não tem A04 para abrir. */
	it('o lead sem cliente sai com o nome sem link, e a linha não leva a lugar nenhum', () => {
		const primeiro = props.leads[0]!
		const semCliente = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[
					{ ...primeiro, id: 'captura', nome: 'Carla da Captura', href: null, cpf: '—', corretor: '—' },
				]}
			/>,
		)
		expect(semCliente).toContain('Carla da Captura')
		expect(semCliente).not.toContain('href="/dwhub/clientes/')
	})

	/**
	 * Task 62: a coluna do motivo (sem fonte desde a task 58) virou a da triagem. O selo do resultado, com
	 * quem a triagem está, e as ações: "Retomar" só com a delegação viva, "Delegar" sem ela.
	 */
	it('a coluna TRIAGEM mostra o resultado, a delegação e as ações', () => {
		expect(html).not.toContain('MOTIVO DO BLOQUEIO')
		expect(html).toContain('TRIAGEM')
		expect(html).toContain('data-tom="warn">Nome limpável')
		expect(html).toContain('title="Dívida pequena no cartão, quer quitar"')
		expect(html).toContain('com Rodrigo Caldas')
		expect(html.match(/>Retomar</g)).toHaveLength(1)
		expect(html.match(/>Delegar</g)).toHaveLength(props.leads.length - 1)
		expect(html.match(/>Triar</g)).toHaveLength(props.leads.length)
		expect(html).toContain('Não triado')
	})

	it('sem as ações (a API de antes da triagem), a coluna só mostra, sem link', () => {
		const semAcoes = renderToStaticMarkup(<LeadsParaRecuperar {...props} triagem={undefined} />)
		expect(semAcoes).not.toContain('>Triar<')
		expect(semAcoes).not.toContain('>Delegar<')
	})

	it('o lead da captura mostra o WhatsApp junto do nome; o do cliente, não', () => {
		expect(html).toContain('Patrícia da Captura')
		expect(html.match(/wa\.me\/5583999990000/g)).toHaveLength(1)
	})
})
