import { describe, expect, it, mock } from 'bun:test'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import { useBuscaNaUrl } from '@/lib/hub/useFiltrosNaUrl'
import { clicar, esperar, montarSemDom, porSlot, propsDoTipo } from '@/lib/testes/semDom'
import { BarraDeFiltros } from './BarraDeFiltros'
import { Busca } from './Busca'
import { VisaoGeral as VisaoGeralCorrespondente } from './correspondente/VisaoGeral'
import * as VisaoGeralCorrespondenteStories from './correspondente/VisaoGeral.stories'
import { ClientesDoCorretor } from './corretor/Clientes'
import * as ClientesDoCorretorStories from './corretor/Clientes.stories'
import { NAVBAR_DO_CORRETOR } from './corretor/conectadas/navbar'
import { ImoveisDoCorretor } from './corretor/Imoveis'
import * as ImoveisDoCorretorStories from './corretor/Imoveis.stories'
import { Interesses } from './corretor/Interesses'
import * as InteressesStories from './corretor/Interesses.stories'
import { LeadsDoCorretor } from './corretor/Leads'
import * as LeadsStories from './corretor/Leads.stories'
import { VisaoGeralCorretor } from './corretor/VisaoGeral'
import * as VisaoGeralCorretorStories from './corretor/VisaoGeral.stories'
import { Auditoria } from './gerente/Auditoria'
import * as AuditoriaStories from './gerente/Auditoria.stories'
import { Clientes } from './gerente/Clientes'
import * as ClientesStories from './gerente/Clientes.a03.stories'
import { Equipe } from './gerente/Equipe'
import * as EquipeStories from './gerente/Equipe.a11.stories'
import * as EquipeDoGerenteStories from './gerente/Equipe.stories'
import { Financiamentos } from './gerente/Financiamentos'
import * as FinanciamentosStories from './gerente/Financiamentos.stories'
import { Imoveis } from './gerente/Imoveis'
import * as ImoveisStories from './gerente/Imoveis.stories'
import { NAVBAR_DO_GERENTE } from './gerente/navbar'
import { Notificacoes } from './notificacoes/Notificacoes'
import * as NotificacoesStories from './notificacoes/Notificacoes.stories'

const args = <T,>(story: { args?: unknown }) => story.args as T

/**
 * Task 20: os seletores e as buscas que a #134 tirou da tela voltaram filtrando. Cada tela desenha o
 * controle do pen com o rótulo do que está escolhido, e o vazio diz que foi o filtro que não achou
 * nada — e não que a lista não tem nada (N3).
 */
