import { describe, expect, it } from 'bun:test'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/clientes' })
const { Carteira, CarteiraComCredito, ContratoEEntrega } = await import('./Clientes.stories')
const { ComCreditoNaoAprovado, Padrao: DoCorretor } = await import('../corretor/Clientes.stories')
const { Clientes } = await import('./Clientes')
const { ClientesDoCorretor } = await import('../corretor/Clientes')
const { BarraDeFiltros } = await import('../BarraDeFiltros')
const { NAVBAR_DO_GERENTE } = await import('./navbar')
const { NAVBAR_DO_CORRETOR } = await import('../corretor/conectadas/navbar')
const { propsDoTipo } = await import('@/lib/testes/semDom')

type Props = ComponentProps<typeof Clientes>
type PropsDoCorretor = ComponentProps<typeof ClientesDoCorretor>

/** O texto de um trecho de HTML: sem os marcadores que o React põe entre dois textos, e sem as tags. */
const textoDe = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]*>/g, '')
const linhasDaTabela = (html: string) => html.split('<tr class="dwhub-tabela-linha"').slice(1)
const cabecalhosDaTabela = (html: string) => [...html.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map(m => m[1])
/** O HTML da célula da coluna com esse papel (`data-papel`), na linha. */
const celulaDoPapel = (linha: string, papel: string) =>
	new RegExp(`<td[^>]*data-papel="${papel}"[^>]*>(.*?)</td>`).exec(linha)?.[1] ?? ''
/**
 * O HTML da 2ª linha da célula, ou null quando ela não tem. Cada parte vem num `<span data-parte="livre|inteira">` (125-BC-fix4 e fix5):
 * a 2ª linha é a última coisa da célula (`<span celula>…<span segunda-linha>…</span></span>`), e acaba onde só falta
 * o `</span>` da célula.
 */
const segundaLinhaDe = (celula: string) =>
	/<span data-slot="segunda-linha">(.*?)<\/span>(?=<\/span>$|$)/.exec(celula)?.[1] ?? null

/** Task 125-B5 (D-7, C-13): a linha com hierarquia da A03 e da D04: o CPF mascarado vai à 2ª linha do nome. */
describe('hub · A03 e D04 · a linha com hierarquia', () => {
	const base = Carteira.args as Props

	it('sem coluna CPF', () => {
		expect(cabecalhosDaTabela(renderToStaticMarkup(<Clientes {...base} />))).toEqual([
			'CLIENTE',
			'ETAPA',
			'EQUIPE',
			'ATUALIZADO',
		])
		// com a API que manda o WhatsApp, o CONTATO também fica de fora
		const comWhatsApp = base.clientes.map(c => ({ ...c, whatsapp: '83999124477' }))
		expect(cabecalhosDaTabela(renderToStaticMarkup(<Clientes {...base} clientes={comWhatsApp} />))).toEqual([
			'CLIENTE',
			'ETAPA',
			'EQUIPE',
			'ATUALIZADO',
		])
		// os papéis: nome, estado, contexto e número
		const html = renderToStaticMarkup(<Clientes {...base} />)
		for (const papel of ['titulo', 'estado', 'contexto', 'numero']) {
			expect(html).toMatch(new RegExp(`<th[^>]*data-papel="${papel}"`))
		}
	})

	it('o CPF mascarado na segunda linha', () => {
		const html = renderToStaticMarkup(<Clientes {...base} />)
		const linhas = linhasDaTabela(html)
		expect(linhas).toHaveLength(base.clientes.length)
		for (const cliente of base.clientes) {
			const linha = linhas.find(l => textoDe(celulaDoPapel(l, 'titulo')).startsWith(cliente.nome))
			const segunda = segundaLinhaDe(celulaDoPapel(linha ?? '', 'titulo'))
			expect(textoDe(segunda ?? '')).toContain(`CPF ${cliente.cpf}`)
			// uma vez só: o CPF não ficou também numa coluna
			expect(html.split(cliente.cpf)).toHaveLength(2)
		}
	})

	it('a unidade vai à segunda linha do nome, e a linha sem unidade não deixa travessão', () => {
		const linhas = linhasDaTabela(renderToStaticMarkup(<Clientes {...base} />))
		const segundaDe = (nome: string) =>
			textoDe(
				segundaLinhaDe(
					celulaDoPapel(
						linhas.find(l => textoDe(celulaDoPapel(l, 'titulo')).startsWith(nome)) ?? '',
						'titulo',
					),
				) ?? '',
			)
		expect(segundaDe('Ana Paula Santos')).toBe('Reserva do Vale · T2 · 704\u{a0}· CPF •••.482.•••-••')
		expect(segundaDe('Priscila Andrade')).toBe('CPF •••.390.•••-••')
	})

	/**
	 * 125-BC-fix4 e fix5: a 2ª linha quebra entre as partes e o "·" fica no fim da parte de antes, depois de um espaço
	 * que não separa (U+00A0). A unidade é parte livre (quebra entre as palavras) e o CPF, inteira; o `nowrap` da
	 * inteira é do CSS (`[data-parte="inteira"]`).
	 */
	it('cada parte da 2ª linha vai inteira, e o "·" fica no fim da parte de antes', () => {
		const linhas = linhasDaTabela(renderToStaticMarkup(<Clientes {...base} />))
		const segunda = (segundaLinhaDe(celulaDoPapel(linhas[0] ?? '', 'titulo')) ?? '').replace(/<!-- -->/g, '')
		const partes = [
			...segunda.matchAll(/<span data-parte="(livre|inteira)">(.*?)<\/span>(?= <span data-parte=|$)/g),
		].map(([, marca, parte]) => [marca, textoDe(parte as string)])
		expect(partes).toEqual([
			['livre', 'Reserva do Vale · T2 · 704\u{a0}·'],
			['inteira', 'CPF •••.482.•••-••'],
		])
		// nada solto entre as partes além do espaço: o "·" não fica onde uma quebra de linha o abriria
		expect(segunda.replace(/<span data-parte="[a-z]+">.*?<\/span>/g, '').replace(/ /g, '')).toBe('')
	})

	it('a Equipe leva o corretor e, embaixo, o correspondente; sem correspondente, só o corretor', () => {
		const linhas = linhasDaTabela(renderToStaticMarkup(<Clientes {...base} />))
		const equipeDe = (nome: string) =>
			celulaDoPapel(linhas.find(l => textoDe(celulaDoPapel(l, 'titulo')).startsWith(nome)) ?? '', 'contexto')
		expect(textoDe(equipeDe('Ana Paula Santos'))).toBe('Marina Souzacorresp. Rodrigo Caldas')
		expect(textoDe(segundaLinhaDe(equipeDe('Ana Paula Santos')) ?? '')).toBe('corresp. Rodrigo Caldas')
		expect(textoDe(equipeDe('Letícia Prado'))).toBe('Camila Rocha')
		expect(segundaLinhaDe(equipeDe('Letícia Prado'))).toBeNull()
	})
})

/** Task 41: o entregue tem o próprio selo na A03, e a etapa que o site não conhece não derruba a tela. */
describe('hub · imóvel entregue na carteira (A03 e B04)', () => {
	it('na aba de contrato, o assinado e o entregue com o selo de cada um', () => {
		const html = renderToStaticMarkup(<Clientes {...(ContratoEEntrega.args as Props)} />)
		expect(html).toContain('data-tom="green">Contrato assinado')
		expect(html).toContain('data-tom="green">Imóvel entregue')
	})

	it('na B04, o entregue tem o mesmo selo', () => {
		const args = DoCorretor.args as PropsDoCorretor
		const comEntregue = {
			...args,
			clientes: args.clientes.map(c => ({ ...c, etapa: 'IMOVEL_ENTREGUE' as const })),
		}
		expect(renderToStaticMarkup(<ClientesDoCorretor {...comEntregue} />)).toContain('Imóvel entregue')
	})

	it('a etapa que a API trouxe e o site não conhece vira um selo neutro, nas duas', () => {
		const a03 = Carteira.args as Props
		const b04 = DoCorretor.args as PropsDoCorretor
		const desconhecida = 'ETAPA_NOVA' as never
		expect(
			renderToStaticMarkup(
				<Clientes {...a03} clientes={a03.clientes.map(c => ({ ...c, etapa: desconhecida }))} />,
			),
		).toContain('data-tom="neutro">Etapa nova')
		expect(
			renderToStaticMarkup(
				<ClientesDoCorretor {...b04} clientes={b04.clientes.map(c => ({ ...c, etapa: desconhecida }))} />,
			),
		).toContain('Etapa nova')
	})
})

/** Task 72: a etiqueta do crédito (task 65) e o filtro da fila de quem espera a análise. */
describe('hub · crédito na carteira (A03 e B04)', () => {
	/** As chaves das dimensões que a A03 deu à barra (125-A): o crédito só com a API que o aplica. */
	const dimensoesDaBarra = (props: Props) =>
		propsDoTipo(Clientes(props), BarraDeFiltros)?.dimensoes.map(d => d.chave)

	it('sem crédito e sem o filtro, a A03 fica como no pen', () => {
		const html = renderToStaticMarkup(<Clientes {...(Carteira.args as Props)} />)
		expect(dimensoesDaBarra(Carteira.args as Props)).toEqual(['corretor'])
		expect(html).not.toContain('Aguardando análise')
		expect(html).not.toContain('Crédito não aprovado')
	})

	it('a linha com crédito troca o selo, e o filtro do crédito é a dimensão que vem depois do corretor na barra', () => {
		const html = renderToStaticMarkup(<Clientes {...(CarteiraComCredito.args as Props)} />)
		expect(dimensoesDaBarra(CarteiraComCredito.args as Props)).toEqual(['corretor', 'credito'])
		expect(html).toContain('data-tom="warn">Aguardando análise')
		expect(html).toContain('data-tom="danger">Crédito não aprovado')
	})

	it('o filtro escolhido diz o recorte e esvazia com a frase dele', () => {
		const html = renderToStaticMarkup(
			<Clientes
				{...(CarteiraComCredito.args as Props)}
				filtroDeCredito={{ escolhido: 'AGUARDANDO_ANALISE' }}
				clientes={[]}
			/>,
		)
		expect(html).toContain('Aguardando análise de crédito')
		expect(html).toContain('Nenhum cliente esperando a análise de crédito.')
	})

	it('na B04, o crédito troca o selo e o link da negociação diz o selo novo', () => {
		const semCredito = renderToStaticMarkup(<ClientesDoCorretor {...(DoCorretor.args as PropsDoCorretor)} />)
		expect(semCredito).not.toContain('Crédito não aprovado')
		const html = renderToStaticMarkup(
			<ClientesDoCorretor {...(ComCreditoNaoAprovado.args as PropsDoCorretor)} />,
		)
		expect(html).toContain('data-tom="danger">Crédito não aprovado')
	})
})

/** Task 92 (reunião de 08/10): o WhatsApp do cliente à vista na A03, para o contato rápido. */
describe('hub · A03 WhatsApp do cliente', () => {
	const base = Carteira.args as Props

	it('com a API que manda o número, o WhatsApp vai à segunda linha do nome, e o sem número não deixa travessão', () => {
		const [primeiro, segundo, ...resto] = base.clientes
		const html = renderToStaticMarkup(
			<Clientes
				{...base}
				clientes={[
					{ ...(primeiro as (typeof base.clientes)[number]), whatsapp: '83999124477' },
					{ ...(segundo as (typeof base.clientes)[number]), whatsapp: null },
					...resto,
				]}
			/>,
		)

		const [linha1, linha2] = linhasDaTabela(html)
		expect(cabecalhosDaTabela(html)).not.toContain('CONTATO')
		expect(segundaLinhaDe(celulaDoPapel(linha1 ?? '', 'titulo'))).toContain(
			'href="https://wa.me/5583999124477"',
		)
		expect(textoDe(celulaDoPapel(linha1 ?? '', 'titulo'))).toBe(
			'Ana Paula SantosReserva do Vale · T2 · 704\u{a0}· WhatsApp\u{a0}· CPF •••.482.•••-••',
		)
		expect(textoDe(celulaDoPapel(linha2 ?? '', 'titulo'))).toBe(
			'Carlos Henrique LimaVista Norte · T1 · 302\u{a0}· CPF •••.927.•••-••',
		)
		expect(html.split('wa.me')).toHaveLength(2)
	})

	it('com a API de antes (sem o campo), a A03 fica como no pen', () => {
		const html = renderToStaticMarkup(<Clientes {...base} />)

		expect(html).not.toContain('CONTATO')
		expect(html).not.toContain('wa.me')
	})
})

/**
 * Matriz de estados da 125-A: a carteira e a falha da leitura são o mesmo componente, com os filhos do `TelaHub` nas
 * mesmas posições. É o que mantém a barra montada na troca (o painel aberto e o foco do ✕ não somem); o e2e prova no
 * navegador, aqui a posição e o tipo.
 */
describe('hub · A03 e B04: a barra está no mesmo lugar da árvore na carteira e na falha', () => {
	const posicaoDaBarra = (arvore: ReactElement) => {
		const tela = arvore as ReactElement<{ children: ReactNode }>
		const filhos = Array.isArray(tela.props.children) ? tela.props.children : [tela.props.children]
		return {
			tipo: tela.type,
			indice: filhos.findIndex(f => (f as ReactElement | null)?.type === BarraDeFiltros),
		}
	}

	it('A03', () => {
		const naCarteira = posicaoDaBarra(Clientes(Carteira.args as Props))
		const naFalha = posicaoDaBarra(
			Clientes({
				navbar: { ...NAVBAR_DO_GERENTE, ativa: 'clientes', iniciais: 'GP' },
				erro: new Error('falhou'),
				abaAtiva: 'TODOS',
			}),
		)
		expect(naCarteira.indice).toBeGreaterThan(-1)
		expect(naFalha).toEqual(naCarteira)
	})

	it('B04', () => {
		const naCarteira = posicaoDaBarra(ClientesDoCorretor(DoCorretor.args as PropsDoCorretor))
		const naFalha = posicaoDaBarra(
			ClientesDoCorretor({
				navbar: { ...NAVBAR_DO_CORRETOR, ativa: 'clientes', iniciais: 'MS' },
				erro: new Error('falhou'),
				abaAtiva: 'TODOS',
				busca: '',
			}),
		)
		expect(naCarteira.indice).toBeGreaterThan(-1)
		expect(naFalha).toEqual(naCarteira)
	})
})

/** Task 42: a paginação abaixo da tabela, com o texto e os dois botões (C · Paginação). */
describe('hub · A03 e B04 com mais de uma página', () => {
	const paginacao = { pagina: { atual: 2, porPagina: 50, total: 342 } }
	it('a A03 mostra a paginação que recebe, e sem ela nada', () => {
		const args = Carteira.args as Props
		const html = renderToStaticMarkup(<Clientes {...args} paginacao={paginacao} />)
		expect(html).toContain('<p>Mostrando 51–100 de 342</p>')
		expect(html).toContain('>Próxima</button>')
		expect(renderToStaticMarkup(<Clientes {...args} />)).not.toContain('dwhub-paginacao')
	})
	it('a B04 também', () => {
		const args = DoCorretor.args as PropsDoCorretor
		expect(renderToStaticMarkup(<ClientesDoCorretor {...args} paginacao={paginacao} />)).toContain(
			'<p>Mostrando 51–100 de 342</p>',
		)
		expect(renderToStaticMarkup(<ClientesDoCorretor {...args} />)).not.toContain('dwhub-paginacao')
	})
})

/** 125-D3 (C-22): sai o painel interno "Carteira"; a região da lista leva o nome da página e a nota é a do painel que saiu. */
describe('hub · A03 e D04 · a lista sem o painel interno (125-D3, C-22)', () => {
	const html = renderToStaticMarkup(<Clientes {...(Carteira.args as Props)} />)
	const regiao = html.slice(html.indexOf('<section class="dwhub-lista-da-tela"'))

	it('a região da lista tem o nome da página, e o título repetido do painel saiu', () => {
		expect(html).toContain('<section class="dwhub-lista-da-tela" aria-label="Clientes"')
		expect(html).not.toContain('<h2>Carteira</h2>')
		expect(regiao).not.toContain('dwhub-painel')
	})

	it('o subtítulo do painel vira a nota da região, com o texto de hoje', () => {
		expect(regiao).toContain(
			'<p class="dwhub-lista-da-tela-nota" data-slot="nota-da-lista">Etapa comercial mais recente de cada cliente</p>',
		)
	})
})
