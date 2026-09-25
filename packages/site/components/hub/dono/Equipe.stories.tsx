import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { Equipe, type EquipeProps } from '../admin/Equipe'
import { Padrao as DoAdmin } from '../admin/Equipe.stories'
import { DesativarCorretor } from './DesativarCorretor'

const meta: Meta<typeof Equipe> = {
	title: 'Hub/Dono/D03 Equipe',
	component: Equipe,
	parameters: { layout: 'fullscreen' },
}
export default meta

const doAdmin = DoAdmin.args as EquipeProps

/** A A11 do admin com o que muda para o Dono: o menu dele e o Sérgio, antes admin de imóveis, Dono. */
const args: EquipeProps = {
	...doAdmin,
	doDono: true,
	corretores: { valor: 8, detalhe: '2 sem cliente novo há 7 dias' },
	pessoas: doAdmin.pessoas.map(p => (p.id === '5' ? { ...p, perfil: 'Dono' } : p)),
}

export const Padrao: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'Hznv4', kind: 'screens' } },
	args,
}

const destinos = [
	{ valor: '7', rotulo: 'Camila Rocha' },
	{ valor: '2', rotulo: 'Diego Barros' },
]

const dialogo = (erro?: string) => (
	<DesativarCorretor
		nome="Marina Souza"
		subtitulo="Corretora · 32 clientes na carteira"
		destinos={destinos}
		destinoId="2"
		erro={erro}
	/>
)

/** D03.1: desativar a Marina pede quem recebe a carteira. */
export const DesativarComCarteira: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'xjBPH', kind: 'screens' } },
	args: { ...args, sobreposicao: dialogo() },
}

/** D03.2: a API recusou o destino (`DESTINO_INVALIDO`) — o Diego saiu enquanto o diálogo estava aberto. */
export const DestinoRecusado: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'MPaej', kind: 'screens' } },
	args: { ...args, sobreposicao: dialogo('Diego Barros não é mais corretor ativo. Escolha outro corretor.') },
}
