import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { NAVBAR_DO_CORRETOR } from '../corretor/conectadas/navbar'
import { NAVBAR_DO_GERENTE } from '../gerente/navbar'
import { DialogoDeContato } from './DialogoDeContato'
import { type FollowUpNaLista, FollowUps } from './FollowUps'

/**
 * Follow-up mensal (task 71). Sem `parameters.fidelity`: o pen não desenha a tela (vai para a lista da
 * task 36); ela segue a A02.
 */
const meta: Meta<typeof FollowUps> = {
	title: 'Hub/Follow-up mensal',
	component: FollowUps,
	parameters: { layout: 'fullscreen' },
}
export default meta

const LINHAS: FollowUpNaLista[] = [
	{
		id: 'f1',
		cliente: 'Jéssica Oliveira',
		href: '/dwhub/clientes/c1',
		whatsapp: '83999124477',
		motivo: { rotulo: 'Crédito recusado', tom: 'danger' },
		condicao: null,
		proximoContato: '27/10/2026',
		situacao: { rotulo: 'Atrasado', tom: 'danger' },
		contatos: 1,
		corretor: 'Camila Rocha',
	},
	{
		id: 'f2',
		cliente: 'Thiago Souza',
		href: null,
		whatsapp: '83988776655',
		motivo: { rotulo: 'Crédito condicionado', tom: 'warn' },
		condicao: 'Entrada mínima de R$ 20 mil',
		proximoContato: '30/10/2026',
		situacao: { rotulo: 'Hoje', tom: 'warn' },
		contatos: 0,
		corretor: 'Diego Barros',
	},
	{
		id: 'f3',
		cliente: 'Ana Paula Santos',
		href: '/dwhub/clientes/c3',
		whatsapp: null,
		motivo: { rotulo: 'Desistiu pela parcela', tom: 'neutro' },
		condicao: null,
		proximoContato: '18/11/2026',
		situacao: { rotulo: 'Agendado', tom: 'info' },
		contatos: 2,
		corretor: 'Gerente',
	},
]

type Story = StoryObj<typeof FollowUps>

export const DoCorretor: Story = {
	args: {
		navbar: { ...NAVBAR_DO_CORRETOR, ativa: 'leads', iniciais: 'CR' },
		doGerente: false,
		contagem: { total: 3, hoje: 1, atrasados: 1 },
		followUps: LINHAS,
		aoRegistrar: () => {},
	},
}

export const DoGerente: Story = {
	args: {
		...DoCorretor.args,
		navbar: { ...NAVBAR_DO_GERENTE, ativa: 'leads', iniciais: 'GP' },
		doGerente: true,
	},
}

export const Vazio: Story = {
	args: { ...DoCorretor.args, contagem: { total: 0, hoje: 0, atrasados: 0 }, followUps: [] },
}

export const RegistrarContato: Story = {
	render: args => (
		<>
			<FollowUps {...args} />
			<DialogoDeContato subtitulo="Thiago Souza · Crédito condicionado" desfecho="PROXIMO" />
		</>
	),
	args: DoCorretor.args,
}
