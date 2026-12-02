import { describe, expect, it } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/leads' })
const { ComOrdem, Padrao } = await import('./Leads.stories')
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
/** 06/11: o "Novo lead" também na tela de leads, e não só na visão geral (a gerente no celular). */
describe('hub · B02 meus leads · o "Novo lead" na navbar', () => {
	const base = Padrao.args as PropsDaB02

	it('com aoNovoLead, o botão verde "Novo lead" está na navbar; sem ele, não', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).not.toMatch(
			/data-variante="primario"[^>]*>[\s\S]*?Novo lead/,
		)
		const html = renderToStaticMarkup(<Leads {...base} aoNovoLead={() => {}} />)
		expect(html).toMatch(/data-slot="navbar"[\s\S]*data-variante="primario"[^>]*>[\s\S]*?Novo lead/)
	})
})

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

/** Task 101 (item 3): o "Encerrar" só na linha que a API diz que pode encerrar; ausente conta como não. */
describe('hub · B02 · encerrar o lead', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = base.leads[0]!
	const encerrar = (html: string) => html.match(/<button[^>]*>Encerrar<\/button>/g) ?? []

	it('a fila do pen tem "Encerrar" nas cinco linhas que podem, e não na Sem possibilidade', () => {
		expect(encerrar(renderToStaticMarkup(<Leads {...base} />))).toHaveLength(5)
	})

	it('o link é de perigo e vem depois do "Liberar"', () => {
		const html = renderToStaticMarkup(<Leads {...base} leads={[{ ...primeiro, podeEncerrar: true }]} />)
		const [link] = encerrar(html)
		expect(link).toContain('data-tom="danger"')
		expect(html.indexOf('>Liberar<')).toBeLessThan(html.indexOf('>Encerrar<'))
	})

	it('sem podeEncerrar (a API de antes), a linha fica sem o link', () => {
		const { podeEncerrar: _, ...semCampo } = { ...primeiro, podeEncerrar: true }
		expect(encerrar(renderToStaticMarkup(<Leads {...base} leads={[semCampo]} />))).toHaveLength(0)
		expect(
			encerrar(renderToStaticMarkup(<Leads {...base} leads={[{ ...primeiro, podeEncerrar: false }]} />)),
		).toHaveLength(0)
	})

	/** O pen dá 230 à coluna AÇÕES (era 190), com espaço para o terceiro link, na B02, na B03 e na B03.1. */
	it('a coluna AÇÕES tem 230', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).toContain('--coluna-largura:230px')
	})
})

/**
 * C-16 e D-15: na B02, o contato pendente é âmbar (warn). O vermelho ficou para a urgência, que a leitura
 * do corretor não traz (`vencendoOPrazo`). O botão cheio do contato é da B4 (a linha de L-3), não deste teste.
 */
describe('hub · B02 · o contato pendente é âmbar (C-16, D-15)', () => {
	const base = Padrao.args as PropsDaB02

	it('o selo de contato pendente é warn', () => {
		const pendentes = base.leads.map(lead => ({ ...lead, estado: 'CONTATO_PENDENTE' as const }))
		const html = renderToStaticMarkup(<Leads {...base} leads={pendentes} />)
		const selos = [...html.matchAll(/data-tom="\w+">Contato pendente/g)].map(([selo]) => selo)
		expect(selos).toEqual(pendentes.map(() => 'data-tom="warn">Contato pendente'))
	})
})

