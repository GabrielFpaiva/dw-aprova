import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import './catalogo.css'
import { MenuDaLinha } from './MenuDaLinha'
import { Painel } from './Painel'
import { type Coluna, type LinhaDaTabela, Tabela } from './Tabela'

/**
 * 125-B: a linha com hierarquia (papéis de coluna, D-8) e o ⋯ da linha (`MenuDaLinha`). Fora da régua:
 * o nó da linha nova entra no pen pela BC-pen. Clique no ⋯ (ou Enter, ou seta para baixo nele) para
 * abrir; rolar ou redimensionar fecha.
 */
const meta: Meta<typeof MenuDaLinha> = {
	title: 'Hub/Tabela/Menu da linha',
	component: MenuDaLinha,
	parameters: { layout: 'padded' },
}
export default meta

const nada = () => {}
const colunas: Coluna[] = [
	{ rotulo: 'LEAD', papel: 'titulo' },
	{ rotulo: 'SITUAÇÃO', papel: 'estado', largura: 160 },
	{ rotulo: 'CORRETOR', papel: 'contexto', largura: 170 },
	{ rotulo: 'ESPERA', papel: 'numero', largura: 90 },
	{ rotulo: '', papel: 'acao', largura: 170 },
]

function linha(id: string, nome: string, estado: string, corretor: string, espera: string, urgente = false) {
	return {
		id,
		urgente,
		href: `/dwhub/leads/${id}`,
		celulas: [
			<>
				<a className="dwhub-celula-link" href={`/dwhub/leads/${id}`}>
					{nome}
				</a>
				<span data-slot="segunda-linha">Instagram · (11) 98877-6655 · CPF •••.482.•••-••</span>
			</>,
			estado,
			corretor,
			espera,
			<>
				<button type="button" className="dwhub-link" data-forma="botao">
					Enviar
				</button>
				<MenuDaLinha
					nome={nome}
					itens={[
						{ id: 'triar', rotulo: 'Triar', aoEscolher: nada },
						{ id: 'delegar', rotulo: 'Delegar', aoEscolher: nada },
						{ id: 'encerrar', rotulo: 'Encerrar', perigo: true, aoEscolher: nada },
					]}
				/>
			</>,
		],
	} satisfies LinhaDaTabela
}

export const NaLinha: StoryObj<typeof MenuDaLinha> = {
	render: () => (
		<Painel titulo="Fila de leads">
			<Tabela
				colunas={colunas}
				linhas={[
					linha('1', 'Patrícia Gomes', 'Novo', '—', '3 d', true),
					linha('2', 'Rafael Lima', 'Em contato', 'Ana Souza', '12 h'),
					linha('3', 'Carla Dias', 'Aguardando aceite', 'Bruno Reis', '1 d'),
				]}
			/>
		</Painel>
	),
}
