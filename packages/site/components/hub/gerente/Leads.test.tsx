import { describe, expect, it } from 'bun:test'
import type { ComponentProps, ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { corretoresDoEnvio } from '@/lib/hub/envioDoLead'
import { espaco } from '@/lib/hub/escala'
import { mockarNavegacao } from '@/lib/testes/navegacao'

mockarNavegacao({ pathname: '/dwhub/leads' })
const {
	Padrao,
	FiltradoPorCorretor,
	FiltradoPorTriagem,
	FiltradoPorEnvioOrigemECredito,
	OrdenadoPorRecentes,
	OrdenadoPorAntigos,
} = await import('./Leads.stories')
const {
	acoesDaLinhaDoLead,
	devolverOFocoARegiao,
	dimensoesDaFila,
	LeadsParaRecuperar,
	leadsDoLote,
	tempoDoEnvio,
} = await import('./Leads')
const { filtrosDaLeituraFalhada } = await import('./conectadas/LeadsConectada')
const { NAVBAR_DO_GERENTE } = await import('./navbar')
const { BarraDeFiltros } = await import('../BarraDeFiltros')
const { chamar, elementos, montarSemDom, propsDoTipo } = await import('@/lib/testes/semDom')
type LeadNaFilaDoGerente = import('./Leads').LeadNaFilaDoGerente
type LeituraFalhaDaFilaProps = import('./Leads').LeituraFalhaDaFilaProps
type AtribuicaoNaFila = import('@/lib/hub/leadsDoGerente').AtribuicaoNaFila

const props = Padrao.args as ComponentProps<typeof LeadsParaRecuperar>
const html = renderToStaticMarkup(<LeadsParaRecuperar {...props} />)

/** Cada `<tr>` do corpo da tabela, para provar o que a linha tem e o que não tem. */
const linhasDe = (markup: string) => markup.split('<tr class="dwhub-tabela-linha"').slice(1)
/** Os botões cheios (verdes) de um trecho: a ação principal da linha. */
const cheias = (trecho: string) => trecho.match(/data-forma="botao" data-destaque="true"/g)?.length ?? 0

/** Task 53: a fila de leads do Gerente. */
describe('hub · A02 leads do Gerente', () => {
	it('tem as abas da tela de leads, com a Lista marcada (task 130.1)', () => {
		expect(html).toMatch(/href="\/dwhub\/leads"[^>]*>Esteira<\/a>/)
		expect(html).toMatch(/aria-current="page"[^>]*>Lista<\/a>/)
	})

	it('o título é "Leads", como na Esteira, e o subtítulo vem depois das abas', () => {
		const cabecalho = html.match(/<header class="dwhub-cabecalho">([\s\S]*?)<\/header>/)?.[1] ?? ''
		expect(cabecalho).toContain('<h1>Leads</h1>')
		expect(cabecalho.indexOf('Quem foi bloqueado')).toBeGreaterThan(cabecalho.indexOf('</nav>'))
	})

	it('nem "Registrar", nem "Liberar" (decisão 11)', () => {
		expect(html).not.toContain('Registrar')
		expect(html).not.toContain('Liberar')
		// o ⋯ fechado não traz item: a ausência com o menu aberto é do e2e (leads-do-gerente.spec.ts)
	})

	/**
	 * 06/11 (a gerente no celular): o "Novo lead" também aqui, e não só na visão geral, onde a decisão 11
	 * o deixou. Quem cadastra pelo telefone vai à tela de Leads, não acha o botão e cadastra pelo "Novo
	 * cliente", que pede tudo.
	 */
	it('com aoNovoLead, o botão verde "Novo lead" está na navbar; sem ele, não', () => {
		expect(html).not.toContain('Novo lead')
		const comAcao = renderToStaticMarkup(<LeadsParaRecuperar {...props} aoNovoLead={() => {}} />)
		expect(comAcao).toMatch(/data-slot="navbar"[\s\S]*data-variante="primario"[^>]*>[\s\S]*?Novo lead/)
	})

	/**
	 * C-15 (L-4): a urgência é da linha (`data-urgente`, a faixa na borda) e da espera ("prazo era N d"); o selo
	 * continua o do estado, e não vira "Vencendo o prazo".
	 */
	it('a linha urgente mantém o selo de estado', () => {
		const linhas = linhasDe(html)
		const urgentes = (markup: string) =>
			markup.match(/<tr class="dwhub-tabela-linha"[^>]*data-urgente=""/g)?.length ?? 0
		// as duas linhas vencendo o prazo da story: a faixa, a espera e o prazo de 2 dias da leitura
		expect(urgentes(html)).toBe(2)
		expect(linhas[0]).toContain('data-tom="warn">Contato pendente')
		expect(linhas[0]).toContain('prazo era 2 d')
		// a cor da urgência é de classe (do `catalogo.css`, com tokens), não de estilo inline
		expect(linhas[0]).toContain('<span class="dwhub-espera-vencida" data-slot="espera-vencida">')
		expect(linhas[0]).toContain('<span class="dwhub-prazo-era" data-slot="segunda-linha">prazo era 2 d')
		expect(linhas[1]).toContain('data-tom="warn">Contato pendente')
		expect(html).not.toContain('Vencendo o prazo</span>')
		// a linha dentro do prazo (Sandra Lima) não leva faixa nem "prazo era"
		expect(linhas[5]).toContain('Sandra Lima')
		expect(linhas[5]).not.toContain('data-urgente')
		expect(linhas[5]).not.toContain('prazo era')
		// sem o prazo da leitura: a faixa fica, e o "prazo era" não
		const semPrazo = renderToStaticMarkup(<LeadsParaRecuperar {...props} prazoDeContatoDias={undefined} />)
		expect(urgentes(semPrazo)).toBe(2)
		expect(semPrazo).not.toContain('prazo era')
	})

	/**
	 * 125-B3: a cor do ponto da triagem, da espera vencida e do envio aguardando é de classe do `catalogo.css`
	 * (só com tokens), não de `style` na célula; o resto da tabela do Gerente também não leva estilo inline.
	 */
	it('a tabela não leva estilo inline: as cores são de classe', () => {
		const regiao = (markup: string) => markup.slice(markup.indexOf('data-slot="regiao-da-lista"'))
		const comEnvio = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...(FiltradoPorEnvioOrigemECredito.args as ComponentProps<typeof LeadsParaRecuperar>)}
			/>,
		)
		expect(regiao(html)).toContain('class="dwhub-triagem-ponto"')
		// o que a `Tabela` põe de estilo são variáveis de largura (`--coluna-largura`), não cor nem peso de célula
		const corInline = /<span[^>]* style="[^"]*(?:color|font-weight)/
		expect(regiao(html)).not.toMatch(corInline)
		expect(regiao(comEnvio)).toContain('class="dwhub-envio-em-texto"')
		expect(regiao(comEnvio)).not.toMatch(corInline)
	})

	/** T6: o envio vivo diz só o tempo que falta; o `apoio` da task 76 traz também o aviso "Não alterar notificação". */
	it('o tempo do envio é o que vem depois do ponto do apoio', () => {
		expect(tempoDoEnvio('Não alterar notificação • 4 min')).toBe('4 min')
		expect(tempoDoEnvio('Não alterar notificação • 35 s')).toBe('35 s')
		expect(tempoDoEnvio('4 min')).toBe('4 min')
	})

	/** Task 78 e segunda review da #201: o Gerente chega à A07 pelo menu, não só pela URL. */
	it('o menu do Gerente leva a Financiamentos', () => {
		expect(html).toContain('href="/dwhub/financiamentos"')
	})

	it('a linha leva à A04 do cliente e mostra o corretor da carteira', () => {
		expect(html).toContain('href="/dwhub/clientes/1"')
		expect(html).toContain('Camila Rocha')
	})

	/**
	 * Task 72 e 125-A (C-2): a triagem, a atribuição, a origem e o crédito saíram do cabeçalho e viraram o botão
	 * "Filtrar (n)" da barra, que abre o painel (D-17). A barra fica entre a linha de indicadores (125-D) e a fila, com as abas.
	 */
	it('os filtros viram o "Filtrar (n)" da barra, acima da fila; o cabeçalho fica sem eles', () => {
		const cabecalho = html.match(/<header class="dwhub-cabecalho">([\s\S]*?)<\/header>/)?.[1] ?? ''
		expect(cabecalho).toContain('<h1>Leads</h1>')
		expect(cabecalho).not.toContain('dwhub-filtros')
		expect(cabecalho).not.toContain('data-slot="seletor"')
		expect(html).not.toContain('data-slot="filtros-da-fila"')
		expect(html).not.toContain('Filtrar por triagem')
		expect(html).toContain('<span class="dwhub-filtrar-largo">Filtrar</span>')
		const posicao = (trecho: string) => html.indexOf(trecho)
		expect(posicao('data-slot="indicadores-em-linha"')).toBeGreaterThan(-1)
		expect(posicao('data-slot="indicadores-em-linha"')).toBeLessThan(posicao('data-slot="barra-de-filtros"'))
		expect(posicao('data-slot="barra-de-filtros"')).toBeLessThan(posicao('role="tablist"'))
		expect(posicao('role="tablist"')).toBeLessThan(posicao('data-slot="busca"'))
		// a fila é a região da lista da 125-D3 (o painel "Fila de leads" saiu)
		expect(posicao('data-slot="busca"')).toBeLessThan(posicao('<section class="dwhub-lista-da-tela"'))
	})

	it('com filtro ligado, o chip, o "Filtrar (n)" e o "Limpar tudo"; sem `filtros` (a API de antes), sem o botão', () => {
		const comFiltros = renderToStaticMarkup(
			<LeadsParaRecuperar {...(FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(comFiltros).toContain('<span class="dwhub-filtrar-largo">Filtrar (1)</span>')
		expect(comFiltros).toContain('aria-label="Tirar o filtro Triagem: Não triado"')
		expect(comFiltros).toContain('data-slot="limpar-tudo"')
		expect(comFiltros).not.toContain('data-slot="seletor"')

		const semFiltros = renderToStaticMarkup(<LeadsParaRecuperar {...props} filtros={undefined} />)
		expect(semFiltros).not.toContain('data-slot="filtrar"')
		expect(semFiltros).toContain('data-slot="busca"')
	})

	it('as dimensões da barra são a triagem e a atribuição, e com a API da 76 a origem e o crédito', () => {
		const chaves = (filtros: ComponentProps<typeof LeadsParaRecuperar>['filtros']) =>
			dimensoesDaFila(filtros).map(d => d.chave)
		expect(chaves(props.filtros)).toEqual(['triagem', 'atribuicao', 'origem', 'credito'])
		expect(chaves((FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>).filtros)).toEqual([
			'triagem',
			'atribuicao',
		])
		expect(chaves(undefined)).toEqual([])
	})

	/**
	 * D-16: `lerFiltrosDosLeads` devolve `corretor: null` sempre (review da #201), e a leitura de um link com
	 * `?corretor=` não filtra. A tela ainda recebe `corretores` e `corretorEscolhido`, mas a barra não os usa: um chip
	 * "Corretor: …" que a URL não sustenta prenderia a fila sem controle para soltar.
	 */
	it('o corretor não entra na barra', () => {
		const comCorretor = FiltradoPorCorretor.args as ComponentProps<typeof LeadsParaRecuperar>
		expect(comCorretor.corretorEscolhido).toBe('Camila Rocha')
		const naBarra = renderToStaticMarkup(<LeadsParaRecuperar {...comCorretor} />)
		expect(naBarra).toContain('<span class="dwhub-filtrar-largo">Filtrar</span>')
		expect(naBarra).not.toContain('data-slot="tirar-filtro"')
		expect(naBarra).not.toContain('Tirar o filtro Corretor')
		expect(naBarra).not.toContain('Todos os corretores')
		expect(dimensoesDaFila(comCorretor.filtros).map(d => d.chave)).not.toContain('corretor')
		// e o que a tela entrega à barra: as dimensões do painel não têm o corretor, com ou sem chip à vista
		const tela = montarSemDom(LeadsParaRecuperar, comCorretor)
		const dimensoes = propsDoTipo(tela.arvore, BarraDeFiltros)?.dimensoes.map(d => d.chave)
		expect(dimensoes).toEqual(['triagem', 'atribuicao', 'origem', 'credito'])
		tela.desmontar()
	})

	/**
	 * Matriz de estados da 125-A: a leitura da lista falha, e a tela é o erro de sempre com a barra acima dele, os
	 * chips à vista para desfazer o filtro que causou a falha, e o rodapé do painel dizendo que não deu para contar.
	 */
	it('a leitura que falha mantém os chips à vista', () => {
		const filtradas = FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>
		const falha = {
			navbar: { ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' },
			erro: new Error('falhou'),
			abaAtiva: 'NOVO' as const,
			busca: '',
			filtros: filtradas.filtros,
		}
		const tela = renderToStaticMarkup(<LeadsParaRecuperar {...falha} />)
		expect(tela).toContain('role="alert"')
		expect(tela).not.toContain('Carregando…')
		expect(tela).toContain('<span class="dwhub-filtrar-largo">Filtrar (1)</span>')
		expect(tela).toContain('aria-label="Tirar o filtro Triagem: Não triado"')
		expect(tela).toContain('data-slot="limpar-tudo"')
		// a barra vem antes do erro, e a aba da URL segue ativa
		expect(tela.indexOf('data-slot="barra-de-filtros"')).toBeLessThan(tela.indexOf('role="alert"'))
		expect(tela).toMatch(/aria-selected="true"[^>]*data-aba="NOVO"/)
		// sem leitura não há contagem: nem número, nem "N de M"
		expect(tela).not.toContain('dwhub-barra-de-filtros-numero')
		const montada = montarSemDom<LeituraFalhaDaFilaProps>(LeadsParaRecuperar, falha)
		expect(propsDoTipo(montada.arvore, BarraDeFiltros)?.total?.erro).toBe(true)
		montada.desmontar()
	})

	/**
	 * A leitura da lista falhou e a URL traz a atribuição do estado do envio (task 76): sem `recorte` para dizer que a API
	 * é a da 76, as opções eram as da 72, o `?atribuicao=EXPIRADO` não virava chip, e a pessoa ficava presa a um filtro que
	 * a tela não mostra. As opções do erro incluem o valor da URL quando ele é da fila; o que a fila não conhece segue sem chip.
	 */
	it('a leitura que falha com atribuição da 76 mostra o chip', () => {
		const navbar = { ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' }
		const comAtribuicao = (atribuicao: string | null) => {
			const filtros = filtrosDaLeituraFalhada({
				triagem: null,
				atribuicao: atribuicao as AtribuicaoNaFila | null,
				origem: null,
				credito: null,
			})
			return renderToStaticMarkup(
				<LeadsParaRecuperar
					navbar={navbar}
					erro={new Error('falhou')}
					abaAtiva="TODOS"
					busca=""
					filtros={filtros}
				/>,
			)
		}
		for (const [atribuicao, rotulo] of [
			['EXPIRADO', 'Envio expirado'],
			['ACEITO', 'Envio aceito'],
			['RECUSADO', 'Envio recusado'],
			// as da 72 seguem como antes
			['AGUARDANDO_ACEITE', 'Aguardando aceite'],
		] as const) {
			const tela = comAtribuicao(atribuicao)
			expect(tela).toContain(`aria-label="Tirar o filtro Atribuição: ${rotulo}"`)
			expect(tela).toContain('<span class="dwhub-filtrar-largo">Filtrar (1)</span>')
		}
		// o valor que a fila não conhece, e a URL sem atribuição: nenhum chip
		expect(comAtribuicao('QUALQUER_COISA')).not.toContain('data-slot="tirar-filtro"')
		expect(comAtribuicao(null)).not.toContain('data-slot="tirar-filtro"')
		// só o valor da URL entra: as outras da 76 não aparecem como opção na leitura falhada, sem a origem nem o crédito
		const opcoes = filtrosDaLeituraFalhada({
			triagem: null,
			atribuicao: 'EXPIRADO',
			origem: null,
			credito: null,
		}).atribuicao.opcoes.map(o => o.id)
		expect(opcoes).toEqual(['SEM_CORRETOR', 'AGUARDANDO_ACEITE', 'EXPIRADO'])
	})

	/**
	 * Fila e falha são o mesmo componente com os filhos do `TelaHub` nas mesmas posições: é o que mantém a barra montada
	 * na troca (o painel aberto e o foco do ✕ não somem). O e2e prova no navegador; aqui, a posição e o tipo.
	 */
	it('a barra está no mesmo lugar da árvore na fila e na falha', () => {
		const filtradas = FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>
		const falha = {
			navbar: { ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' },
			erro: new Error('falhou'),
			abaAtiva: 'NOVO' as const,
			busca: '',
			filtros: filtradas.filtros,
		}
		const naFila = montarSemDom(LeadsParaRecuperar, filtradas)
		const naFalha = montarSemDom<LeituraFalhaDaFilaProps>(LeadsParaRecuperar, falha)
		const posicaoDaBarra = (arvore: ReactNode) => {
			const tela = arvore as ReactElement<{ children: ReactNode[]; navbar: unknown }>
			const filhos = Array.isArray(tela.props.children) ? tela.props.children : [tela.props.children]
			return {
				tipo: tela.type,
				indice: filhos.findIndex(f => (f as ReactElement | null)?.type === BarraDeFiltros),
			}
		}
		const [fila, falhou] = [posicaoDaBarra(naFila.arvore), posicaoDaBarra(naFalha.arvore)]
		expect(fila.indice).toBeGreaterThan(-1)
		expect(falhou).toEqual(fila)
		naFila.desmontar()
		naFalha.desmontar()
	})

	/** D-2: N é o `pagina.total`; M, a contagem da aba ativa (inclusive "Todos"); relendo, sem número. */
	describe('o "N de M leads" da barra', () => {
		const total = (extra: Partial<ComponentProps<typeof LeadsParaRecuperar>>) =>
			renderToStaticMarkup(<LeadsParaRecuperar {...props} {...extra} />).match(
				/<p class="dwhub-barra-de-filtros-total">(.*?)<\/p>/,
			)?.[1]

		it('N = M diz só "N leads"; N < M, "N de M leads"; M é a contagem da aba, não a da fila', () => {
			expect(total({})).toBe('<strong class="dwhub-barra-de-filtros-numero">34</strong> leads')
			expect(total({ total: 5 })).toBe('<strong class="dwhub-barra-de-filtros-numero">5</strong> de 34 leads')
			expect(total({ abaAtiva: 'NOVO', total: 5 })).toBe(
				'<strong class="dwhub-barra-de-filtros-numero">5</strong> de 8 leads',
			)
			expect(total({ abaAtiva: 'NOVO', total: 8 })).toBe(
				'<strong class="dwhub-barra-de-filtros-numero">8</strong> leads',
			)
		})

		it('enquanto a lista relê (total indefinido), a barra não mostra o número', () => {
			expect(total({ total: undefined })).toBeUndefined()
		})
	})

	describe('seleção em lote', () => {
		it('só aparece com as ações de lote da tela conectada', () => {
			expect(html).not.toContain('data-slot="acoes-em-lote"')
			const comLote = renderToStaticMarkup(
				<LeadsParaRecuperar {...props} aoDelegarEmLote={() => {}} aoEnviarEmLote={() => {}} />,
			)
			expect(comLote).toContain('data-slot="acoes-em-lote"')
			expect(comLote).toContain('Selecionar')
		})

		/**
		 * 125-A: o "Selecionar" é o `extra` da barra, na linha da busca. Com a seleção ligada ele sai, e as ações do lote
		 * (Delegar, Enviar, Cancelar) ficam onde estavam, à direita das abas.
		 */
		it('o "Selecionar" é o extra da barra; ligada a seleção, as ações do lote ficam nas abas', () => {
			const comLote = { ...props, aoDelegarEmLote: () => {}, aoEnviarEmLote: () => {} }
			const noExtra = renderToStaticMarkup(<LeadsParaRecuperar {...comLote} />)
			expect(noExtra).toMatch(
				/class="dwhub-barra-de-filtros-extra"><div class="dwhub-filtros" data-slot="acoes-em-lote">[\s\S]*?Selecionar/,
			)
			const tela = montarSemDom(LeadsParaRecuperar, comLote)
			const barra = () => {
				const props = propsDoTipo(tela.arvore, BarraDeFiltros)
				if (!props) throw new Error('a A02 não montou a BarraDeFiltros')
				return props
			}
			const doLote = (no: unknown) =>
				elementos(no as never).filter(el => el.props['data-slot'] === 'acoes-em-lote')
			expect(doLote(barra().abas)).toHaveLength(0)
			const selecionar = doLote(barra().extra)[0]
			expect(selecionar).toBeDefined()
			chamar(elementos(selecionar?.props.children as never)[0]?.props.aoClicar)
			expect(barra().extra).toBeUndefined()
			expect(doLote(barra().abas)).toHaveLength(1)
			tela.desmontar()
		})

		const lead = (id: string, extra: Partial<LeadNaFilaDoGerente> = {}): LeadNaFilaDoGerente => ({
			id,
			nome: id,
			href: null,
			cpf: '—',
			corretor: '—',
			espera: '1 d',
			estado: 'NOVO',
			vencendoOPrazo: false,
			...extra,
		})

		const triado = { rotulo: 'Nada consta', tom: 'green' as const, descricao: null }

		it('delega só o marcado ainda não triado e sem delegação, e só com a triagem ligada', () => {
			const leads = [lead('a'), lead('b', { delegadaA: 'Rita' }), lead('c'), lead('d', { triagem: triado })]
			const marcados = new Set(['a', 'b', 'd'])
			expect(leadsDoLote(leads, marcados, true).paraDelegar.map(l => l.id)).toEqual(['a'])
			expect(leadsDoLote(leads, marcados, false).paraDelegar).toEqual([])
		})

		/** Alterações de 06/10: a triagem encerrada tira o "Triar"; a aberta ("Pendente", "Outro") o mantém. */
		it('a triagem encerrada tira o "Triar"; a aberta o mantém', () => {
			const acoes = { aoTriar: () => {}, aoDelegar: () => {}, aoRetomar: () => {} }
			const linha = (extra: Partial<LeadNaFilaDoGerente>) =>
				renderToStaticMarkup(<LeadsParaRecuperar {...props} leads={[lead('x', extra)]} triagem={acoes} />)
			expect(linha({})).toContain('>Triar<')
			expect(linha({ triagem: { ...triado, encerrada: true } })).not.toContain('>Triar<')
			expect(linha({ triagem: { ...triado, encerrada: false } })).toContain('>Triar<')
		})

		/**
		 * `delegadaA` se lê como a L-2 (`!== null`): a string vazia é uma delegação viva. O lote "Delegar (n)" lia
		 * como verdadeiro/falso e deixaria delegar de novo o lead que a linha já mostra com Retomar.
		 */
		it('o lote não delega o lead com delegadaA vazio: ele conta como delegado', () => {
			const leads = [lead('a'), lead('b', { delegadaA: '' })]
			expect(leadsDoLote(leads, new Set(['a', 'b']), true).paraDelegar.map(l => l.id)).toEqual(['a'])
		})

		/** Task 81: depois da triagem, o "Delegar" da linha some; ele fica no ⋯ (D-9), nunca é o botão cheio. */
		it('a linha triada não oferece "Delegar"', () => {
			expect(acoesDaLinhaDoLead(lead('x'), true).menu).toContain('DELEGAR')
			expect(acoesDaLinhaDoLead(lead('x', { triagem: triado }), true).menu).not.toContain('DELEGAR')
			expect(acoesDaLinhaDoLead(lead('x', { delegadaA: '' }), true).menu).not.toContain('DELEGAR')
			// sem a coluna de triagem (a API de antes), nada de Triar nem de Delegar
			expect(acoesDaLinhaDoLead(lead('x'), false)).toEqual({ principal: null, menu: [] })
		})

		it('envia só o marcado que tem "Enviar" na linha', () => {
			const leads = [
				lead('a', { acaoDeEnvio: 'Enviar' }),
				lead('b'),
				lead('c', { acaoDeEnvio: 'Redistribuir' }),
			]
			expect(leadsDoLote(leads, new Set(['a', 'b', 'c']), true).paraEnviar.map(l => l.id)).toEqual(['a', 'c'])
		})

		it('ignora o marcado que saiu da lista (outra aba, filtro ou busca)', () => {
			const { paraDelegar, paraEnviar } = leadsDoLote([lead('a')], new Set(['a', 'sumiu']), true)
			expect(paraDelegar.map(l => l.id)).toEqual(['a'])
			expect(paraEnviar).toEqual([])
		})
	})

	/**
	 * Task 95 e o botão de 17/11: a ordem é um botão próprio, só com a API que ordena; o subtítulo diz a ordem. Desde a
	 * 125-A ele fecha a linha de baixo da barra de filtros (o pen, usvJ9); o seletor "Ordenar a fila" saiu dos filtros.
	 */
	it('o botão "Mais recentes / Mais antigos" aparece só com a ordem, na barra, e o seletor antigo saiu', () => {
		expect(renderToStaticMarkup(<LeadsParaRecuperar {...props} ordem={undefined} />)).not.toContain(
			'data-slot="ordem-da-lista"',
		)
		expect(html).toContain('data-slot="ordem-da-lista"')
		const recentes = renderToStaticMarkup(
			<LeadsParaRecuperar {...(OrdenadoPorRecentes.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(recentes).not.toContain('Ordenar a fila')
		// no fim da linha da barra, depois do "N leads"; o cabeçalho não o tem
		expect(recentes).toMatch(
			/data-slot="barra-de-filtros"[\s\S]*?dwhub-barra-de-filtros-total[\s\S]*?data-slot="ordem-da-lista"[\s\S]*?<section class="dwhub-lista-da-tela"/,
		)
		expect(recentes.match(/<header class="dwhub-cabecalho">[\s\S]*?<\/header>/)?.[0]).not.toContain(
			'data-slot="ordem-da-lista"',
		)
		expect(recentes).toMatch(
			/data-slot="ordem-da-lista" data-ordem="RECENTES">[\s\S]*?Mais recentes<\/button>/,
		)
		expect(recentes).toContain('title="Mostrar os mais antigos primeiro"')
		expect(recentes).toContain('Mais recentes primeiro')
		const antigos = renderToStaticMarkup(
			<LeadsParaRecuperar {...(OrdenadoPorAntigos.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(antigos).toMatch(/data-slot="ordem-da-lista" data-ordem="ANTIGOS">[\s\S]*?Mais antigos<\/button>/)
		expect(antigos).toContain('Mais antigos primeiro')
	})

	/**
	 * Task 76: origem e crédito só quando a API os aplica (o chip os mostra); o envio vivo vira texto âmbar na 2ª linha
	 * do corretor (T6).
	 */
	it('os chips de origem e de atribuição saem dos filtros ligados, e o envio vivo é um texto', () => {
		expect(html).not.toContain('data-slot="tirar-filtro"')
		const comTudo = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...(FiltradoPorEnvioOrigemECredito.args as ComponentProps<typeof LeadsParaRecuperar>)}
			/>,
		)
		expect(comTudo).toContain('<span class="dwhub-filtrar-largo">Filtrar (2)</span>')
		expect(comTudo).toContain('aria-label="Tirar o filtro Atribuição: Envio expirado"')
		expect(comTudo).toContain('aria-label="Tirar o filtro Origem: Instagram"')
		// texto na 2ª linha da célula do corretor, sem a caixa de antes (T6)
		// o texto da spec (C-11, T6): "Aguardando <nome> · <tempo>", e a cor é de classe, não de estilo inline
		expect(comTudo).toContain(
			'data-slot="segunda-linha"><span class="dwhub-envio-em-texto" data-slot="envio-aguardando">Aguardando Rafael Lima · 4 min</span>',
		)
		expect(comTudo).not.toContain('Não alterar notificação')
		expect(comTudo).not.toContain('<strong>Aguardando Rafael Lima</strong>')
		// com o filtro da 72 só (sem origem nem crédito na API), os dois não existem na barra
		const daSetentaEDois = renderToStaticMarkup(
			<LeadsParaRecuperar {...(FiltradoPorTriagem.args as ComponentProps<typeof LeadsParaRecuperar>)} />,
		)
		expect(daSetentaEDois).not.toContain('Origem')
		expect(daSetentaEDois).not.toContain('Crédito')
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
	it('a triagem sai da coluna própria: o resultado e a delegação vão na célula da Situação', () => {
		expect(html).not.toContain('MOTIVO DO BLOQUEIO')
		expect(html).not.toContain('>TRIAGEM<')
		expect(html).toMatch(/<th[^>]*data-papel="estado"[^>]*>SITUAÇÃO</)
		// o resultado em texto com ponto, a descrição no `title`, e quem está com ela depois
		expect(html).toMatch(
			/data-slot="triagem-do-lead" data-tom="warn" title="Dívida pequena no cartão, quer quitar"><span class="dwhub-triagem-ponto" aria-hidden="true"><\/span>Pendente/,
		)
		expect(html).toContain('com Rodrigo Caldas')
		// o Retomar é o botão cheio da linha delegada; Triar, o da linha sem delegação (Delegar fica no ⋯)
		expect(html.match(/>Retomar</g)).toHaveLength(1)
		expect(html.match(/>Triar</g)).toHaveLength(props.leads.length - 1)
		expect(html).not.toContain('>Delegar<')
		expect(html).toContain('Não triado')
	})

	/** Task 79: o lead sem triagem se destaca, agora em texto com ponto azul, em vez do selo de antes (T5). */
	it('o lead sem triagem vem em texto com ponto, no tom de informação', () => {
		expect(html).toMatch(
			/data-slot="triagem-do-lead" data-tom="info"[^>]*><span class="dwhub-triagem-ponto" aria-hidden="true"><\/span>Não triado/,
		)
		expect(html).not.toContain('data-tom="info">Não triado')
		// 125-BC-fix7: o ponto é forma do CSS, não o caractere "●" (que o leitor de tela poderia ler)
		expect(html).not.toContain('●')
	})

	it('sem as ações (a API de antes da triagem), a coluna só mostra, sem botão nem ⋯', () => {
		const semAcoes = renderToStaticMarkup(<LeadsParaRecuperar {...props} triagem={undefined} />)
		expect(semAcoes).not.toContain('>Triar<')
		expect(semAcoes).not.toContain('Mais ações para')
		expect(semAcoes).not.toContain('AÇÕES')
		expect(semAcoes).toContain('Não triado')
	})

	it('o lead da captura mostra o WhatsApp na 2ª linha do nome; o do cliente, não', () => {
		expect(html).toContain('Patrícia da Captura')
		expect(html.match(/wa\.me\/5583999990000/g)).toHaveLength(1)
		expect(html).toContain('aria-label="WhatsApp de Patrícia da Captura"')
		const captura = linhasDe(html).find(l => l.includes('Patrícia da Captura')) as string
		expect(captura).toMatch(
			/data-slot="segunda-linha"><span data-parte="inteira"><span data-slot="origem-do-lead">Instagram<\/span>\xa0·<\/span> <span data-parte="inteira"><a[^>]*wa\.me/,
		)
	})
})

/** Task 63: o Gerente envia o lead a um corretor, com aceite em 5 minutos. */
describe('hub · A02 · envio ao corretor', () => {
	const primeiro = props.leads[0]!

	it('sem ação em nenhuma linha (sem a triagem nem envio), a tabela fica sem a coluna AÇÕES', () => {
		const semAcao = renderToStaticMarkup(<LeadsParaRecuperar {...props} triagem={undefined} />)
		expect(semAcao).not.toContain('AÇÕES')
		expect(html).toContain('AÇÕES')
	})

	it('com a ação, a coluna aparece; a linha com envio aguardando fica sem ela e diz o prazo', () => {
		const comEnvio = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				triagem={undefined}
				leads={[
					{ ...primeiro, id: 'a', corretor: '—', acaoDeEnvio: 'Enviar ao corretor' },
					{
						...primeiro,
						id: 'b',
						corretor: '—',
						envio: 'Aguardando Rafael Lima · até 14:32',
						acaoDeEnvio: null,
					},
				]}
			/>,
		)
		expect(comEnvio).toContain('AÇÕES')
		expect(comEnvio.match(/>Enviar ao corretor</g)).toHaveLength(1)
		expect(comEnvio).toContain('data-slot="segunda-linha">Aguardando Rafael Lima · até 14:32')
	})

	it('o diálogo busca e escolhe o corretor; sem escolha, o primário fica desligado', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			opcoes: [
				{ id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
				{ id: 'c2', nome: 'Márcia Souza', email: 'marcia@dw.com.br' },
			],
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const aberto = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={dialogo} />)
		expect(aberto).toContain('role="dialog"')
		expect(aberto).toContain('Rafael Lima · rafael@dw.com.br')
		expect(aberto).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*Enviar lead/)
		expect(aberto).toContain('5 minutos para aceitar')

		const escolhido = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'c2' }} />,
		)
		expect(escolhido).toContain('data-escolhida="true"')
		const vazio = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: [] }} />)
		expect(vazio).toContain('Ninguém mais na equipe pode receber o lead.')
	})

	it('o lead com o corretor da distribuição: o diálogo avisa que enviar tira o lead dele (review da #439)', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			opcoes: [{ id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' }],
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const aviso = 'Este lead está com Bruno pela distribuição automática.'
		expect(renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={{ ...dialogo, aviso }} />)).toContain(
			aviso,
		)
		expect(renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={dialogo} />)).not.toContain(
			'distribuição automática',
		)
	})

	/** Task 118: a gerente se escolhe; o rodapé deixa de falar dos 5 minutos de um corretor. */
	it('"Você (Nome)" em primeiro; escolhida, o rodapé diz que o lead é dela na hora (único e lote)', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			opcoes: [
				{ id: 'g', nome: 'Você (Gabriela Pires)', email: 'gabriela@dw.com.br', voce: true },
				{ id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' },
			],
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const aberto = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={dialogo} />)
		expect(aberto.indexOf('Você (Gabriela Pires) · gabriela@dw.com.br')).toBeGreaterThan(-1)
		expect(aberto.indexOf('Você (Gabriela Pires)')).toBeLessThan(aberto.indexOf('Rafael Lima · '))
		expect(aberto).toContain('5 minutos para aceitar')

		const aSi = renderToStaticMarkup(<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'g' }} />)
		expect(aSi).toContain('O lead passa a ser seu na hora.')
		expect(aSi).not.toContain('5 minutos')
		const lote = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'g', emLote: true }} />,
		)
		expect(lote).toContain('Os leads passam a ser seus na hora.')
		const outro = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, escolhido: 'c1' }} />,
		)
		expect(outro).toContain('5 minutos para aceitar')
	})

	/**
	 * Review da task 118: a escolha que saiu das opções numa releitura (500 pós-commit com a própria, que já é a
	 * responsável; `CORRETOR_INVALIDO` com o corretor que sumiu) não deixa o primário armado.
	 */
	it('escolhido fora das opções: o primário fica desligado, nos dois casos', () => {
		const base = {
			titulo: 'Redistribuir lead',
			subtitulo: 'Ana · hoje com Gabriela Pires',
			busca: '',
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const primario = (html: string) => /<button[^>]*disabled=""[^>]*>[\s\S]*?Enviar lead/.test(html)
		const rafael = { id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' }
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }
		// 500 pós-commit: o lead já é dela, "Você" saiu das opções e o `escolhido` segue com o id dela
		const aPropria = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				envio={{ ...base, opcoes: corretoresDoEnvio([rafael], voce, '', 'g'), escolhido: 'g' }}
			/>,
		)
		expect(primario(aPropria)).toBe(true)
		// CORRETOR_INVALIDO: o corretor sumiu da lista relida
		const sumiu = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...base, opcoes: [rafael], escolhido: 'c2' }} />,
		)
		expect(primario(sumiu)).toBe(true)
		const valido = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...base, opcoes: [rafael], escolhido: 'c1' }} />,
		)
		expect(primario(valido)).toBe(false)
	})

	it('com "Você" nas opções: "Quem recebe" e "Escolha quem recebe o lead."; sem, "Corretor" e "Escolha um corretor."', () => {
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			escolhido: null,
			semOpcoes: 'x',
		}
		const rafael = { id: 'c1', nome: 'Rafael Lima', email: 'rafael@dw.com.br' }
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }
		const comVoce = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				envio={{ ...dialogo, opcoes: corretoresDoEnvio([rafael], voce, '', null) }}
			/>,
		)
		expect(comVoce).toContain('<legend>Quem recebe</legend>')
		expect(comVoce).toContain('Escolha quem recebe o lead.')
		expect(comVoce).not.toContain('Escolha um corretor.')
		const semVoce = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: [rafael] }} />,
		)
		expect(semVoce).toContain('<legend>Corretor</legend>')
		expect(semVoce).toContain('Escolha um corretor.')
	})

	/** Task 118 (C-12): sem corretor ativo, a gerente vê só "Você"; o `semOpcoes` é de quando nem ela é opção. */
	it('sem corretor ativo: só "Você (Nome)", sem o semOpcoes; com o lead já dela, o semOpcoes aparece', () => {
		const voce = { id: 'g', nome: 'Gabriela Pires', email: 'gabriela@dw.com.br' }
		const dialogo = {
			titulo: 'Enviar lead',
			subtitulo: 'Ana · sem corretor',
			busca: '',
			escolhido: null,
			semOpcoes: 'Ninguém mais na equipe pode receber o lead.',
		}
		const semCorretores = corretoresDoEnvio([], voce, '', null)
		expect(semCorretores.map(c => c.nome)).toEqual(['Você (Gabriela Pires)'])
		const soVoce = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: semCorretores }} />,
		)
		expect(soVoce).toContain('Você (Gabriela Pires) · gabriela@dw.com.br')
		expect(soVoce).not.toContain('Ninguém mais na equipe pode receber o lead.')

		const jaDela = corretoresDoEnvio([], voce, '', 'g')
		expect(jaDela).toEqual([])
		const semNinguem = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} envio={{ ...dialogo, opcoes: jaDela }} />,
		)
		expect(semNinguem).toContain('Ninguém mais na equipe pode receber o lead.')
		expect(semNinguem).not.toContain('Você (')
	})
})

