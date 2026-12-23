import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import '../catalogo.css'
import { FolhaDoEnvio } from './FolhaDoEnvio'

const meta: Meta<typeof FolhaDoEnvio> = {
	title: 'Hub/Corretor/B02 Lead novo no celular',
	component: FolhaDoEnvio,
	parameters: { layout: 'fullscreen' },
}
export default meta

type Historia = StoryObj<typeof FolhaDoEnvio>

/** A 390 px, como no pen: a régua usa o tamanho do alvo. */
export const Padrao: Historia = {
	parameters: { fidelity: { pen: 'aUQW4', kind: 'screens' } },
	args: {
		nome: 'Juliana Prado',
		procura: '2 quartos em Mangabeira',
		anuncio: 'Use seu FGTS na entrada',
		tempo: '3:12',
	},
}

/** O lead que não veio da Duda nem de anúncio: só o nome. */
export const SoONome: Historia = { args: { nome: 'Juliana Prado', tempo: '4:58' } }

export const Aceitando: Historia = { args: { ...Padrao.args, respondendo: 'aceite' } }

export const Recusando: Historia = { args: { ...Padrao.args, respondendo: 'recusa' } }

export const ComErro: Historia = {
	args: { ...Padrao.args, erro: 'Não foi possível responder ao envio agora. Tente de novo.' },
}

/** O interesse da Duda aceita mil caracteres: os dados rolam, e os dois botões ficam à vista. */
export const TextoLongo: Historia = {
	args: {
		...Padrao.args,
		nome: 'Maria Aparecida do Nascimento Cavalcanti de Albuquerque',
		procura: 'Casa com três quartos, quintal e garagem, perto da escola das crianças. '.repeat(14).trim(),
	},
}
