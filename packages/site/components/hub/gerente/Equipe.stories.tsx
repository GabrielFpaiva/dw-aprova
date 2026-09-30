import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ConvidarUsuario, ReenviarConvite } from './ConviteDaEquipe'
import { ConfirmarDesativacao, DesativarCorretor } from './DesativarCorretor'
import { Equipe, type EquipeProps } from './Equipe'
import { Padrao as DoAdmin } from './Equipe.a11.stories'

const meta: Meta<typeof Equipe> = {
	title: 'Hub/Gerente/D03 Equipe',
	component: Equipe,
	parameters: { layout: 'fullscreen' },
}
export default meta

const doAdmin = DoAdmin.args as EquipeProps

/** A A11 do admin com o que muda para o Gerente: o menu dele e o Sérgio, antes admin de imóveis, Gerente. */
const args: EquipeProps = {
	...doAdmin,
	doGerente: true,
	corretores: { valor: 8, detalhe: '2 sem cliente novo há 7 dias' },
	pessoas: doAdmin.pessoas.map(p => (p.id === '5' ? { ...p, perfil: 'Gerente' } : p)),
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

/**
 * Anexo B, item 43: o correspondente com processo aberto também pede destino — os processos vão a
 * outro correspondente ativo. Sem nó no pen: a casca e o campo são os do D03.1.
 */
export const DesativarCorrespondenteComProcessos: StoryObj<typeof Equipe> = {
	name: 'D03 · Desativar correspondente com processos',
	args: {
		...args,
		sobreposicao: (
			<DesativarCorretor
				doCorrespondente
				nome="Rodrigo Caldas"
				subtitulo="Correspondente · 23 processos abertos"
				destinos={[
					{ valor: '8', rotulo: 'André Luz' },
					{ valor: '9', rotulo: 'Beatriz Melo' },
				]}
				destinoId=""
			/>
		),
	},
}

/** Anexo B, item 43: quem não tem nada a passar adiante sai com uma confirmação, não em um clique. */
export const ConfirmarDesativacaoSemCarga: StoryObj<typeof Equipe> = {
	name: 'D03 · Confirmar desativação',
	args: {
		...args,
		sobreposicao: (
			<ConfirmarDesativacao nome="Paulo Nunes" subtitulo="Corretor · paulo.nunes@dwaprova.com.br" />
		),
	},
}

export const ConfirmarDesativacaoRecusada: StoryObj<typeof Equipe> = {
	name: 'D03 · Confirmar desativação (recusada)',
	args: {
		...args,
		sobreposicao: (
			<ConfirmarDesativacao
				nome="Sérgio Prado"
				subtitulo="Gerente · sergio.prado@dwaprova.com.br"
				erro="Este é o último Gerente ativo. Convide outro Gerente antes de desativá-lo."
			/>
		),
	},
}

/**
 * O convite de corretor pede CRECI, WhatsApp e CPF (task 64). O pen da D03.3 e da D03.4 ainda não
 * desenha os três campos: as duas stories medidas ficam com eles a mais até o desenho chegar (task 36).
 */
const CONVITE_DE_CORRETOR = {
	nome: 'Ana Souza',
	email: 'ana.souza@dwimoveisjp.com.br',
	papel: 'CORRETOR',
	creci: 'CRECI-PB 12345-F',
	whatsapp: '(83) 9 9912-4477',
	cpf: '529.982.247-25',
}

/** D03.3 (62 do mapa): "Convidar usuário" da navbar. */
export const Convidar: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'bMO7v', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: <ConvidarUsuario valores={CONVITE_DE_CORRETOR} />,
	},
}

/** D03.4: o e-mail já tem convite esperando; a saída é o reenvio, na linha da pessoa. */
export const ConviteRecusado: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'bQnOe', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: (
			<ConvidarUsuario
				valores={CONVITE_DE_CORRETOR}
				erro='Este e-mail já tem convite esperando. Use "Reenviar convite" na linha dele.'
			/>
		),
	},
}

/** Task 64, sem desenho no pen: o CPF digitado não confere, e o convite não sai. */
export const ConviteDeCorretorComCpfInvalido: StoryObj<typeof Equipe> = {
	args: {
		...args,
		sobreposicao: <ConvidarUsuario valores={{ ...CONVITE_DE_CORRETOR, cpf: '529.982.247-26' }} />,
	},
}

/** D03.5: "Reenviar convite" da linha do Paulo, que ainda não aceitou. */
export const Reenviar: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'NqphL', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: <ReenviarConvite nome="Paulo Nunes" email="paulo.nunes@dwimoveisjp.com.br" />,
	},
}
