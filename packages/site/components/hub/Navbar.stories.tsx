import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Plus, UserPlus } from 'lucide-react'
import { userEvent, within } from 'storybook/test'
import { PerfilDoHubContext } from '@/lib/hub/perfil'
import { AREAS_DO_CORRETOR, Navbar } from './Navbar'
import './catalogo.css'

const meta: Meta<typeof Navbar> = {
	title: 'Hub/Corretor/Navbar no celular',
	component: Navbar,
	parameters: { layout: 'fullscreen' },
	decorators: [
		Story => (
			<PerfilDoHubContext.Provider
				value={{
					perfil: { id: 'story-corretor', nome: 'Marina Souza', papel: 'CORRETOR' },
					iniciais: 'MS',
					carregando: false,
					erro: false,
					recarregar: () => {},
				}}
			>
				<div className="dwhub-tela">
					<Story />
				</div>
			</PerfilDoHubContext.Provider>
		),
	],
}
export default meta

export const GavetaAberta: StoryObj<typeof Navbar> = {
	// Sem régua: a gaveta mudou em 06/11 (folha de baixo, ícones, conta no rodapé) e o `qzOpN` do pen ficou com o
	// desenho antigo, por decisão do Gabriel. Conferência visual pela story e pelo `e2e/storybook/celular.spec.ts`.
	args: {
		areas: AREAS_DO_CORRETOR,
		ativa: 'visao-geral',
		iniciais: 'MS',
		acao: { rotulo: 'Novo lead', icone: UserPlus, iconeNoCelular: Plus, aoClicar: () => {} },
		notificacoes: { naoLidas: 3 },
		buscaGlobal: {
			papel: 'CORRETOR',
			buscar: async () => ({
				clientes: { itens: [], temMais: false },
				negociacoes: { itens: [], temMais: false },
				processos: { itens: [], temMais: false },
			}),
		},
	},
	play: async ({ canvasElement }) => {
		const abrir = within(canvasElement).queryByRole('button', { name: 'Abrir menu' })
		if (abrir) await userEvent.click(abrir)
	},
}