describe('hub · filtros e buscas das listas', () => {
	it('B01 · o período mostra a janela escolhida', () => {
		const props = args<Parameters<typeof VisaoGeralCorretor>[0]>(VisaoGeralCorretorStories.Padrao)
		expect(renderToStaticMarkup(<VisaoGeralCorretor {...props} periodo="7" />)).toContain('Últimos 7 dias')
		expect(renderToStaticMarkup(<VisaoGeralCorretor {...props} />)).toContain('Últimos 30 dias')
	})

	it('B02 · o status é a aba, e o vazio diz qual status; o seletor "Todos os status" saiu (125-A, C-4)', () => {
		const props = args<Parameters<typeof LeadsDoCorretor>[0]>(LeadsStories.Padrao)
		const html = renderToStaticMarkup(<LeadsDoCorretor {...props} abaAtiva="EM_AVALIACAO" leads={[]} />)
		expect(html).toMatch(/aria-selected="true"[^>]*data-aba="EM_AVALIACAO"/)
		expect(html).not.toContain('Filtrar por status')
		expect(html).toContain('Nenhum lead em &quot;Em avaliação&quot;.')
		expect(renderToStaticMarkup(<LeadsDoCorretor {...props} />)).not.toContain('Todos os status')
	})

	it('B02 · a lista das sete abas rola por dentro em qualquer largura; a das outras telas só no celular', () => {
		const b02 = args<Parameters<typeof LeadsDoCorretor>[0]>(LeadsStories.Padrao)
		const b04 = args<Parameters<typeof ClientesDoCorretor>[0]>(ClientesDoCorretorStories.Padrao)
		expect(renderToStaticMarkup(<LeadsDoCorretor {...b02} />)).toMatch(/data-slot="abas" data-rola-sempre=""/)
		expect(renderToStaticMarkup(<ClientesDoCorretor {...b04} />)).not.toContain('data-rola-sempre')
	})

	it('B04 · a etapa escolhida vira chip na barra, e o vazio dela; o seletor "Filtrar por etapa" saiu (125-A, C-2)', () => {
		const props = args<Parameters<typeof ClientesDoCorretor>[0]>(ClientesDoCorretorStories.Padrao)
		const html = renderToStaticMarkup(<ClientesDoCorretor {...props} etapa="DOCUMENTOS" clientes={[]} />)
		expect(html).toContain('aria-label="Tirar o filtro Etapa: Documentos"')
		expect(html).toContain('<span class="dwhub-filtrar-largo">Filtrar (1)</span>')
		expect(html).not.toContain('Filtrar por etapa')
		expect(html).toContain('Nenhum cliente na etapa &quot;Documentos&quot;.')
		const semEtapa = renderToStaticMarkup(<ClientesDoCorretor {...props} />)
		expect(semEtapa).toContain('<span class="dwhub-filtrar-largo">Filtrar</span>')
		expect(semEtapa).not.toContain('Tirar o filtro')
	})

	it('B05 · o empreendimento escolhido, e o vazio dele', () => {
		const props = args<Parameters<typeof Interesses>[0]>(InteressesStories.Padrao)
		const html = renderToStaticMarkup(
			<Interesses
				{...props}
				empreendimentos={[{ id: 'e1', rotulo: 'Alto da Serra' }]}
				empreendimentoId="e1"
				interesses={[]}
			/>,
		)
		expect(html).toContain('Alto da Serra')
		expect(html).toContain('Nenhum interesse neste empreendimento agora.')
	})

	it('C01 · o empreendimento escolhido, e o vazio dele', () => {
		const props = args<Parameters<typeof VisaoGeralCorrespondente>[0]>(
			VisaoGeralCorrespondenteStories.FilaVazia,
		)
		const html = renderToStaticMarkup(
			<VisaoGeralCorrespondente
				{...props}
				empreendimentos={[{ id: 'e1', rotulo: 'Alto da Serra' }]}
				empreendimentoId="e1"
			/>,
		)
		expect(html).toContain('aria-label="Filtrar por empreendimento: Alto da Serra, filtro ligado"')
		expect(html).toContain('Nenhum processo seu neste empreendimento agora.')
	})

	/** A A07 não tem o filtro de empreendimento: "Ver todos os 2" levava a uma fila de 9. */
	it('C01 · com o empreendimento escolhido, o "Ver todos" não promete o número do recorte', () => {
		const props = args<Parameters<typeof VisaoGeralCorrespondente>[0]>(VisaoGeralCorrespondenteStories.Padrao)
		const html = renderToStaticMarkup(
			<VisaoGeralCorrespondente
				{...props}
				empreendimentos={[{ id: 'e1', rotulo: 'Alto da Serra' }]}
				empreendimentoId="e1"
			/>,
		)
		expect(html).toContain('Ver a fila inteira')
		expect(html).not.toContain(`Ver todos os ${props.total}`)
	})

	it('A03 · o corretor e a busca voltam, com os vazios de cada um', () => {
		const props = args<Parameters<typeof Clientes>[0]>(ClientesStories.Padrao)
		const doCorretor = renderToStaticMarkup(
			<Clientes
				{...props}
				corretores={[{ id: 'c1', rotulo: 'Marina Souza' }]}
				corretorId="c1"
				clientes={[]}
			/>,
		)
		expect(doCorretor).toContain('aria-label="Tirar o filtro Corretor: Marina Souza"')
		expect(doCorretor).not.toContain('Filtrar por corretor')
		expect(doCorretor).toContain('Nenhum cliente na carteira deste corretor.')
		const buscando = renderToStaticMarkup(<Clientes {...props} busca="Thiago" clientes={[]} />)
		expect(buscando).toContain('placeholder="Buscar por nome ou CPF"')
		expect(buscando).toContain('Nenhum cliente com esse nome ou CPF.')
	})

	it('A07 · a busca volta, com o vazio dela; o seletor de correspondente não (a fila é só dele)', () => {
		const props = args<Parameters<typeof Financiamentos>[0]>(FinanciamentosStories.Padrao)
		const html = renderToStaticMarkup(<Financiamentos {...props} busca="0841" processos={[]} />)
		expect(html).toContain('placeholder="Buscar cliente ou protocolo"')
		expect(html).toContain('Nenhum processo com esse cliente ou protocolo.')
		expect(html).not.toContain('Todos os correspondentes')
		// a A07 não tem dimensão de filtro: a barra é a busca e o total, sem o botão "Filtrar"
		expect(html).not.toContain('data-slot="filtrar"')
	})

	it('A09 · a situação escolhida, e o vazio dela', () => {
		const props = args<Parameters<typeof Imoveis>[0]>(ImoveisStories.Padrao)
		const html = renderToStaticMarkup(<Imoveis {...props} situacao="PRE_LANCAMENTO" empreendimentos={[]} />)
		expect(html).toContain('aria-label="Filtrar por situação: Pré-lançamento, filtro ligado"')
		expect(html).toContain('Nenhum empreendimento em &quot;Pré-lançamento&quot;.')
	})

	/** Task 93: a A10 (unidades) saiu; a busca do estoque agora é a do corretor, pelo nome do empreendimento. */
	it('B10 · a busca pelo nome do empreendimento, com o vazio dela', () => {
		const props = args<Parameters<typeof ImoveisDoCorretor>[0]>(ImoveisDoCorretorStories.Padrao)
		const html = renderToStaticMarkup(<ImoveisDoCorretor {...props} busca="Zz" empreendimentos={[]} />)
		expect(html).toContain('placeholder="Buscar empreendimento"')
		expect(html).toContain('Nenhum empreendimento com esse nome.')
	})

	it('A11 · a aba é o perfil, e a busca volta com o vazio dela', () => {
		const props = args<Parameters<typeof Equipe>[0]>(EquipeStories.Padrao)
		const html = renderToStaticMarkup(
			<Equipe {...props} abaAtiva="CORRESPONDENTES" busca="zé" pessoas={[]} />,
		)
		expect(html).toMatch(/aria-selected="true"[^>]*data-aba="CORRESPONDENTES"/)
		expect(html).toContain('placeholder="Buscar pessoa"')
		expect(html).toContain('Ninguém da equipe com esse nome ou e-mail.')
	})

	/**
	 * C-5: o "Filtrar por perfil" repetia as abas, e saiu da D03 e da A11, que são a mesma `Equipe.tsx`. A aba segue
	 * dizendo o perfil, e a barra não tem o botão "Filtrar" (não há dimensão).
	 */
	it('D03 sem o Filtrar por perfil', () => {
		const daA11 = args<Parameters<typeof Equipe>[0]>(EquipeStories.Padrao)
		const daD03 = args<Parameters<typeof Equipe>[0]>(EquipeDoGerenteStories.Padrao)
		for (const props of [daA11, daD03]) {
			const html = renderToStaticMarkup(<Equipe {...props} abaAtiva="CORRESPONDENTES" />)
			expect(html).not.toContain('Filtrar por perfil')
			expect(html).not.toContain('Todos os perfis')
			expect(html).not.toContain('data-slot="filtrar"')
			expect(html).toMatch(/aria-selected="true"[^>]*data-aba="CORRESPONDENTES"/)
		}
	})

	it('A12 · os cinco filtros da barra, e o vazio com filtro', () => {
		const props = args<Parameters<typeof Auditoria>[0]>(AuditoriaStories.Padrao)
		const html = renderToStaticMarkup(
			<Auditoria
				{...props}
				eventos={[]}
				filtros={{
					periodo: '30',
					categoria: 'DOCUMENTOS',
					pessoa: 'p1',
					pessoas: [{ id: 'p1', rotulo: 'Rodrigo Caldas' }],
					perfil: 'CORRESPONDENTE',
					busca: 'Ana Paula',
				}}
			/>,
		)
		for (const rotulo of ['Últimos 30 dias', 'Documentos', 'Rodrigo Caldas', 'Correspondente', 'Ana Paula'])
			expect(html).toContain(rotulo)
		expect(html).toContain('Nenhum evento com esses filtros no período.')
	})

	/**
	 * As opções de pessoa são quem agiu no período: trocando o período, a pessoa escolhida pode sair
	 * delas. O seletor dizia "Todas as pessoas" com o filtro valendo, e a lista vazia parecia um erro.
	 */
	it('A12 · pessoa escolhida sem evento no período não vira "Todas as pessoas"', () => {
		const props = args<Parameters<typeof Auditoria>[0]>(AuditoriaStories.Padrao)
		const html = renderToStaticMarkup(
			<Auditoria {...props} eventos={[]} filtros={{ ...props.filtros, pessoa: 'p9', pessoas: [] }} />,
		)
		expect(html).toContain('aria-label="Filtrar por pessoa: Pessoa sem evento no período, filtro ligado"')
	})

	/** Revisar-pr da #153: o escolhido que saiu das opções não vira "Todos…" com o filtro valendo. */
	describe('escolhido que saiu das opções', () => {
		it('C01 · empreendimento sem processo aberto', () => {
			const props = args<Parameters<typeof VisaoGeralCorrespondente>[0]>(
				VisaoGeralCorrespondenteStories.FilaVazia,
			)
			const html = renderToStaticMarkup(
				<VisaoGeralCorrespondente {...props} empreendimentos={[]} empreendimentoId="e1" />,
			)
			expect(html).toContain(
				'aria-label="Filtrar por empreendimento: Empreendimento sem processo aberto, filtro ligado"',
			)
		})

		it('B05 · empreendimento sem interesse nesta lista', () => {
			const props = args<Parameters<typeof Interesses>[0]>(InteressesStories.Padrao)
			const html = renderToStaticMarkup(
				<Interesses {...props} empreendimentos={[]} empreendimentoId="e1" interesses={[]} />,
			)
			expect(html).toContain(
				'aria-label="Filtrar por empreendimento: Empreendimento sem interesse nesta lista, filtro ligado"',
			)
		})

		it('A03 · corretor sem cliente', () => {
			const props = args<Parameters<typeof Clientes>[0]>(ClientesStories.Padrao)
			const html = renderToStaticMarkup(<Clientes {...props} corretores={[]} corretorId="c1" clientes={[]} />)
			expect(html).toContain('aria-label="Tirar o filtro Corretor: Corretor sem cliente"')
		})
	})

	it('G02 · o assunto e quem age escolhidos, e o vazio deles', () => {
		const props = args<Parameters<typeof Notificacoes>[0]>(NotificacoesStories.Filtrada)
		const html = renderToStaticMarkup(<Notificacoes {...props} itens={[]} />)
		expect(html).toContain('aria-label="Filtrar por assunto: Documentos, filtro ligado"')
		expect(html).toContain('Nenhuma notificação não lida em &quot;Documentos&quot; para o correspondente.')
	})
})