/** Task 75: o "Vincular" do lead da captura ao cliente do CPF. */
describe('hub · A02 · vínculo do lead da captura ao cliente', () => {
	const primeiro = props.leads[0]!

	/** D-9: o "Vincular" nunca é o botão cheio; vai ao ⋯ da linha que o tem, e só dela. */
	it('a ação vai ao ⋯ só da linha que a tem; o envio fica como o botão cheio das duas', () => {
		const lead = (id: string, acaoDeVinculo: boolean) => ({
			...primeiro,
			id,
			nome: `Lead ${id}`,
			href: null,
			acaoDeEnvio: 'Enviar ao corretor',
			acaoDeVinculo,
		})
		expect(acoesDaLinhaDoLead(lead('a', true), true).menu).toContain('VINCULAR')
		expect(acoesDaLinhaDoLead(lead('b', false), true).menu).not.toContain('VINCULAR')
		expect(acoesDaLinhaDoLead(lead('a', true), true).principal).toBe('ENVIAR')
		const comVinculo = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} leads={[lead('a', true), lead('b', false)]} />,
		)
		expect(comVinculo).toContain('AÇÕES')
		expect(comVinculo).not.toContain('>Vincular<')
		expect(comVinculo.match(/>Enviar ao corretor</g)).toHaveLength(2)
		// as duas linhas têm menu (Triar e Delegar), e o ⋯ leva o nome do lead
		expect(comVinculo).toContain('aria-label="Mais ações para Lead a"')
		expect(comVinculo).toContain('aria-label="Mais ações para Lead b"')
	})

	it('o diálogo oferece o cliente com o mesmo WhatsApp e, na outra escolha, o CPF', () => {
		const dialogo = {
			subtitulo: 'Maria da Captura · WhatsApp (83) 9 9876-5432',
			sugestao: { nome: 'Maria Cliente' },
			escolha: 'sugestao' as const,
			cpf: '',
		}
		const pelaSugestao = renderToStaticMarkup(<LeadsParaRecuperar {...props} vinculo={dialogo} />)
		expect(pelaSugestao).toContain('role="dialog"')
		expect(pelaSugestao).toContain('Maria Cliente, cliente com o mesmo WhatsApp')
		expect(pelaSugestao).not.toContain('placeholder="000.000.000-00"')

		const peloCpf = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				vinculo={{ ...dialogo, escolha: 'cpf', cpf: '529.982', erroDoCpf: 'CPF incompleto.' }}
			/>,
		)
		expect(peloCpf).toContain('value="529.982"')
		expect(peloCpf).toContain('CPF incompleto.')

		const semSugestao = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} vinculo={{ ...dialogo, sugestao: null, escolha: 'cpf' }} />,
		)
		expect(semSugestao).not.toContain('mesmo WhatsApp')
		expect(semSugestao).toContain('placeholder="000.000.000-00"')
	})
})

