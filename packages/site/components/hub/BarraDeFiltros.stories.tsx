import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ListChecks, Megaphone, UserRound, Wallet } from 'lucide-react'
import { useState } from 'react'
import { userEvent } from 'storybook/test'
import { filtrosLigados } from '@/lib/hub/barraDeFiltros'
import type { MudancaDeFiltros } from '@/lib/hub/filtrosNaUrl'
import type { OrdemDosLeads } from '@/lib/hub/ordemDosLeads'
import { Abas } from './Abas'
import { BarraDeFiltros, type DimensaoDoFiltro } from './BarraDeFiltros'
import { Botao } from './Botao'
import './catalogo.css'

/** As dimensões da A02 (triagem, atribuição, origem e crédito; D-16), com dado fixo. */
const DIMENSOES: DimensaoDoFiltro[] = [
	{
		chave: 'triagem',
		nome: 'Triagem',
		icone: ListChecks,
		opcoes: [
			{ id: 'NAO_TRIADO', rotulo: 'Não triado' },
			{ id: 'PENDENTE', rotulo: 'Pendente' },
			{ id: 'TRIADO', rotulo: 'Triado' },
		],
		escolhido: null,
		todos: 'Todas as triagens',
	},
	{
		chave: 'atribuicao',
		nome: 'Atribuição',
		icone: UserRound,
		opcoes: [
			{ id: 'SEM_CORRETOR', rotulo: 'Sem corretor' },
			{ id: 'COM_CORRETOR', rotulo: 'Com corretor' },
		],
		escolhido: null,
		todos: 'Todas as atribuições',
	},
	{
		chave: 'origem',
		nome: 'Origem',
		icone: Megaphone,
		opcoes: [
			{ id: 'INSTAGRAM', rotulo: 'Instagram' },
			{ id: 'SITE', rotulo: 'Site' },
			{ id: 'INDICACAO', rotulo: 'Indicação' },
		],
		escolhido: null,
		todos: 'Todas as origens',
	},
	{
		chave: 'credito',
		nome: 'Crédito',
		icone: Wallet,
		opcoes: [
			{ id: 'BLOQUEADO', rotulo: 'Bloqueado' },
			{ id: 'EM_ANALISE', rotulo: 'Em análise' },
		],
		escolhido: null,
		todos: 'Todos os créditos',
	},
]

const ABAS = [
	{ id: 'TODOS', rotulo: 'Todos', contagem: 34 },
	{ id: 'NOVO', rotulo: 'Novo', contagem: 8 },
	{ id: 'CONTATO_PENDENTE', rotulo: 'Contato pendente', contagem: 12 },
	{ id: 'CONTATO_REALIZADO', rotulo: 'Contato realizado', contagem: 7 },
	{ id: 'EM_AVALIACAO', rotulo: 'Em avaliação', contagem: 4 },
	{ id: 'RECUPERADO', rotulo: 'Recuperado', contagem: 3 },
]

interface BarraDaStoryProps {
	/** Os filtros ligados ao abrir, como viriam da URL. */
	inicial?: Record<string, string>
	busca?: string
	/** O "Selecionar" do lote da A02 (#376): texto no desktop, só o ícone no celular. */
	comSelecionar?: boolean
}

/**
 * A barra com o estado na própria story, no lugar da URL: tirar um chip, limpar e escolher no painel mudam o que
 * se vê, para a prova de clique (A2c). O total cai com cada filtro, como a lista relida cairia.
 */
function BarraDaStory({ inicial = {}, busca: buscaInicial = '', comSelecionar }: BarraDaStoryProps) {
	const [escolhidos, setEscolhidos] = useState<Record<string, string | null>>(inicial)
	const [busca, setBusca] = useState(buscaInicial)
	const [aba, setAba] = useState('TODOS')
	const [ordem, setOrdem] = useState<OrdemDosLeads>('RECENTES')
	const dimensoes = DIMENSOES.map(d => ({ ...d, escolhido: escolhidos[d.chave] ?? null }))
	const ligados = filtrosLigados(dimensoes).length + (busca.trim() ? 1 : 0)

	const aoTrocar = (mudancas: MudancaDeFiltros) => {
		const { busca: novaBusca, ...filtros } = mudancas
		setEscolhidos(atual => {
			const novo = { ...atual }
			for (const [chave, valor] of Object.entries(filtros)) novo[chave] = valor ?? null
			return novo
		})
		if ('busca' in mudancas) setBusca(novaBusca ?? '')
	}

	return (
		<div className="dwhub-tela">
			<BarraDeFiltros
				abas={<Abas abas={ABAS} ativa={aba} aoTrocar={setAba} />}
				dimensoes={dimensoes}
				aoTrocar={aoTrocar}
				busca={{ placeholder: 'Buscar por nome ou CPF', valor: busca, aoMudar: setBusca }}
				total={{ total: Math.max(0, 34 - 11 * ligados), daAba: 34, unidade: ['lead', 'leads'] }}
				ordem={{ ordem, aoTrocar: setOrdem }}
				extra={
					comSelecionar ? (
						<Botao variante="secundario" icone={ListChecks}>
							<span className="dwhub-texto-so-icone-no-celular">Selecionar</span>
						</Botao>
					) : undefined
				}
			/>
		</div>
	)
}

const meta: Meta<typeof BarraDaStory> = {
	title: 'Hub/Barra de filtros',
	component: BarraDaStory,
	parameters: { layout: 'fullscreen' },
}
export default meta

type Story = StoryObj<typeof BarraDaStory>

/** Abre o `FolhaDeFiltros` pelo botão: painel ancorado no desktop, folha de baixo abaixo de 900 px. */
const abrirOsFiltros: Story['play'] = async ({ canvasElement }) => {
	const botao = canvasElement.querySelector<HTMLElement>('[data-slot="filtrar"]')
	if (botao) await userEvent.click(botao)
}

/** Sem filtro: "Filtrar" sem número, sem chips, sem "Limpar tudo"; o total é o da aba. Fora da régua (Z3haB sem alvo). */
export const SemFiltro: Story = {}

/** O desenho do Z3haB: "Filtrar (2)", os chips de Origem e Atribuição, o "Limpar tudo" e "12 de 34 leads". */
export const DoisFiltrosEBusca: Story = {
	args: { inicial: { origem: 'INSTAGRAM', atribuicao: 'SEM_CORRETOR' }, busca: 'ana' },
}

/** O painel aberto sob o "Filtrar (2)" (desktop): as dimensões e as opções à vista, a escolhida marcada. */
export const PainelAberto: Story = {
	args: { inicial: { origem: 'INSTAGRAM', atribuicao: 'SEM_CORRETOR' } },
	play: abrirOsFiltros,
}

/**
 * A folha aberta, para ver a 390 px (a e2e da A2c põe a janela nessa largura; a story não fixa a largura): a linha
 * "busca + Filtros (2) + Selecionar", os chips que rolam de lado, e a folha de baixo com "Ver N leads" no pé.
 */
export const CelularComAFolhaAberta: Story = {
	args: { inicial: { origem: 'INSTAGRAM', atribuicao: 'SEM_CORRETOR' }, comSelecionar: true },
	play: abrirOsFiltros,
}