/**
 * 125-A, C-1 e D-5: o estado ativo é prop explícita dos `Seletor` que ficam fora da barra, ligada só quando o valor não
 * é o "todos" (inclusive o escolhido que saiu das opções, que o rótulo avisa). O período da auditoria não tem "todos":
 * nunca é ativo, mesmo escolhido.
 */
describe('hub · estado ativo dos Seletor fora da barra', () => {
	const ativos = (html: string) => html.match(/data-ativo=""/g)?.length ?? 0
	/** O objeto, e não o número, para a falha dizer a tela. */
	const tela = (nome: string, html: string) => ({ tela: nome, ativos: ativos(html) })

	it('o Seletor fora da barra só fica ativo com valor diferente de todos', () => {
		const c01 = args<Parameters<typeof VisaoGeralCorrespondente>[0]>(
			VisaoGeralCorrespondenteStories.FilaVazia,
		)
		const empreendimentos = [{ id: 'e1', rotulo: 'Alto da Serra' }]
		// "todos" chega das conectadas como `null` (a URL sem o parâmetro) e das stories como `undefined`: os dois desligam
		const daC01 = (empreendimentoId?: string | null) =>
			renderToStaticMarkup(
				<VisaoGeralCorrespondente
					{...c01}
					empreendimentos={empreendimentos}
					empreendimentoId={empreendimentoId}
				/>,
			)
		expect(tela('C01', daC01())).toEqual({ tela: 'C01', ativos: 0 })
		expect(tela('C01 null', daC01(null))).toEqual({ tela: 'C01 null', ativos: 0 })
		expect(tela('C01', daC01('e1'))).toEqual({ tela: 'C01', ativos: 1 })
		expect(tela('C01 sem processo', daC01('e9'))).toEqual({ tela: 'C01 sem processo', ativos: 1 })

		const b05 = args<Parameters<typeof Interesses>[0]>(InteressesStories.Padrao)
		const daB05 = (empreendimentoId?: string | null) =>
			renderToStaticMarkup(
				<Interesses {...b05} empreendimentos={empreendimentos} empreendimentoId={empreendimentoId} />,
			)
		expect(tela('B05', daB05())).toEqual({ tela: 'B05', ativos: 0 })
		expect(tela('B05 null', daB05(null))).toEqual({ tela: 'B05 null', ativos: 0 })
		expect(tela('B05', daB05('e1'))).toEqual({ tela: 'B05', ativos: 1 })

		const a09 = args<Parameters<typeof Imoveis>[0]>(ImoveisStories.Padrao)
		const daA09 = (situacao?: 'PRE_LANCAMENTO' | null) =>
			renderToStaticMarkup(<Imoveis {...a09} situacao={situacao} />)
		expect(tela('A09', daA09())).toEqual({ tela: 'A09', ativos: 0 })
		expect(tela('A09 null', daA09(null))).toEqual({ tela: 'A09 null', ativos: 0 })
		expect(tela('A09', daA09('PRE_LANCAMENTO'))).toEqual({ tela: 'A09', ativos: 1 })

		// G02: o assunto e quem age escolhidos ligam; o tipo, em "todos", não
		const g02 = args<Parameters<typeof Notificacoes>[0]>(NotificacoesStories.Filtrada)
		expect(tela('G02', renderToStaticMarkup(<Notificacoes {...g02} />))).toEqual({ tela: 'G02', ativos: 2 })
		const semEscolha = (g02.seletores ?? []).map(s => ({
			...s,
			escolhido: '',
			rotulo: s.opcoes[0]?.rotulo ?? '',
		}))
		expect(
			tela('G02 sem escolha', renderToStaticMarkup(<Notificacoes {...g02} seletores={semEscolha} />)),
		).toEqual({
			tela: 'G02 sem escolha',
			ativos: 0,
		})

		// A12: evento, pessoa e perfil ligam; o período e a busca não
		const a12 = args<Parameters<typeof Auditoria>[0]>(AuditoriaStories.Padrao)
		const daA12 = (filtros: Partial<typeof a12.filtros>) =>
			renderToStaticMarkup(<Auditoria {...a12} filtros={{ ...a12.filtros, ...filtros }} />)
		expect(tela('A12', daA12({ periodo: '30' }))).toEqual({ tela: 'A12', ativos: 0 })
		expect(tela('A12 busca', daA12({ busca: 'Ana' }))).toEqual({ tela: 'A12 busca', ativos: 0 })
		expect(tela('A12 evento', daA12({ categoria: 'DOCUMENTOS' }))).toEqual({ tela: 'A12 evento', ativos: 1 })
		expect(
			tela('A12 os três', daA12({ categoria: 'DOCUMENTOS', pessoa: 'p9', perfil: 'CORRESPONDENTE' })),
		).toEqual({ tela: 'A12 os três', ativos: 3 })
	})
})