/** Alterações de 01/10 (tasks 79 e 80): a A02 mais compacta, a triagem junto do nome e as ações à vista. */
describe('hub · A02 · layout e ações', () => {
	const primeiro = props.leads[0]!

	it('as linhas ficam mais juntas: respiro 10, e não o 13 do pen', () => {
		expect(html).toContain(`--tabela-respiro:${espaco(10)}`)
	})

	/** C-11 (T1, T5): a sobra vai ao nome; a triagem saiu da coluna própria; cada coluna declara o papel dela. */
	it('os papéis das colunas: Lead com a sobra, Situação, Corretor, Espera e as ações', () => {
		// sem `--coluna-largura`: a coluna do nome fica com a sobra
		expect(html).toMatch(/<th data-papel="titulo">LEAD</)
		expect(html).toMatch(/<th[^>]*data-papel="estado">SITUAÇÃO</)
		expect(html).toMatch(/<th[^>]*data-papel="contexto">CORRETOR</)
		expect(html).toMatch(/<th[^>]*data-papel="numero">ESPERA</)
		expect(html).toMatch(/<th[^>]*data-papel="acao">AÇÕES</)
		expect(html).not.toMatch(/<th[^>]*>(TRIAGEM|STATUS)</)
	})

	/** C-11: origem · WhatsApp · CPF mascarado na 2ª linha do nome (D-7: o CPF como a máscara de hoje). */
	it('o CPF mascarado vai à 2ª linha do nome, com a origem; a linha sem nenhum dos dois não tem 2ª linha', () => {
		const [primeira] = linhasDe(html) as [string]
		expect(primeira).toMatch(
			/data-slot="segunda-linha"><span data-parte="inteira"><span data-slot="cpf-do-lead">CPF •••\.318\.•••-••<\/span><\/span><\/span>/,
		)
		const comOrigem = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} leads={[{ ...primeiro, origem: 'Instagram' }]} />,
		)
		// 125-BC-fix4 e fix5: cada parte inteira, e o "·" no fim da parte de antes, dentro dela e depois de um espaço que
		// não separa (nunca abre uma linha)
		expect(comOrigem).toMatch(
			/data-slot="segunda-linha"><span data-parte="inteira"><span data-slot="origem-do-lead">Instagram<\/span>\xa0·<\/span> <span data-parte="inteira"><span data-slot="cpf-do-lead">CPF •••\.318\.•••-••<\/span><\/span><\/span>/,
		)
		const nada = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} leads={[{ ...primeiro, cpf: '—', origem: null }]} />,
		)
		expect(nada).not.toMatch(/data-papel="titulo"(?:(?!<\/td>)[\s\S])*segunda-linha/)
	})

	/**
	 * C-14, sítio A02 (D-9): uma ação cheia por linha. Retomar, Enviar e Triar disputam o lugar nesta ordem, e o
	 * resto vai ao ⋯ (Delegar, Redistribuir e Vincular nunca são o botão cheio). Sem ação, sem botão e sem ⋯.
	 */
	it('uma ação cheia por linha', () => {
		// a fila da story: nenhuma linha passa de uma
		for (const linha of linhasDe(html)) expect(cheias(linha)).toBeLessThanOrEqual(1)
		// tudo disponível: o Retomar é o único botão, e o ⋯ guarda o resto
		const tudo = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[{ ...primeiro, delegadaA: 'Rita', acaoDeEnvio: 'Enviar ao corretor', acaoDeVinculo: true }]}
			/>,
		)
		expect(cheias(tudo)).toBe(1)
		expect(tudo.match(/<button[^>]*data-slot="link"/g)).toHaveLength(1)
		expect(tudo).toMatch(/data-destaque="true"[^>]*>Retomar</)
		for (const fora of ['>Triar<', '>Delegar<', '>Enviar ao corretor<', '>Redistribuir<', '>Vincular<'])
			expect(tudo).not.toContain(fora)
		expect(tudo).toContain('data-slot="menu-da-linha"')
		// o Redistribuir nunca é cheio: sem triagem, a linha fica só com o ⋯
		const redistribuir = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				triagem={undefined}
				leads={[{ ...primeiro, acaoDeEnvio: 'Redistribuir' }]}
			/>,
		)
		expect(cheias(redistribuir)).toBe(0)
		expect(redistribuir.match(/<button[^>]*data-slot="link"/g)).toBeNull()
		expect(redistribuir).toContain('data-slot="menu-da-linha"')
		// triagem encerrada, sem envio nem vínculo: sem botão e sem ⋯
		const nenhuma = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				leads={[
					{ ...primeiro, triagem: { rotulo: 'Nada consta', tom: 'green', descricao: null, encerrada: true } },
				]}
			/>,
		)
		expect(nenhuma).not.toContain('data-slot="menu-da-linha"')
		expect(nenhuma).not.toContain('data-slot="link"')
	})

	/**
	 * C-14, sítio A02, e a matriz de estados (ação principal): a ação que tira o botão da linha (Retomar, Enviar)
	 * ou a releitura que tira a linha deixa o foco no `body`. A região da lista (`tabIndex={-1}`) o recebe.
	 */
	it('a ação que tira o ⋯ devolve o foco à região', () => {
		expect(html).toMatch(
			/<div[^>]*data-slot="regiao-da-lista"[^>]*tabindex="-1"|<div[^>]*tabindex="-1"[^>]*data-slot="regiao-da-lista"/,
		)
		const focos: unknown[] = []
		const regiao = { focus: (opcoes?: FocusOptions) => focos.push(opcoes) }
		const corpo = {}
		// o botão (ou o ⋯) que tinha o foco saiu da página e o foco caiu no body
		expect(devolverOFocoARegiao({ ultimo: { isConnected: false }, ativo: corpo, corpo, regiao })).toBe(true)
		expect(focos).toEqual([{ preventScroll: true }])
		// o elemento continua na página, ou o foco já está noutro lugar (o diálogo): não se mexe
		focos.length = 0
		expect(devolverOFocoARegiao({ ultimo: { isConnected: true }, ativo: corpo, corpo, regiao })).toBe(false)
		expect(devolverOFocoARegiao({ ultimo: { isConnected: false }, ativo: {}, corpo, regiao })).toBe(false)
		expect(devolverOFocoARegiao({ ultimo: null, ativo: corpo, corpo, regiao })).toBe(false)
		expect(devolverOFocoARegiao({ ultimo: { isConnected: false }, ativo: corpo, corpo, regiao: null })).toBe(
			false,
		)
		expect(focos).toEqual([])
	})
})

