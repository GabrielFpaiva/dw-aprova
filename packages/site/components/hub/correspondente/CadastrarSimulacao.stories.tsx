import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { CadastrarSimulacao } from './CadastrarSimulacao'

const meta: Meta<typeof CadastrarSimulacao> = {
	title: 'Hub/Correspondente/C04 Cadastrar simulação',
	component: CadastrarSimulacao,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof CadastrarSimulacao> = {
	parameters: { fidelity: { pen: 'YjEGi', kind: 'screens' } },
	args: {
		iniciais: 'RC',
		subtitulo: 'Ana Paula Santos · Reserva do Vale · T2 · 704 · processo 2026-0841',
		valores: {
			valorUnidade: 'R$ 342.000',
			rendaConsiderada: 'R$ 6.400',
			entrada: 'R$ 42.000',
			subsidio: 'R$ 18.500',
			fgts: 'R$ 21.300',
			valorFinanciado: 'R$ 260.200',
			prazoMeses: '360 meses',
			parcelaEstimada: 'R$ 1.847',
		},
		anteriores: [
			{ id: '1', data: '20/08/2026', detalhe: 'Parcela R$ 1.847 · prazo 360 meses', vigente: true },
			{ id: '2', data: '14/08/2026', detalhe: 'Parcela R$ 2.104 · prazo 300 meses', vigente: false },
		],
	},
}
