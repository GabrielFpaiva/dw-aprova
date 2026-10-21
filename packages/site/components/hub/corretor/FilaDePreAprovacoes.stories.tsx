import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { FilaDePreAprovacoes } from './FilaDePreAprovacoes'

/** A fila "Pré-aprovações" (task 29, frente 4; `UDoEj`): os clientes do app em análise, a linha leva à ficha. */
const meta: Meta<typeof FilaDePreAprovacoes> = {
	title: 'Hub/Corretor/Pré-aprovações',
	component: FilaDePreAprovacoes,
	parameters: { layout: 'fullscreen' },
}
export default meta

const linha = (id: string, iniciais: string, titulo: string, dia: number, aguardando: number) => ({
	id,
	iniciais,
	titulo,
	quando: `enviada em ${dia}/10`,
	selo: { tom: 'info' as const, rotulo: `${aguardando} aguardando` },
	href: `/dwhub/clientes/${id}`,
})

export const Padrao: StoryObj<typeof FilaDePreAprovacoes> = {
	parameters: { fidelity: { pen: 'UDoEj', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		papel: 'CORRETOR',
		// o verde "Novo lead" do pen; na story, não abre nada
		aoNovoLead: () => {},
		linhas: [
			linha('c1', 'AS', 'Ana Paula Santos', 18, 3),
			linha('c2', 'CL', 'Carlos Henrique Lima', 18, 2),
			linha('c3', 'JO', 'Jéssica Oliveira', 17, 1),
		],
	},
}

/** O Gerente vê todas, e o cliente do app sem corretor pede a atribuição (J1). Sem nó no pen. */
export const DoGerente: StoryObj<typeof FilaDePreAprovacoes> = {
	args: {
		iniciais: 'RG',
		papel: 'GERENTE',
		linhas: [
			linha('c1', 'AS', 'Ana Paula Santos', 18, 3),
			{
				...linha('c4', 'BT', 'Bruno Teixeira', 19, 0),
				selo: { tom: 'warn', rotulo: 'Atribuir corretor' },
			},
		],
	},
}

export const Vazia: StoryObj<typeof FilaDePreAprovacoes> = {
	args: { iniciais: 'MS', papel: 'CORRETOR', aoNovoLead: () => {}, linhas: [] },
}
