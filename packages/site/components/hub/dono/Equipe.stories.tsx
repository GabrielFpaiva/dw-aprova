import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ConvidarUsuario, ReenviarConvite } from './ConviteDaEquipe'
import { DesativarCorretor } from './DesativarCorretor'
import { Equipe, type EquipeProps } from './Equipe'
import { Padrao as DoAdmin } from './Equipe.a11.stories'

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

/** 62 do mapa: "Convidar usuário" da navbar. O pen não desenha este diálogo, então não há medida. */
export const Convidar: StoryObj<typeof Equipe> = {
	args: {
		...args,
		sobreposicao: (
			<ConvidarUsuario
				valores={{ nome: 'Ana Souza', email: 'ana.souza@dwimoveisjp.com.br', papel: 'CORRETOR' }}
			/>
		),
	},
}

/** O e-mail já tem convite esperando: a saída é o reenvio, na linha da pessoa. */
export const ConviteRecusado: StoryObj<typeof Equipe> = {
	args: {
		...args,
		sobreposicao: (
			<ConvidarUsuario
				valores={{ nome: 'Ana Souza', email: 'ana.souza@dwimoveisjp.com.br', papel: 'CORRETOR' }}
				erro='Este e-mail já tem convite esperando. Use "Reenviar convite" na linha dele.'
			/>
		),
	},
}

/** "Reenviar convite" da linha de quem ainda não aceitou. */
export const Reenviar: StoryObj<typeof Equipe> = {
	args: {
		...args,
		sobreposicao: <ReenviarConvite nome="Rafael Lima" email="rafael.lima@dwimoveisjp.com.br" />,
	},
}
