import { describe, expect, it, mock } from 'bun:test'
import type { ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

mock.module('next/navigation', () => ({ usePathname: () => '/dwhub/clientes/c1', useRouter: () => ({}) }))
const { Padrao, HistoricoAberto } = await import('./Documentos.stories')
const { DocumentosDoCliente } = await import('./Documentos')

type Props = ComponentProps<typeof DocumentosDoCliente>
const base = Padrao.args as Props

/** Hub sem admin, decisão 11: o Gerente vê a aba Documentos do cliente (D05), não opera. */
describe('hub · aba Documentos do cliente, na visão do Gerente', () => {
	const doGerente = (): string =>
		renderToStaticMarkup(
			<DocumentosDoCliente
				{...base}
				embutido
				somenteLeitura
				telefone="83999994821"
				renda={{ rotulo: 'Formal · R$ 4.200,00' }}
				documentos={base.documentos.map(d => ({
					...d,
					acao: d.situacao === 'APROVADO' ? 'Abrir' : undefined,
				}))}
			/>,
		)

	it('mostra a lista e deixa abrir o documento', () => {
		const html = doGerente()
		expect(html).toContain('Documento de identidade (RG, CPF ou carteira de motorista)')
		expect(html).toContain('>Abrir<')
		expect(html).toContain('Formal · R$ 4.200,00')
	})

	it('sem nenhum botão que escreve: anexar, pedir acesso, declarar ou trocar a renda', () => {
		const html = doGerente()
		for (const texto of ['Anexar', 'Pedir acesso', 'Declarar renda', '>Trocar<'])
			expect({ texto, aparece: html.includes(texto) }).toEqual({ texto, aparece: false })
	})

	it('sem o WhatsApp nem a regra de prazo do corretor', () => {
		const html = doGerente()
		expect(html).not.toContain('wa.me')
		expect(html).not.toContain('sem telefone cadastrado')
		expect(html).not.toContain('Você vê estes documentos')
	})
})

/** Task 14: o "Ver histórico" troca a lista pela linha do tempo, no mesmo painel (como a B05). */
describe('hub · B09, o histórico dos documentos', () => {
	const comHistorico = (historico: Props['historico']): string =>
		renderToStaticMarkup(<DocumentosDoCliente {...base} historico={historico} />)

	it('fechado: a lista, e o "Ver histórico" é um botão, não a página em construção', () => {
		const html = comHistorico({ aberto: false, grupos: null, aoAlternar: () => {} })
		expect(html).toContain('Documentos do processo')
		expect(html).toContain('>Ver histórico<')
		expect(html).not.toContain('em-construcao')
	})

	it('aberto: um grupo por documento, com quem fez e quando, e o caminho de volta', () => {
		const html = renderToStaticMarkup(<DocumentosDoCliente {...(HistoricoAberto.args as Props)} />)
		expect(html).toContain('Histórico dos documentos')
		expect(html).toContain('>Ver documentos<')
		expect(html).toContain('Correção solicitada por Rodrigo Caldas')
		expect(html).toContain('Foto do RG ilegível')
		expect(html).toContain('14/08 · 10:05')
		expect(html).not.toContain('Aguardando envio do cliente')
		// os dois contracheques, cada um com a sua linha do tempo
		expect(html).toContain('>Contracheque 1<')
		expect(html).toContain('>Contracheque 2<')
		expect(html).toContain('Mês errado')
	})

	it('carregando, com erro e vazio', () => {
		expect(comHistorico({ aberto: true, grupos: null, aoAlternar: () => {} })).toContain(
			'Carregando o histórico',
		)
		expect(
			comHistorico({ aberto: true, grupos: null, erro: 'Não foi possível ler.', aoAlternar: () => {} }),
		).toContain('Não foi possível ler.')
		expect(comHistorico({ aberto: true, grupos: [], aoAlternar: () => {} })).toContain(
			'Nenhum documento anexado ou revisado ainda.',
		)
	})

	it('documentos fora do alcance: o vazio não diz "nenhum documento", e a nota avisa (revisar-pr da #150)', () => {
		// negociação encerrada com o prazo vencido: a B09 lista a linha, o histórico não conta nada dela
		const vazio = comHistorico({ aberto: true, grupos: [], foraDoAlcance: 2, aoAlternar: () => {} })
		expect(vazio).not.toContain('Nenhum documento anexado ou revisado ainda.')
		expect(vazio).toContain(
			'Os documentos deste cliente são de negociação encerrada ou de outro corretor, e não aparecem no histórico.',
		)

		const html = renderToStaticMarkup(
			<DocumentosDoCliente
				{...(HistoricoAberto.args as Props)}
				historico={{ ...(HistoricoAberto.args as Props).historico!, foraDoAlcance: 1 }}
			/>,
		)
		expect(html).toContain(
			'Documentos de negociação encerrada ou de outro corretor não aparecem no histórico.',
		)
		expect(html).toContain('>Contracheque 1<')
		// sem nada de fora, sem nota
		expect(renderToStaticMarkup(<DocumentosDoCliente {...(HistoricoAberto.args as Props)} />)).not.toContain(
			'não aparecem no histórico',
		)
	})
})