/** Task 101: o diálogo de Liberar segue o padrão dos diálogos da PR A enquanto envia. */
describe('hub · B03 · liberando', () => {
	const botaoCom = (html: string, texto: string) =>
		(html.match(/<button[\s\S]*?<\/button>/g) ?? []).find(b => b.includes(texto)) ?? ''
	const liberacao = {
		lead: 'Ana Paula Moreira · CPF •••.318.•••-••',
		explicacao: 'O lead foi bloqueado.',
		motivo: 'Comprovou renda.',
		registro: 'Registro imutável',
	}

	it('enviando, o primário gira sem disabled nativo e o Cancelar desliga', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} liberando />)
		const primario = botaoCom(html, 'Liberando…')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(primario).toContain('aria-busy="true"')
		expect(primario).toContain('aria-disabled="true"')
		expect(botaoCom(html, 'Cancelar')).toMatch(/\sdisabled=""/)
		expect(html).toMatch(/role="dialog"[^>]*aria-busy="true"|aria-busy="true"[^>]*role="dialog"/)
	})

	it('enviando com o motivo vazio, o primário só gira (sem disabled nativo) e o motivo fica só leitura', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} liberando motivo="" />)
		const primario = botaoCom(html, 'Liberando…')
		expect(primario).toContain('aria-busy="true"')
		expect(primario).not.toMatch(/\sdisabled=""/)
		expect(html).toMatch(/<textarea[^>]*readOnly=""|<textarea[^>]*readonly=""/)
	})

	it('parado, o motivo é editável', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} />)
		expect(html).not.toMatch(/<textarea[^>]*readonly=""/i)
	})

	it('sem motivo, o primário desliga; parado, o Cancelar não', () => {
		const html = renderToStaticMarkup(<Liberacao {...liberacao} motivo="  " />)
		expect(botaoCom(html, 'Liberar continuação')).toMatch(/\sdisabled=""/)
		expect(botaoCom(html, 'Cancelar')).not.toMatch(/\sdisabled=""/)
	})
})

/** Pedido de 04/11: o lead entra sem CPF, e o corretor o completa na linha. */
describe('hub · B02 meus leads · informar o CPF', () => {
	const base = Padrao.args as PropsDaB02
	const primeiro = base.leads[0]!

	it('a ação aparece só na linha que pode, e o diálogo abre por cima da lista', () => {
		expect(renderToStaticMarkup(<Leads {...base} />)).not.toContain('Informar CPF')

		const html = renderToStaticMarkup(
			<Leads
				{...base}
				leads={[{ ...primeiro, podeInformarCpf: true }, ...base.leads.slice(1)]}
				vinculo={{ subtitulo: 'Ana · WhatsApp (83) 9 9876-5432', sugestao: null, escolha: 'cpf', cpf: '' }}
			/>,
		)
		expect(html).toContain('Informar CPF')
		// na coluna do CPF, que no lead sem cliente só teria o travessão: na de ações, empurrava o "Encerrar" para
		// fora do painel a 1440 px (largura-da-b02.spec.ts)
		const acoes = html.match(/<span class="dwhub-tabela-acoes">.*?<\/span>(?=<\/)/g) ?? []
		expect(acoes.some(a => a.includes('Informar CPF'))).toBe(false)
		expect(html).toContain('Ana · WhatsApp (83) 9 9876-5432')
		expect(html).toContain('na sua carteira')
	})
})

/** Pedido de 17/11: o lead cadastrado por último ficava na última página. Um clique inverte a lista. */
describe('hub · B02 meus leads · o botão "Mais recentes / Mais antigos"', () => {
	it('aparece só com a ordem (a API que ordena), no cabeçalho, ao lado do filtro de status', () => {
		expect(renderToStaticMarkup(<Leads {...(Padrao.args as PropsDaB02)} />)).not.toContain(
			'data-slot="ordem-da-lista"',
		)
		const html = renderToStaticMarkup(<Leads {...(ComOrdem.args as PropsDaB02)} />)
		expect(html).toMatch(/data-slot="ordem-da-lista" data-ordem="RECENTES">[\s\S]*?Mais recentes<\/button>/)
		expect(html).toContain('title="Mostrar os mais antigos primeiro"')
		// no cabeçalho, junto do filtro de status: a linha das abas fica como era, com a busca ao lado
		expect(html).toMatch(
			/<header class="dwhub-cabecalho">[\s\S]*?Filtrar por status[\s\S]*?data-slot="ordem-da-lista"[\s\S]*?<\/header>/,
		)
	})

	it('diz a ordem em que a lista está e oferece a outra', () => {
		const html = renderToStaticMarkup(
			<Leads {...(ComOrdem.args as PropsDaB02)} ordem={{ ordem: 'ANTIGOS', aoTrocar: () => {} }} />,
		)
		expect(html).toMatch(/data-ordem="ANTIGOS">[\s\S]*?Mais antigos<\/button>/)
		expect(html).toContain('title="Mostrar os mais recentes primeiro"')
	})
})