/**
 * 125-A, C-8: a busca da barra espera 300 ms para chegar à URL. O campo é o do `useBuscaNaUrl`; o "Limpar tudo" da
 * barra chama `busca.aoMudar('')` e o texto que ainda esperava o atraso morre com o campo. A tela roda como a conectada
 * a monta (o hook, as props que ele dá e a barra que ela devolve), com a URL sem busca e o relógio de verdade.
 */
describe('hub · "Limpar tudo" e a busca que ainda espera o atraso', () => {
	interface PropsDaBusca {
		busca: string
		aoBuscar: (texto: string) => void
		aoTrocarFiltros: (mudancas: MudancaDeFiltros) => void
	}

	async function digitarELimpar(daTela: (busca: PropsDaBusca) => ReactNode) {
		const trocar = mock((_mudancas: MudancaDeFiltros) => {})
		const montada = montarSemDom(() => {
			const busca = useBuscaNaUrl(new URLSearchParams(), trocar)
			const arvore = daTela({ busca: busca.texto, aoBuscar: busca.aoMudar, aoTrocarFiltros: trocar })
			const barra = propsDoTipo(arvore, BarraDeFiltros)
			if (!barra) throw new Error('a tela não montou a BarraDeFiltros')
			return BarraDeFiltros(barra)
		}, {})
		const campo = () => propsDoTipo(montada.arvore, Busca)

		campo()?.aoMudar?.('ana')
		expect(campo()?.valor).toBe('ana')
		clicar(porSlot(montada.arvore, 'limpar-tudo')[0])
		await esperar(450)

		const resultado = { campo: campo()?.valor, buscasNaUrl: trocar.mock.calls.filter(([m]) => m.busca) }
		montada.desmontar()
		return resultado
	}

	const vazio = { campo: '', buscasNaUrl: [] }

	it('D04 digitar e limpar em menos de 300 ms não traz a busca velha', async () => {
		const props = args<Parameters<typeof Clientes>[0]>(ClientesStories.Padrao)
		expect(await digitarELimpar(busca => Clientes({ ...props, ...busca }))).toEqual(vazio)
	})

	it('B04 digitar e limpar em menos de 300 ms não traz a busca velha', async () => {
		const props = args<Parameters<typeof ClientesDoCorretor>[0]>(ClientesDoCorretorStories.Padrao)
		expect(await digitarELimpar(busca => ClientesDoCorretor({ ...props, ...busca }))).toEqual(vazio)
	})

	it('D03 digitar e limpar em menos de 300 ms não traz a busca velha', async () => {
		const props = args<Parameters<typeof Equipe>[0]>(EquipeDoGerenteStories.Padrao)
		expect(await digitarELimpar(busca => Equipe({ ...props, ...busca }))).toEqual(vazio)
	})

	it('A07 digitar e limpar em menos de 300 ms não traz a busca velha', async () => {
		const props = args<Parameters<typeof Financiamentos>[0]>(FinanciamentosStories.Padrao)
		expect(await digitarELimpar(busca => Financiamentos({ ...props, ...busca }))).toEqual(vazio)
	})
})

