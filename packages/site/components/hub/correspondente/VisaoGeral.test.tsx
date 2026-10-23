import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub', useRouter: () => ({}) }))
const { documentosDaPreAnalise } = await import('@/lib/hub/preAprovacao')
const { Padrao } = await import('./VisaoGeral.stories')
const { VisaoGeral } = await import('./VisaoGeral')

type Props = ComponentProps<typeof VisaoGeral>

describe('hub · C01 sua fila', () => {
	/**
	 * Achado do percurso de 29/09: a linha da fila não abria o processo. Ela abre a C02 pela Tabela,
	 * e o nome do cliente é o link que dá o Tab e o "abrir em nova aba" (contrato da `Tabela`).
	 */
	it('a linha abre a C02 do processo, com o nome do cliente como link', () => {
		const base = Padrao.args as Props
		const [primeiro] = base.processos
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				processos={[
					{ ...(primeiro as Props['processos'][number]), processoHref: '/dwhub/financiamentos/p1' },
				]}
			/>,
		)
		expect(html).toMatch(/<tr[^>]*data-clicavel/)
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/financiamentos\/p1"[^>]*>Carlos Henrique Lima<\/a>/)
	})
})

describe('hub · C01 pré-análises (task 106.5, C-E18)', () => {
	const base = Padrao.args as Props

	it('sem a chave, o painel não existe; vazio, ele diz que não há; com elas, cada documento é link para a C03', () => {
		expect(renderToStaticMarkup(<VisaoGeral {...base} />)).not.toContain('Pré-análises')
		expect(renderToStaticMarkup(<VisaoGeral {...base} preAnalises={[]} />)).toContain(
			'Nenhuma pré-análise com você.',
		)
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				preAnalises={[
					{
						clienteId: 'c1',
						cliente: 'Mariana Costa',
						haQuanto: 'há 4 dias',
						aguardando: 2,
						documentos: [
							{ id: 'd1', nome: 'Contracheque', href: '/dwhub/documentos/d1' },
							{ id: 'd2', nome: 'Extrato bancário', href: '/dwhub/documentos/d2' },
						],
					},
				]}
			/>,
		)
		expect(html).toContain('<strong>Mariana Costa</strong>')
		expect(html).toContain('há 4 dias')
		expect(html).toContain('2 documentos aguardando')
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/documentos\/d1"[^>]*>Contracheque<\/a>/)
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/documentos\/d2"[^>]*>Extrato bancário<\/a>/)
	})

	it('um documento só diz "1 documento aguardando"', () => {
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				preAnalises={[
					{ clienteId: 'c1', cliente: 'Ana', haQuanto: 'há 1 dia', aguardando: 1, documentos: [] },
				]}
			/>,
		)
		expect(html).toContain('1 documento aguardando')
	})
})

/**
 * WCAG 2.4.4: o leitor de tela lista os links sem a linha em volta; com dois clientes, dois "Contracheque" ou
 * dois "Triar" não dizem de quem são. O nome acessível do link repetido leva o cliente (`LinkDeAcao rotulo`).
 */