/** Task 118 (C-6): o lead que outra gerente enviou a ela; o aceite é na B02, no modo corretor. */
describe('A02 · o aviso dos envios para a gerente', () => {
	it('com o aviso, um botão "Atender como corretor" sob a linha de indicadores; sem ele, nada', () => {
		const comAviso = renderToStaticMarkup(
			<LeadsParaRecuperar
				{...props}
				enviosParaVoce={{
					titulo: 'Um lead foi enviado a você',
					detalhe: 'Aceite até 14:03 no modo corretor.',
					aoAtender: () => {},
				}}
			/>,
		)
		// a linha de indicadores é a que vem logo abaixo do cabeçalho (125-D, C-20); o aviso fica depois dela, antes da barra
		expect(comAviso).toMatch(
			/data-slot="indicadores-em-linha".*<button type="button" class="dwhub-cartao-pre-aprovacoes" data-slot="envios-para-voce">.*Um lead foi enviado a você.*Atender como corretor.*<\/button>.*data-slot="barra-de-filtros"/,
		)
		expect(html).not.toContain('envios-para-voce')
	})
})

/**
 * 125-D3 (C-22): sai o painel interno "Fila de leads". A região da lista é a do invólucro novo, com o nome da página;
 * o subtítulo do painel que saiu vira a nota da região, e o "Follow-up mensal" vai ao cabeçalho da página.
 */
