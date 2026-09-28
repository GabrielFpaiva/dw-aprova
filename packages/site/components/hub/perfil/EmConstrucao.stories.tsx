import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { pendenciaPorId, pendenciasEmOrdem } from '@/lib/hub/pendencias'
import { AREAS_DO_DONO } from '../Navbar'
import { EmConstrucao, ListaDoQueFalta } from './EmConstrucao'

const navbar = { iniciais: 'GF', areas: AREAS_DO_DONO, temNotificacao: true }

const meta: Meta<typeof EmConstrucao> = {
	title: 'Hub/Perfil/G06 Ainda não implementado',
	component: EmConstrucao,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Producao: StoryObj<typeof EmConstrucao> = {
	parameters: { fidelity: { pen: 'DzIRS', kind: 'screens' } },
	args: {
		navbar,
		pendencia: pendenciaPorId('convidar-usuario'),
		idPedido: 'convidar-usuario',
		producao: true,
	},
}

export const PreviaSemTask: StoryObj<typeof EmConstrucao> = {
	parameters: { fidelity: { pen: 'E5xGb', kind: 'screens' } },
	args: { ...Producao.args, producao: false },
}

/** Review Focus 1: id que não existe não quebra a tela. */
export const IdDesconhecido: StoryObj<typeof EmConstrucao> = {
	args: { ...Producao.args, pendencia: null, idPedido: 'xyz', producao: false },
}

/** O pen desenha 5 linhas (3 sem task e 2 com); o cabeçalho conta a lista inteira. */
export const Lista: StoryObj<typeof ListaDoQueFalta> = {
	render: () => {
		const todas = pendenciasEmOrdem()
		const semTask = todas.filter(p => p.task === null)
		const comTask = todas.filter(p => p.task !== null)
		return (
			<ListaDoQueFalta
				navbar={navbar}
				itens={[...semTask.slice(0, 3), ...comTask.slice(0, 2)]}
				total={todas.length}
				semTask={semTask.length}
			/>
		)
	},
	parameters: { fidelity: { pen: 'wJTBY', kind: 'screens' } },
}
