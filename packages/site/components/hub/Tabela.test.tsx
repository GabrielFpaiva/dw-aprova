import { describe, expect, it } from 'bun:test'
import { Children, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { registrarNavegador } from '@/lib/hub/navegacao'
import { type Coluna, efeitoDoClique, type LinhaDaTabela, Tabela } from './Tabela'

const colunas = [{ rotulo: 'NOME', destaque: true }, { rotulo: 'ETAPA' }, { rotulo: 'AÇÕES', acoes: true }]

/** As três formas de célula que as dez telas usam: texto puro, `<a>` do nome e `<button>` de ação. */
const celulas = [
	<a key="nome" className="dwhub-celula-link" href="/dwhub/clientes/1">
		Ana Lima
	</a>,
	'Em análise',
	<button key="acao" type="button">
		Bloquear
	</button>,
]

/** Um alvo de clique: `closest` responde como o DOM, pelo que o clique atravessou até a linha. */
function alvo(dentroDe: 'a' | 'button' | null) {
	return { closest: (seletor: string) => (dentroDe && seletor.split(', ').includes(dentroDe) ? {} : null) }
}
const clique = (
	dentroDe: 'a' | 'button' | null,
	teclas: Partial<Record<'ctrlKey' | 'metaKey', boolean>> & { button?: number } = {},
) => ({
	target: alvo(dentroDe),
	defaultPrevented: false,
	ctrlKey: false,
	metaKey: false,
	shiftKey: false,
	...teclas,
})

describe('hub · Tabela', () => {
	it('com href, a linha vira clicável e o <a> do nome continua lá', () => {
		const html = renderToStaticMarkup(
			<Tabela colunas={colunas} linhas={[{ id: '1', href: '/dwhub/clientes/1', celulas }]} />,
		)
		expect(html).toContain('data-clicavel=""')
		expect(html).toContain('href="/dwhub/clientes/1"')
	})

	/** É o que protege Equipe, Unidades, Leads e Leads para recuperar de herdar a pista de clique. */
	it('sem href, a linha não vira clicável nem ganha alvo de foco', () => {
		const html = renderToStaticMarkup(<Tabela colunas={colunas} linhas={[{ id: '1', celulas }]} />)
		expect(html).not.toContain('data-clicavel')
		expect(html).not.toContain('tabindex')
	})

	it('a linha clicável não duplica o alvo de foco do link do nome', () => {
		const html = renderToStaticMarkup(
			<Tabela colunas={colunas} linhas={[{ id: '1', href: '/dwhub/clientes/1', celulas }]} />,
		)
		expect(html).not.toContain('tabindex')
	})

	it('clique no espaço vazio abre o registro', () => {
		expect(efeitoDoClique(clique(null))).toBe('abrir')
	})

	it('clique num botão de ação da linha não navega', () => {
		expect(efeitoDoClique(clique('button'))).toBe('nada')
	})

	/** O `<a>` cuida de si: clique, Ctrl/Cmd+clique e "abrir em nova aba" são do navegador. */
	it('clique num link da linha fica com o link', () => {
		expect(efeitoDoClique(clique('a'))).toBe('nada')
		expect(efeitoDoClique(clique('a', { ctrlKey: true }))).toBe('nada')
	})

	it('Ctrl/Cmd+clique no espaço vazio abre em nova aba', () => {
		expect(efeitoDoClique(clique(null, { ctrlKey: true }))).toBe('abrir-em-nova-aba')
		expect(efeitoDoClique(clique(null, { metaKey: true }))).toBe('abrir-em-nova-aba')
	})

	/** O clique do meio chega como `auxclick`, com `button` 1: é o "abrir em nova aba" do mouse. */
	it('clique do meio no espaço vazio abre em nova aba', () => {
		expect(efeitoDoClique(clique(null, { button: 1 }))).toBe('abrir-em-nova-aba')
	})

	it('clique do meio no link fica com o link, que já abre a aba sozinho', () => {
		expect(efeitoDoClique(clique('a', { button: 1 }))).toBe('nada')
	})

	/** O botão direito abre o menu de contexto; o da frente e o de trás do mouse são do histórico. */
	it('outros botões do mouse não navegam', () => {
		expect(efeitoDoClique(clique(null, { button: 2 }))).toBe('nada')
		expect(efeitoDoClique(clique(null, { button: 3 }))).toBe('nada')
	})

	it('arrastar para selecionar texto não navega', () => {
		expect(efeitoDoClique(clique(null), '123.456.789-00')).toBe('nada')
	})
})

describe('hub · Tabela vazia', () => {
	it('sem linhas, mostra a frase do vazio abaixo do cabeçalho', () => {
		const html = renderToStaticMarkup(
			<Tabela colunas={colunas} linhas={[]} vazio="Nenhum cliente na sua carteira ainda." />,
		)
		expect(html).toContain('NOME')
		expect(html).toContain('Nenhum cliente na sua carteira ainda.')
		expect(html).toContain('dwhub-vazio')
	})

	it('com linhas, a frase não aparece', () => {
		const html = renderToStaticMarkup(
			<Tabela
				colunas={colunas}
				linhas={[{ id: '1', celulas }]}
				vazio="Nenhum cliente na sua carteira ainda."
			/>,
		)
		expect(html).not.toContain('Nenhum cliente')
	})
})

/**
 * Task 91 (reunião de 08/10): abaixo de 900 px cada linha vira um cartão, sem rolagem de lado. O cartão
 * precisa saber, pela célula, o rótulo dela (o cabeçalho sai da vista), qual é o título e onde estão as
 * ações; a largura do pen vai para uma variável, que o cartão ignora.
 */
describe('hub · Tabela em cartões no celular', () => {
	const html = (cols = colunas) =>
		renderToStaticMarkup(
			<Tabela colunas={cols} linhas={[{ id: '1', celulas: celulas.slice(0, cols.length) }]} />,
		)

	it('cada célula leva o rótulo da coluna, em frase; o cabeçalho segue como está', () => {
		expect(html()).toContain('data-rotulo="Etapa"')
		expect(html()).not.toContain('data-rotulo="ETAPA"')
		expect(html()).toContain('>ETAPA</th>')
	})

	/** 125-D3-fix (C-23): a sigla fica como está, e a tabela com `papel` não desenha rótulo (a célula leva o de antes). */
	it('a sigla CPF fica CPF no rótulo do cartão; com papel, o atributo é o de antes', () => {
		const cols = [{ rotulo: 'LEAD' }, { rotulo: 'CPF' }, { rotulo: 'MOTIVO DO BLOQUEIO' }]
		const semPapel = renderToStaticMarkup(
			<Tabela colunas={cols} linhas={[{ id: '1', celulas: ['Ana', '•••.318.•••-••', 'Renda'] }]} />,
		)
		expect(semPapel).toContain('data-rotulo="CPF"')
		expect(semPapel).toContain('data-rotulo="Motivo do bloqueio"')
		const comPapel = renderToStaticMarkup(
			<Tabela
				colunas={[{ rotulo: 'LEAD', papel: 'titulo' as const }, ...cols.slice(1)]}
				linhas={[{ id: '1', celulas: ['Ana', '•••.318.•••-••', 'Renda'] }]}
			/>,
		)
		expect(comPapel).toContain('data-rotulo="MOTIVO DO BLOQUEIO"')
	})

	it('a coluna em destaque é o título do cartão, e as ações são marcadas', () => {
		const h = html()
		expect(h).toMatch(/<td[^>]*data-titulo="true"[^>]*><a /)
		expect(h).toMatch(/<td[^>]*data-acoes="true"[^>]*><button/)
	})

	it('sem coluna em destaque, o título é a primeira coluna com rótulo (a da caixa de seleção não conta)', () => {
		const h = renderToStaticMarkup(
			<Tabela
				colunas={[{ rotulo: '', largura: 40, selecao: true }, { rotulo: 'PESSOA' }, { rotulo: 'PERFIL' }]}
				linhas={[{ id: '1', celulas: [<input key="c" type="checkbox" />, 'Ana', 'Corretor'] }]}
			/>,
		)
		expect(h).toMatch(/<td[^>]*data-marcador="true"[^>]*><input/)
		expect(h).toMatch(/<td[^>]*data-titulo="true"[^>]*>Ana</)
		expect(h).not.toMatch(/data-titulo="true"[^>]*>Corretor/)
	})

	/**
	 * Revisão da #224: as ações e a caixa eram reconhecidas pelo rótulo ("AÇÕES" e ""). A C01 do
	 * correspondente escreve "AÇÃO", e o "Registrar contato" do follow-up não tem rótulo: ele ia para o
	 * canto do cartão, por cima do título, como se fosse a caixa de seleção. A coluna diz o que é.
	 */
	it('as ações e a caixa vêm da definição da coluna, não do rótulo', () => {
		const h = renderToStaticMarkup(
			<Tabela
				colunas={[
					{ rotulo: 'CLIENTE', destaque: true },
					{ rotulo: 'AÇÃO', acoes: true },
					{ rotulo: '', largura: 150, acoes: true },
				]}
				linhas={[
					{
						id: '1',
						celulas: [
							'Ana',
							<button key="a" type="button">
								Abrir
							</button>,
							<button key="r" type="button">
								Registrar contato
							</button>,
						],
					},
				]}
			/>,
		)
		expect(h).toMatch(/<td[^>]*data-acoes="true"[^>]*><button type="button">Abrir/)
		expect(h).toMatch(/<td[^>]*data-acoes="true"[^>]*><button type="button">Registrar contato/)
		expect(h).not.toContain('data-marcador')
	})

	it('o rótulo "AÇÕES" sozinho não marca a coluna', () => {
		expect(html([{ rotulo: 'NOME', destaque: true }, { rotulo: 'AÇÕES' }])).not.toContain('data-acoes')
	})

	it('a largura do pen vai numa variável, e não no estilo fixo que o cartão não consegue desfazer', () => {
		const h = renderToStaticMarkup(
			<Tabela
				colunas={[{ rotulo: 'NOME' }, { rotulo: 'VALOR', largura: 120, alinhar: 'right' }]}
				linhas={[]}
			/>,
		)
		expect(h).toMatch(/<th style="--coluna-largura:120px" data-largura="true" data-alinhar="right">VALOR</)
		expect(h).toMatch(/<th>NOME</)
		expect(h).not.toContain('width:120px')
	})
})

/** Uma tabela com tudo o que as nove telas fora da 125-B usam: caixa, destaque, largura, alinhamento, ações, href e vazio. */
const colunasSemPapel: Coluna[] = [
	{ rotulo: '', largura: 40, selecao: true },
	{ rotulo: 'NOME', destaque: true },
	{ rotulo: 'ETAPA', largura: 150 },
	{ rotulo: 'VALOR', largura: 120, alinhar: 'right' },
	{ rotulo: 'AÇÕES', acoes: true },
]
const linhaSemPapel = (id: string, href?: string): LinhaDaTabela => ({
	id,
	href,
	celulas: [
		<input key="c" type="checkbox" />,
		<a key="n" className="dwhub-celula-link" href={`/dwhub/clientes/${id}`}>
			Ana Lima
		</a>,
		'Em análise',
		'R$ 1.000,00',
		<button key="b" type="button">
			Bloquear
		</button>,
	],
})

describe('hub · Tabela · papéis de coluna (125-B, D-8)', () => {
	/**
	 * C-10: o que a `Tabela` ganha é opt-in. O HTML abaixo foi tirado da `Tabela` de antes da 125-B
	 * (HEAD bbe6cc76); se ele mudar, mudou também nas nove telas que não declaram papel.
	 */
	it('uma tabela sem papéis renderiza o HTML de antes', () => {
		const html = renderToStaticMarkup(
			<>
				<Tabela
					respiro={12}
					colunas={colunasSemPapel}
					linhas={[linhaSemPapel('1', '/dwhub/clientes/1'), linhaSemPapel('2')]}
					vazio="Nenhum cliente."
				/>
				<Tabela colunas={colunasSemPapel} linhas={[]} vazio="Nenhum cliente." />
			</>,
		)
		const cabecalho =
			'<thead><tr class="dwhub-tabela-colunas"><th style="--coluna-largura:40px" data-largura="true"></th>' +
			'<th>NOME</th><th style="--coluna-largura:150px" data-largura="true">ETAPA</th>' +
			'<th style="--coluna-largura:120px" data-largura="true" data-alinhar="right">VALOR</th><th>AÇÕES</th></tr></thead>'
		const linha = (id: string, clicavel: boolean) =>
			`<tr class="dwhub-tabela-linha"${clicavel ? ' data-clicavel=""' : ''}>` +
			'<td style="--coluna-largura:40px" data-largura="true" data-marcador="true"><input type="checkbox"/></td>' +
			'<td data-destaque="true" data-rotulo="Nome" data-titulo="true">' +
			`<a class="dwhub-celula-link" href="/dwhub/clientes/${id}">Ana Lima</a></td>` +
			'<td style="--coluna-largura:150px" data-largura="true" data-rotulo="Etapa">Em análise</td>' +
			'<td style="--coluna-largura:120px" data-largura="true" data-alinhar="right" data-rotulo="Valor">R$ 1.000,00</td>' +
			'<td data-rotulo="Ações" data-acoes="true"><button type="button">Bloquear</button></td></tr>'
		expect(html).toBe(
			`<table class="dwhub-tabela" style="--tabela-respiro:var(--espaco-4)">${cabecalho}` +
				`<tbody>${linha('1', true)}${linha('2', false)}</tbody></table>` +
				`<table class="dwhub-tabela" style="--tabela-respiro:var(--espaco-5)">${cabecalho}` +
				'<tbody><tr><td colSpan="5"><p class="dwhub-vazio">Nenhum cliente.</p></td></tr></tbody></table>',
		)
	})

	it('a coluna com papel marca o cabeçalho e cada célula com data-papel; a sem papel, não', () => {
		const h = renderToStaticMarkup(
			<Tabela
				colunas={[
					{ rotulo: 'LEAD', papel: 'titulo' },
					{ rotulo: 'SITUAÇÃO', papel: 'estado' },
					{ rotulo: 'CORRETOR', papel: 'contexto' },
					{ rotulo: 'ESPERA', papel: 'numero', largura: 90 },
					{ rotulo: 'OBS' },
					{ rotulo: '', papel: 'acao', largura: 160 },
				]}
				linhas={[{ id: '1', celulas: ['Ana Lima', 'Novo', 'Rafael', '3 d', 'nada', 'Enviar'] }]}
			/>,
		)
		for (const papel of ['titulo', 'estado', 'contexto', 'numero', 'acao']) {
			expect(h).toMatch(new RegExp(`<th[^>]*data-papel="${papel}"`))
			expect(h).toMatch(new RegExp(`<td[^>]*data-papel="${papel}"`))
		}
		expect(h).toMatch(/<th>OBS<\/th>/)
		expect(h).toMatch(/<td data-rotulo="OBS">nada<\/td>/)
	})

	it('a linha urgente leva data-urgente; a que não é, não', () => {
		const h = renderToStaticMarkup(
			<Tabela
				colunas={[{ rotulo: 'LEAD', papel: 'titulo' }]}
				linhas={[
					{ id: '1', urgente: true, celulas: ['Ana Lima'] },
					{ id: '2', urgente: false, celulas: ['Bruno Reis'] },
					{ id: '3', celulas: ['Carla Dias'] },
				]}
			/>,
		)
		expect(h.match(/<tr[^>]*data-urgente=""[^>]*>/g)).toHaveLength(1)
		expect(h).toMatch(/<tr class="dwhub-tabela-linha" data-urgente=""><td[^>]*>Ana Lima/)
	})

	/** C-18 (125-C): o cartão do celular pelos papéis é do CSS que casa `[data-com-papeis]` na `<table>`. */
	it('data-com-papeis só com coluna de papel', () => {
		const tabela = (colunas: Coluna[], linhas: LinhaDaTabela[] = []) =>
			renderToStaticMarkup(<Tabela colunas={colunas} linhas={linhas} vazio="Nenhum." />)
		// uma só coluna com papel, entre outras sem, já marca; a tabela vazia também (o atributo é das colunas)
		expect(
			tabela([
				{ rotulo: 'NOME', destaque: true },
				{ rotulo: 'ESPERA', papel: 'numero' },
			]),
		).toMatch(/<table[^>]*data-com-papeis=""/)
		// a tabela sem nenhum papel (as nove telas que não o declaram) não ganha o atributo
		expect(tabela(colunasSemPapel)).not.toContain('data-com-papeis')
		expect(tabela(colunasSemPapel, [linhaSemPapel('1')])).not.toContain('data-com-papeis')
	})

	/**
	 * No cartão do celular, `data-titulo` abre o cartão e abre espaço para a caixa de seleção do canto, e
	 * `data-acoes` fecha o cartão com a divisória. O papel diz qual é a coluna, sem `destaque` nem `acoes`.
	 */
	it('o papel titulo é o título do cartão e o papel acao liga data-acoes', () => {
		const h = renderToStaticMarkup(
			<Tabela
				colunas={[
					{ rotulo: 'ESPERA', papel: 'numero' },
					{ rotulo: 'LEAD', papel: 'titulo' },
					{ rotulo: '', papel: 'acao' },
				]}
				linhas={[{ id: '1', celulas: ['3 d', 'Ana Lima', 'Enviar'] }]}
			/>,
		)
		expect(h).toMatch(/<td[^>]*data-titulo="true"[^>]*>Ana Lima</)
		expect(h).not.toMatch(/data-titulo="true"[^>]*>3 d</)
		expect(h).toMatch(/<td[^>]*data-acoes="true"[^>]*>Enviar</)
		expect(h.match(/data-titulo="true"/g)).toHaveLength(1)
	})
})

/** O `tr` da primeira linha, pelo elemento que a `Tabela` devolve (sem DOM no teste: o clique é a prop dele). */
function primeiraLinha(tabela: ReactElement<{ children?: ReactNode }>) {
	const [, corpo] = Children.toArray(tabela.props.children) as ReactElement<{ children?: ReactNode }>[]
	const [linha] = Children.toArray(corpo?.props.children) as ReactElement<{
		onClick?: (evento: never) => void
	}>[]
	return linha
}

/**
 * C-14 (125-B): o menu ⋯ da linha é um `div role="menu"` com botões dentro. O clique no respiro do
 * contêiner, entre dois itens, chegava à linha clicável e abria o registro por baixo do menu.
 */
describe('hub · Tabela · o menu ⋯ dentro da linha clicável', () => {
	const tabela = Tabela({
		colunas: [{ rotulo: 'LEAD', papel: 'titulo' }],
		linhas: [{ id: '1', href: '/dwhub/leads/1', celulas: ['Ana Lima'] }],
	})
	const cliqueEm = (dentroDe: string | null) => ({
		target: {
			closest: (seletor: string) => (dentroDe && seletor.split(', ').includes(dentroDe) ? {} : null),
		},
		defaultPrevented: false,
		ctrlKey: false,
		metaKey: false,
		shiftKey: false,
		button: 0,
	})

	function clicar(dentroDe: string | null): string[] {
		const navegou: string[] = []
		const desfazer = registrarNavegador({ push: h => navegou.push(h), replace: h => navegou.push(h) })
		const global = globalThis as { window?: unknown }
		const antes = global.window
		global.window = { getSelection: () => null, open: () => null }
		try {
			primeiraLinha(tabela)?.props.onClick?.(cliqueEm(dentroDe) as never)
		} finally {
			global.window = antes
			desfazer()
		}
		return navegou
	}

	it('clicar no contêiner do menu numa linha com href não navega', () => {
		expect(clicar('[role="menu"]')).toEqual([])
		// a mesma linha, no espaço vazio, navega: o teste não passa por a linha estar morta
		expect(clicar(null)).toEqual(['/dwhub/leads/1'])
	})
})