/** D-2: N é o `pagina.total` (na D03, as linhas depois da busca local); M, a contagem da aba ativa; relendo, sem número. */
describe('hub · o "N de M" da barra nas listas de clientes, equipe e financiamentos', () => {
	const texto = (html: string) => html.match(/<p class="dwhub-barra-de-filtros-total">(.*?)<\/p>/)?.[1]
	const numero = (n: number, resto: string) =>
		`<strong class="dwhub-barra-de-filtros-numero">${n}</strong>${resto}`

	it('cada tela diz o total, a contagem da aba e a unidade dela', () => {
		const a03 = args<Parameters<typeof Clientes>[0]>(ClientesStories.Padrao)
		expect(texto(renderToStaticMarkup(<Clientes {...a03} total={3} />))).toBe(numero(3, ' de 342 clientes'))
		expect(texto(renderToStaticMarkup(<Clientes {...a03} total={342} />))).toBe(numero(342, ' clientes'))
		expect(texto(renderToStaticMarkup(<Clientes {...a03} total={1} abaAtiva="SEM_NEGOCIACAO" />))).toBe(
			numero(1, ' de 185 clientes'),
		)

		// na B04 a etapa recorta a lista e não a contagem: "3 de 12" é o certo
		const b04 = args<Parameters<typeof ClientesDoCorretor>[0]>(ClientesDoCorretorStories.Padrao)
		expect(
			texto(renderToStaticMarkup(<ClientesDoCorretor {...b04} total={3} abaAtiva="EM_NEGOCIACAO" />)),
		).toBe(numero(3, ' de 12 clientes'))

		const d03 = args<Parameters<typeof Equipe>[0]>(EquipeDoGerenteStories.Padrao)
		expect(texto(renderToStaticMarkup(<Equipe {...d03} total={2} />))).toBe(numero(2, ' de 14 pessoas'))
		expect(texto(renderToStaticMarkup(<Equipe {...d03} total={1} abaAtiva="DESATIVADOS" />))).toBe(
			numero(1, ' pessoa'),
		)

		const a07 = args<Parameters<typeof Financiamentos>[0]>(FinanciamentosStories.Padrao)
		expect(texto(renderToStaticMarkup(<Financiamentos {...a07} total={4} />))).toBe(
			numero(4, ' de 51 processos'),
		)
	})

	it('enquanto a lista relê (total indefinido), a barra não mostra o número', () => {
		const a03 = args<Parameters<typeof Clientes>[0]>(ClientesStories.Padrao)
		const b04 = args<Parameters<typeof ClientesDoCorretor>[0]>(ClientesDoCorretorStories.Padrao)
		const d03 = args<Parameters<typeof Equipe>[0]>(EquipeDoGerenteStories.Padrao)
		const a07 = args<Parameters<typeof Financiamentos>[0]>(FinanciamentosStories.Padrao)
		expect(texto(renderToStaticMarkup(<Clientes {...a03} total={undefined} />))).toBeUndefined()
		expect(texto(renderToStaticMarkup(<ClientesDoCorretor {...b04} total={undefined} />))).toBeUndefined()
		expect(texto(renderToStaticMarkup(<Equipe {...d03} total={undefined} />))).toBeUndefined()
		expect(texto(renderToStaticMarkup(<Financiamentos {...a07} total={undefined} />))).toBeUndefined()
	})
})