describe('A02 · a lista sem o painel interno (125-D3, C-22)', () => {
	const cabecalho = html.slice(html.indexOf('<header class="dwhub-cabecalho"'), html.indexOf('</header>'))
	const regiao = html.slice(html.indexOf('<section class="dwhub-lista-da-tela"'))

	it('a região da lista tem o nome da página, e o título repetido do painel saiu', () => {
		expect(html).toContain('<section class="dwhub-lista-da-tela" aria-label="Leads para recuperar"')
		expect(html).not.toContain('Fila de leads')
		expect(regiao).not.toContain('dwhub-painel')
	})

	it('o subtítulo do painel vira a nota da região, com o texto de hoje', () => {
		expect(regiao).toContain(
			'<p class="dwhub-lista-da-tela-nota" data-slot="nota-da-lista">Vencendo o prazo de 2 dias primeiro, depois o mais antigo</p>',
		)
	})

	it('o "Follow-up mensal" está no cabeçalho da página, e não na lista', () => {
		expect(cabecalho).toContain('href="/dwhub/follow-ups"')
		expect(cabecalho).toContain('Follow-up mensal')
		expect(regiao).not.toContain('Follow-up mensal')
	})
})

/**
 * 125-D (C-20, C-21): a linha de indicadores no lugar dos três cartões, e a aba "Vencendo o prazo" na posição 1, com a
 * contagem dos indicadores, só com a API que recorta por prazo (`comAbaVencendo`).
 */