describe('hub · C01 links repetidos dizem de quem são', () => {
	const base = Padrao.args as Props
	const nomesDosLinks = (html: string) =>
		[...html.matchAll(/<(?:a|button)\b[^>]*\baria-label="([^"]*)"/g)].map(m => m[1])

	it('pré-análises: o contracheque de cada cliente leva o nome do cliente', () => {
		const documento = (id: string) => ({ id, nome: 'Contracheque', href: `/dwhub/documentos/${id}` })
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				preAnalises={[
					{
						clienteId: 'c1',
						cliente: 'Ana',
						haQuanto: 'há 1 dia',
						aguardando: 1,
						documentos: [documento('d1')],
					},
					{
						clienteId: 'c2',
						cliente: 'Bruno',
						haQuanto: 'há 2 dias',
						aguardando: 1,
						documentos: [documento('d2')],
					},
				]}
			/>,
		)
		expect(nomesDosLinks(html)).toEqual(expect.arrayContaining(['Contracheque: Ana', 'Contracheque: Bruno']))
	})

	it('pré-análises: dois contracheques aguardando do mesmo cliente têm nomes diferentes, como no bloco da pré-aprovação', () => {
		const nomesDaAna = (html: string) => nomesDosLinks(html).filter(n => n.endsWith(': Ana'))
		const ana = (documentos: { id: string; tipo: string; situacao: 'AGUARDANDO_REVISAO' | 'DEVOLVIDO' }[]) =>
			renderToStaticMarkup(
				<VisaoGeral
					{...base}
					preAnalises={[
						{
							clienteId: 'c1',
							cliente: 'Ana',
							haQuanto: 'há 1 dia',
							aguardando: documentos.length,
							documentos: documentosDaPreAnalise(documentos).map(({ documento: d, nome }) => ({
								id: d.id,
								nome: nome ?? d.tipo,
								href: `/dwhub/documentos/${d.id}`,
							})),
						},
					]}
				/>,
			)
		// a API manda do envio mais antigo ao mais recente
		const antigo = { id: 'd1', tipo: 'CONTRACHEQUE', situacao: 'AGUARDANDO_REVISAO' as const }
		const recente = { id: 'd2', tipo: 'CONTRACHEQUE', situacao: 'AGUARDANDO_REVISAO' as const }
		expect(nomesDaAna(ana([antigo, recente]))).toEqual([
			'Contracheque anterior: Ana',
			'Contracheque mais recente: Ana',
		])
		const html = ana([antigo, recente])
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/documentos\/d1"[^>]*>Contracheque anterior<\/a>/)
		expect(html).toMatch(/<a[^>]*href="\/dwhub\/documentos\/d2"[^>]*>Contracheque mais recente<\/a>/)
		// um só, ou o outro devolvido: sem ambiguidade, o nome de sempre
		expect(nomesDaAna(ana([recente]))).toEqual(['Contracheque: Ana'])
		expect(nomesDaAna(ana([{ ...antigo, situacao: 'DEVOLVIDO' }, recente]))).toEqual(['Contracheque: Ana'])
		expect(
			nomesDaAna(
				ana([antigo, recente, { id: 'd3', tipo: 'EXTRATO_BANCARIO', situacao: 'AGUARDANDO_REVISAO' }]),
			),
		).toEqual(['Contracheque anterior: Ana', 'Contracheque mais recente: Ana', 'Extrato bancário: Ana'])
	})

	it('sua fila: a ação de cada processo leva o nome do cliente', () => {
		const [primeiro] = base.processos
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				processos={[
					{
						...(primeiro as Props['processos'][number]),
						cliente: 'Ana',
						acao: 'CADASTRAR_SIMULACAO',
						href: '/dwhub/financiamentos/p1/simulacao',
					},
					{
						...(primeiro as Props['processos'][number]),
						id: 'p2',
						cliente: 'Bruno',
						acao: 'CADASTRAR_SIMULACAO',
						href: '/dwhub/financiamentos/p2/simulacao',
					},
				]}
			/>,
		)
		expect(nomesDosLinks(html)).toEqual(
			expect.arrayContaining(['Cadastrar simulação: Ana', 'Cadastrar simulação: Bruno']),
		)
	})

	it('leads para triar: cada "Triar" leva o nome do lead', () => {
		const lead = (id: string, nome: string) => ({
			id,
			nome,
			cpf: '—',
			whatsapp: null,
			origem: 'Instagram',
			delegadoHa: '2 d',
			triagemAnterior: null,
		})
		const html = renderToStaticMarkup(
			<VisaoGeral {...base} triagens={[lead('l1', 'Ana'), lead('l2', 'Bruno')]} />,
		)
		expect(nomesDosLinks(html)).toEqual(expect.arrayContaining(['Triar: Ana', 'Triar: Bruno']))
	})

	it('leads para triar: o WhatsApp de cada lead leva o nome do lead', () => {
		const lead = (id: string, nome: string) => ({
			id,
			nome,
			cpf: '—',
			whatsapp: '83999990000',
			origem: 'Instagram',
			delegadoHa: '2 d',
			triagemAnterior: null,
		})
		const html = renderToStaticMarkup(
			<VisaoGeral {...base} triagens={[lead('l1', 'Ana'), lead('l2', 'Bruno')]} />,
		)
		expect(nomesDosLinks(html)).toEqual(expect.arrayContaining(['WhatsApp de Ana', 'WhatsApp de Bruno']))
	})
})

describe('hub · C01 navbar (task 55)', () => {
	it('sem "Nova simulação", e com a Disponibilidade no menu', () => {
		const html = renderToStaticMarkup(<VisaoGeral {...(Padrao.args as Props)} />)
		expect(html).not.toContain('Nova simulação')
		expect(html).toMatch(
			/<a[^>]*href="\/dwhub\/disponibilidade"[^>]*><span[^>]*>Disponibilidade<\/span><\/a>/,
		)
	})

	/** Task 62: o painel dos leads que o Gerente delegou para triar, só quando há algum. */
	it('sem triagem delegada, a C01 fica como no pen; com ela, o painel com o contato e o "Triar"', () => {
		const base = Padrao.args as Props
		expect(renderToStaticMarkup(<VisaoGeral {...base} />)).not.toContain('Leads para triar')
		const html = renderToStaticMarkup(
			<VisaoGeral
				{...base}
				triagens={[
					{
						id: 't1',
						nome: 'Ana da Captura',
						cpf: '—',
						whatsapp: '83999990000',
						origem: 'Instagram',
						delegadoHa: '2 d',
						triagemAnterior: 'Pendente',
					},
				]}
				aoTriar={() => {}}
			/>,
		)
		expect(html).toContain('Leads para triar')
		expect(html).toContain('Ana da Captura')
		expect(html).toContain('https://wa.me/5583999990000')
		expect(html).toContain('antes: Pendente')
		expect(html).toContain('>Triar<')
	})
})