/**
 * Matriz de estados da 125-A: a leitura que falha mostra o erro de sempre com a barra acima dele, para desfazer o
 * filtro que causou a falha. Só nas telas com dimensões (D04/A03 e B04); sem leitura não há contagem.
 */
describe('hub · a leitura que falha com a barra acima do erro (D04 e B04)', () => {
	const erro = new Error('falhou')

	it('D04 · os chips do corretor e do crédito da URL ficam à vista, e a barra vem antes do erro', () => {
		const tela = renderToStaticMarkup(
			<Clientes
				navbar={{ ...NAVBAR_DO_GERENTE, ativa: 'clientes', iniciais: 'GP' }}
				erro={erro}
				abaAtiva="FINANCIAMENTO"
				busca="ana"
				corretorId="c1"
				filtroDeCredito={{ escolhido: 'AGUARDANDO_ANALISE' }}
			/>,
		)
		expect(tela).toContain('role="alert"')
		expect(tela).toContain('<span class="dwhub-filtrar-largo">Filtrar (2)</span>')
		expect(tela).toContain('aria-label="Tirar o filtro Corretor: Corretor escolhido"')
		expect(tela).toContain('aria-label="Tirar o filtro Crédito: Aguardando análise de crédito"')
		expect(tela).toContain('data-slot="limpar-tudo"')
		expect(tela.indexOf('data-slot="barra-de-filtros"')).toBeLessThan(tela.indexOf('role="alert"'))
		expect(tela).toMatch(/aria-selected="true"[^>]*data-aba="FINANCIAMENTO"/)
		expect(tela).not.toContain('dwhub-barra-de-filtros-numero')
		const falhada = Clientes({
			navbar: { ...NAVBAR_DO_GERENTE, ativa: 'clientes', iniciais: 'GP' },
			erro,
			abaAtiva: 'TODOS',
			busca: '',
		})
		expect(propsDoTipo(falhada, BarraDeFiltros)?.total?.erro).toBe(true)
	})

	it('B04 · o chip da etapa da URL fica à vista, e a barra vem antes do erro', () => {
		const tela = renderToStaticMarkup(
			<ClientesDoCorretor
				navbar={{ ...NAVBAR_DO_CORRETOR, ativa: 'clientes', iniciais: 'MS' }}
				erro={erro}
				abaAtiva="SEM_NEGOCIACAO"
				busca=""
				etapa="SEM_CONTATO"
			/>,
		)
		expect(tela).toContain('role="alert"')
		expect(tela).toContain('<span class="dwhub-filtrar-largo">Filtrar (1)</span>')
		expect(tela).toContain('aria-label="Tirar o filtro Etapa: Sem contato"')
		expect(tela.indexOf('data-slot="barra-de-filtros"')).toBeLessThan(tela.indexOf('role="alert"'))
		expect(tela).toMatch(/aria-selected="true"[^>]*data-aba="SEM_NEGOCIACAO"/)
		expect(tela).not.toContain('dwhub-barra-de-filtros-numero')
	})
})
