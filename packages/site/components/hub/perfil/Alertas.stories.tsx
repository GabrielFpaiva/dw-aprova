import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ALERTAS, TIPOS_DA_G04 } from '@/lib/hub/alertas'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { Alertas } from './Alertas'

const meta: Meta<typeof Alertas> = {
	title: 'Hub/Perfil/G04 Alertas por e-mail',
	component: Alertas,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Os desligados do pen: processo parado e cliente sem contato. */
const DESLIGADOS = new Set(['PROCESSO_PARADO', 'CLIENTE_SEM_CONTATO'])

export const Padrao: StoryObj<typeof Alertas> = {
	parameters: { fidelity: { pen: 'ANxCt', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		linhas: TIPOS_DA_G04.map(tipo => ({ tipo, ...ALERTAS[tipo], ligado: !DESLIGADOS.has(tipo) })),
		frequencia: 'NA_HORA',
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => <EstadoDaTela forma={ESQUELETO_DA_TELA.G04} navbar={{ iniciais: 'GP' }} />,
}
