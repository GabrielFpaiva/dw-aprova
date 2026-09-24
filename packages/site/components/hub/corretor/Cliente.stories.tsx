import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Cliente } from '../admin/Cliente'
import { Padrao as A04 } from '../admin/Cliente.stories'

/** A A04 vista pelo corretor: navbar dele, sem trocar corretor nem correspondente (é do Dono). */
const meta: Meta<typeof Cliente> = {
	title: 'Hub/Corretor/B16 Cliente',
	component: Cliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const B16Cliente: StoryObj<typeof Cliente> = {
	name: 'B16 · Cliente (detalhe)',
	parameters: { fidelity: { pen: 'RAxNU', kind: 'screens' } },
	args: { ...A04.args, iniciaisUsuario: 'MS', doCorretor: true },
}
