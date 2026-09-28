import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { pendenciasEmOrdem } from '@/lib/hub/pendencias'
import { AREAS_DO_DONO } from '../Navbar'
import { EmConstrucao, ListaDoQueFalta } from './EmConstrucao'

const navbar = { iniciais: 'GF', areas: AREAS_DO_DONO, temNotificacao: true }

/**
 * O item que o pen (DzIRS e E5xGb) cita, como dado fixo: a pendência saiu da lista quando o
 * convite foi entregue, e a story continua medindo contra o mesmo desenho.
 */
const PENDENCIA_DO_PEN = {
	id: 'convidar-usuario',
	titulo: 'Convidar usuário',
	telas: ['D03'],
	falta: 'A tela de convite (62 do mapa) e o reenvio. A API já tem ConvidarUsuario; o front só tem o aceite.',
	task: null,
}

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
		pendencia: PENDENCIA_DO_PEN,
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
