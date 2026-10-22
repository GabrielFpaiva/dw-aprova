import type { Meta, StoryObj } from '@storybook/react-vite'
import { Abertura } from './Abertura'

/** Paradas (`girar: false`): a página medida na régua não pode trocar no meio da captura (task 113). */
const meta: Meta<typeof Abertura> = {
	title: 'Entrada/01 · Abertura',
	component: Abertura,
	args: { aoComecar: () => {}, girar: false },
}
export default meta

export const Padrao: StoryObj<typeof Abertura> = { parameters: { fidelity: { pen: 'vHulV' } } }
export const PaginaDosDocumentos: StoryObj<typeof Abertura> = {
	args: { paginaInicial: 1 },
	parameters: { fidelity: { pen: 'bdOz1' } },
}
export const PaginaDoCorretor: StoryObj<typeof Abertura> = {
	args: { paginaInicial: 2 },
	parameters: { fidelity: { pen: 'NO70V' } },
}
export const SessaoTerminou: StoryObj<typeof Abertura> = {
	args: { aviso: 'Sua sessão terminou. Entre de novo com o seu CPF.' },
	parameters: { fidelity: { pen: 'qBToN' } },
}
/** Girando, como no aparelho: troca a cada 6 s, e o dedo na tela segura. */
export const Girando: StoryObj<typeof Abertura> = { args: { girar: true } }
