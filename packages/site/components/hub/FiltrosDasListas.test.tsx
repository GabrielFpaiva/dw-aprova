import { describe, expect, it } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { VisaoGeral as VisaoGeralCorrespondente } from './correspondente/VisaoGeral'
import * as VisaoGeralCorrespondenteStories from './correspondente/VisaoGeral.stories'
import { ClientesDoCorretor } from './corretor/Clientes'
import * as ClientesDoCorretorStories from './corretor/Clientes.stories'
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
import { Financiamentos } from './gerente/Financiamentos'
import * as FinanciamentosStories from './gerente/Financiamentos.stories'
import { Imoveis } from './gerente/Imoveis'
import * as ImoveisStories from './gerente/Imoveis.stories'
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

	it('B04 · a etapa escolhida, e o vazio dela', () => {
		const props = args<Parameters<typeof ClientesDoCorretor>[0]>(ClientesDoCorretorStories.Padrao)
		const html = renderToStaticMarkup(<ClientesDoCorretor {...props} etapa="DOCUMENTOS" clientes={[]} />)
		expect(html).toContain('aria-label="Filtrar por etapa: Documentos"')
		expect(html).toContain('Nenhum cliente na etapa &quot;Documentos&quot;.')
		expect(renderToStaticMarkup(<ClientesDoCorretor {...props} />)).toContain('Todas as etapas')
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
		expect(html).toContain('aria-label="Filtrar por empreendimento: Alto da Serra"')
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
		expect(doCorretor).toContain('aria-label="Filtrar por corretor: Marina Souza"')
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
	})

	it('A09 · a situação escolhida, e o vazio dela', () => {
		const props = args<Parameters<typeof Imoveis>[0]>(ImoveisStories.Padrao)
		const html = renderToStaticMarkup(<Imoveis {...props} situacao="PRE_LANCAMENTO" empreendimentos={[]} />)
		expect(html).toContain('aria-label="Filtrar por situação: Pré-lançamento"')
		expect(html).toContain('Nenhum empreendimento em &quot;Pré-lançamento&quot;.')
	})

	/** Task 93: a A10 (unidades) saiu; a busca do estoque agora é a do corretor, pelo nome do empreendimento. */
	it('B10 · a busca pelo nome do empreendimento, com o vazio dela', () => {
		const props = args<Parameters<typeof ImoveisDoCorretor>[0]>(ImoveisDoCorretorStories.Padrao)
		const html = renderToStaticMarkup(<ImoveisDoCorretor {...props} busca="Zz" empreendimentos={[]} />)
		expect(html).toContain('placeholder="Buscar empreendimento"')
		expect(html).toContain('Nenhum empreendimento com esse nome.')
	})

	it('A11 · o perfil do seletor é o da aba, e a busca volta com o vazio dela', () => {
		const props = args<Parameters<typeof Equipe>[0]>(EquipeStories.Padrao)
		const html = renderToStaticMarkup(
			<Equipe {...props} abaAtiva="CORRESPONDENTES" busca="zé" pessoas={[]} />,
		)
		expect(html).toContain('aria-label="Filtrar por perfil: Correspondentes"')
		expect(html).toContain('placeholder="Buscar pessoa"')
		expect(html).toContain('Ninguém da equipe com esse nome ou e-mail.')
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
		expect(html).toContain('aria-label="Filtrar por pessoa: Pessoa sem evento no período"')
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
			expect(html).toContain('aria-label="Filtrar por empreendimento: Empreendimento sem processo aberto"')
		})

		it('B05 · empreendimento sem interesse nesta lista', () => {
			const props = args<Parameters<typeof Interesses>[0]>(InteressesStories.Padrao)
			const html = renderToStaticMarkup(
				<Interesses {...props} empreendimentos={[]} empreendimentoId="e1" interesses={[]} />,
			)
			expect(html).toContain(
				'aria-label="Filtrar por empreendimento: Empreendimento sem interesse nesta lista"',
			)
		})

		it('A03 · corretor sem cliente', () => {
			const props = args<Parameters<typeof Clientes>[0]>(ClientesStories.Padrao)
			const html = renderToStaticMarkup(<Clientes {...props} corretores={[]} corretorId="c1" clientes={[]} />)
			expect(html).toContain('aria-label="Filtrar por corretor: Corretor sem cliente"')
		})
	})

	it('G02 · o assunto e quem age escolhidos, e o vazio deles', () => {
		const props = args<Parameters<typeof Notificacoes>[0]>(NotificacoesStories.Filtrada)
		const html = renderToStaticMarkup(<Notificacoes {...props} itens={[]} />)
		expect(html).toContain('aria-label="Filtrar por assunto: Documentos"')
		expect(html).toContain('Nenhuma notificação não lida em &quot;Documentos&quot; para o correspondente.')
	})
})
