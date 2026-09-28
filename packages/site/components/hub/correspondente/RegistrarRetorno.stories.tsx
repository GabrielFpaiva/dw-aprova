import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { RegistrarRetorno } from './RegistrarRetorno'

const meta: Meta<typeof RegistrarRetorno> = {
	title: 'Hub/Correspondente/C05 Registrar retorno da Caixa',
	component: RegistrarRetorno,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof RegistrarRetorno> = {
	parameters: { fidelity: { pen: 'S8M8LB', kind: 'screens' } },
	args: {
		iniciais: 'RC',
		subtitulo: 'Ana Paula Santos · processo 2026-0841 · em análise desde 23/08',
		corretora: 'Marina Souza',
		protocolo: '2026-0841',
		tipo: 'INCONFORMIDADE',
		data: '03/09/2026',
		descricao: 'Comprovante de renda mais recente, dos últimos 90 dias. Prazo de resposta até 08/09.',
	},
}