describe('A02 · a linha de indicadores e a aba Vencendo o prazo (125-D)', () => {
	const linha = (markup: string) =>
		markup.match(/<p class="dwhub-indicadores-em-linha"[^>]*>([\s\S]*?)<\/p>/)?.[1] ?? ''
	const textoDe = (trecho: string) =>
		trecho
			.replace(/<[^>]+>/g, '')
			.replace(/\s+/g, ' ')
			.trim()
	const abas = (markup: string) =>
		[...markup.matchAll(/data-aba="([A-Z_]+)">([^<]*)</g)].map(m => [
			m[1],
			(m[2] ?? '').replace(/\s+/g, ' ').trim(),
		])
	const totalDaBarra = (markup: string) =>
		textoDe(markup.match(/<p class="dwhub-barra-de-filtros-total">[\s\S]*?<\/p>/)?.[0] ?? '')

	it('a linha de indicadores vem logo abaixo do cabeçalho com os números da leitura, e os três cartões saíram', () => {
		expect(textoDe(linha(html))).toBe(
			'34 na fila · 8 novos esta semana · 4 vencendo o prazo · 19 recuperados no mês (56%)',
		)
		// logo abaixo do cabeçalho, acima da barra
		expect(html.indexOf('</header>')).toBeLessThan(html.indexOf('data-slot="indicadores-em-linha"'))
		expect(html.indexOf('data-slot="indicadores-em-linha"')).toBeLessThan(
			html.indexOf('data-slot="barra-de-filtros"'),
		)
		// os três cartões e os rótulos deles saíram
		expect(html).not.toContain('dwhub-indicadores"')
		expect(html).not.toContain('dwhub-indicador"')
		expect(html).not.toContain('LEADS NA FILA')
		expect(html).not.toContain('CONTATO PENDENTE')
		// o número de "vencendo" é o vermelho, e só ele; o separador é decoração
		expect(html).toContain(
			'<strong class="dwhub-indicadores-em-linha-numero" data-urgente="">4</strong> vencendo o prazo',
		)
		expect(linha(html).match(/data-urgente/g)).toHaveLength(1)
		expect(html.match(/class="dwhub-indicadores-em-linha-separador" aria-hidden="true"/g)).toHaveLength(3)
		// sem lead vencendo, nada é vermelho
		const zerada = renderToStaticMarkup(
			<LeadsParaRecuperar {...props} indicadores={{ ...props.indicadores, vencendoOPrazo: 0 }} />,
		)
		expect(linha(zerada)).not.toContain('data-urgente')
	})

	it('a aba Vencendo o prazo é a 2ª, logo depois de Todos, com a contagem dos indicadores', () => {
		expect(abas(html).slice(0, 3)).toEqual([
			['TODOS', 'Todos 34'],
			['VENCENDO', 'Vencendo o prazo 4'],
			['NOVO', 'Novo 8'],
		])
		// estilo de aba comum: sem tom de urgência na aba nem na contagem
		const aba = html.match(/<button[^>]*data-aba="VENCENDO"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? ''
		expect(aba).not.toContain('data-urgente')
		expect(aba).not.toContain('data-tom')
		expect(aba).not.toContain('style=')
	})

	it('sem a chave `prazo` na API (comAbaVencendo falso), a aba não existe', () => {
		const deAntes = renderToStaticMarkup(<LeadsParaRecuperar {...props} comAbaVencendo={false} />)
		expect(deAntes).not.toContain('data-aba="VENCENDO"')
		// a linha de indicadores segue: ela é dos números, não da aba
		expect(linha(deAntes)).toContain('4</strong> vencendo o prazo')
		expect(abas(deAntes).map(([id]) => id)).toEqual([
			'TODOS',
			'NOVO',
			'CONTATO_PENDENTE',
			'CONTATO_REALIZADO',
			'EM_AVALIACAO',
			'RECUPERADO',
		])
	})

	it('na aba Vencendo o prazo, o N do "N de M" é o `pagina.total` e o M é a contagem da aba, a dos indicadores', () => {
		const vencendo = renderToStaticMarkup(<LeadsParaRecuperar {...props} abaAtiva="VENCENDO" total={2} />)
		expect(vencendo).toMatch(/aria-selected="true"[^>]*data-aba="VENCENDO"/)
		expect(totalDaBarra(vencendo)).toBe('2 de 4 leads')
		// a mesma tela em "Todos": o total é o da aba
		expect(totalDaBarra(html)).toBe('34 leads')
	})

	it('a leitura que falha não tem a linha de indicadores, e a aba da URL fica à vista só se for a Vencendo o prazo', () => {
		const navbar = { ...NAVBAR_DO_GERENTE, ativa: 'leads' as const, iniciais: 'GP' }
		const falhou = (aba: 'TODOS' | 'VENCENDO', comAbaVencendo: boolean) =>
			renderToStaticMarkup(
				<LeadsParaRecuperar
					navbar={navbar}
					erro={new Error('falhou')}
					abaAtiva={aba}
					comAbaVencendo={comAbaVencendo}
					busca=""
				/>,
			)
		const naAba = falhou('VENCENDO', true)
		expect(naAba).not.toContain('indicadores-em-linha')
		expect(abas(naAba).slice(0, 2)).toEqual([
			['TODOS', 'Todos'],
			['VENCENDO', 'Vencendo o prazo'],
		])
		expect(naAba).toMatch(/aria-selected="true"[^>]*data-aba="VENCENDO"/)
		expect(abas(falhou('TODOS', false)).map(([id]) => id)).not.toContain('VENCENDO')
	})
})

describe('A02 · a gerente no lugar do corretor (21/12)', () => {
	const sozinho = (extra: Partial<LeadNaFilaDoGerente>): LeadNaFilaDoGerente => ({
		id: 'x',
		nome: 'Ana',
		href: null,
		cpf: '—',
		corretor: 'Rafael',
		espera: '1 d',
		estado: 'CONTATO_REALIZADO',
		vencendoOPrazo: false,
		...extra,
	})
	const linha = (extra: Partial<LeadNaFilaDoGerente>) =>
		linhasDe(
			// sem a triagem, a linha não tem outra ação: o ⋯ é só das da gerente
			renderToStaticMarkup(<LeadsParaRecuperar {...props} triagem={undefined} leads={[sozinho(extra)]} />),
		)[0] ?? ''

	it('marca "feito por fora" ao lado do selo da etapa que veio do "Avançar para…"', () => {
		expect(linha({ porFora: true })).toContain('data-slot="por-fora"')
		expect(linha({ porFora: true })).toContain('feito por fora')
		expect(linha({})).not.toContain('data-slot="por-fora"')
	})

	it('as ações da gerente abrem o ⋯ mesmo na linha sem outra ação', () => {
		const item = { id: 'AVANCAR_PARA', rotulo: 'Avançar para…', aoEscolher: () => {} }
		expect(linha({})).not.toContain('Mais ações para Ana')
		expect(linha({ itensDaGerente: [item] })).toContain('Mais ações para Ana')
	})
})
