import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ConvidarUsuario, ReenviarConvite } from './ConviteDaEquipe'
import { ConfirmarDesativacao, DesativarCorretor } from './DesativarCorretor'
import { Equipe, type EquipeProps } from './Equipe'
import { Padrao as DoAdmin } from './Equipe.a11.stories'
import { PassarCarga } from './PassarCarga'
import { TrocarPapel } from './TrocarPapel'

const meta: Meta<typeof Equipe> = {
	title: 'Hub/Gerente/D03 Equipe',
	component: Equipe,
	parameters: { layout: 'fullscreen' },
}
export default meta

const doAdmin = DoAdmin.args as EquipeProps

const trocarPapel = { id: 'permissoes', rotulo: 'Trocar papel' }

/**
 * A A11 do admin com o que muda para o Gerente: o menu dele, o Sérgio, antes admin de imóveis, Gerente, e o
 * "Trocar papel" em toda linha ativa (task 25), entre o "Redistribuir" e o "Desativar".
 */
const args: EquipeProps = {
	...doAdmin,
	doGerente: true,
	corretores: { valor: 8, detalhe: '2 sem cliente novo há 7 dias' },
	pessoas: doAdmin.pessoas.map(p => {
		const comPapel =
			p.acoes.length > 1
				? {
						...p,
						acoes: [
							...p.acoes.slice(0, -1).filter(a => a.id !== 'permissoes'),
							trocarPapel,
							...p.acoes.slice(-1),
						],
					}
				: p
		return p.id === '5' ? { ...comPapel, perfil: 'Gerente' } : comPapel
	}),
}

export const Padrao: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'Hznv4', kind: 'screens' } },
	args,
}

/** A equipe com o contato de todo perfil (task 92), inclusive no desktop estreito. */
export const ComContato: StoryObj<typeof Equipe> = {
	args: {
		...args,
		pessoas: args.pessoas.map(p => ({ ...p, whatsapp: p.id === '6' ? null : '83977776666' })),
	},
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

/**
 * Task 118 (D-5): a Gerente que carrega carteira se comporta como o corretor — o "Redistribuir" aparece na
 * linha dela e desativar pede o destino, que é sempre um corretor ativo. Sem nó no pen.
 */
export const DesativarGerenteComCarteira: StoryObj<typeof Equipe> = {
	name: 'D03 · Desativar Gerente com carteira',
	args: {
		...args,
		pessoas: args.pessoas.map(p =>
			p.id === '5' ? { ...p, carga: '5 clientes', acoes: args.pessoas[0].acoes } : p,
		),
		sobreposicao: (
			<DesativarCorretor
				nome="Sérgio Prado"
				subtitulo="Gerente · 5 clientes na carteira"
				destinos={destinos}
				destinoId="2"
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

/** O convite é só nome, e-mail e perfil: o corretor informa CRECI, WhatsApp e CPF ao aceitar (06/10). */
const CONVITE_DE_CORRETOR = {
	nome: 'Ana Souza',
	email: 'ana.souza@dwimoveisjp.com.br',
	papel: 'CORRETOR',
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

/** D03.5: "Reenviar convite" da linha do Paulo, que ainda não aceitou. */
export const Reenviar: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'NqphL', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: <ReenviarConvite nome="Paulo Nunes" email="paulo.nunes@dwimoveisjp.com.br" />,
	},
}

/** D03.6 (task 25): "Trocar papel" na linha do Sérgio, com o Financeiro escolhido. */
export const TrocarOPapel: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'ifutS', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: (
			<TrocarPapel
				nome="Sérgio Prado"
				subtitulo="Gerente · sergio.prado@dwaprova.com.br"
				papelAtual="GERENTE"
				papel="FINANCEIRO"
			/>
		),
	},
}

/** Corretor com carteira: o diálogo abre, diz que a carteira passa antes, e o botão fica desligado. Sem nó no pen. */
export const TrocarOPapelComCarteira: StoryObj<typeof Equipe> = {
	name: 'D03 · Trocar papel de quem tem carteira',
	args: {
		...args,
		sobreposicao: (
			<TrocarPapel
				nome="Diego Barros"
				subtitulo="Corretor · diego.barros@dwaprova.com.br"
				papelAtual="CORRETOR"
				papel="CORRETOR"
				bloqueio='Diego Barros tem 27 clientes na carteira. Passe a carteira pelo "Redistribuir" da linha antes de trocar o papel.'
			/>
		),
	},
}

/** D03.7 (task 26): "Redistribuir" na linha da Marina passa a carteira inteira, e ela fica na equipe. */
export const PassarACarteira: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'OdCdp', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: (
			<PassarCarga
				nome="Marina Souza"
				subtitulo="Corretora · 32 clientes na carteira"
				destinos={destinos}
				destinoId="2"
			/>
		),
	},
}

/** D03.8 (task 26): do Rodrigo vão todos os processos abertos. */
export const PassarOsProcessos: StoryObj<typeof Equipe> = {
	parameters: { fidelity: { pen: 'ywAkd', kind: 'screens' } },
	args: {
		...args,
		sobreposicao: (
			<PassarCarga
				doCorrespondente
				nome="Rodrigo Caldas"
				subtitulo="Correspondente · 23 processos abertos"
				destinos={[
					{ valor: '4', rotulo: 'Fernanda Melo' },
					{ valor: '9', rotulo: 'Beatriz Melo' },
				]}
				destinoId="4"
			/>
		),
	},
}
