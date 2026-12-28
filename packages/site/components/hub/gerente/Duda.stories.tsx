import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { mesesDoSeletor } from '@/lib/hub/desempenho'
import type { DudaLida } from '@/lib/hub/duda'
import { DialogoDeDesligar, Duda, type DudaProps } from './Duda'

const meta: Meta<typeof Duda> = {
	title: 'Hub/Gerente/Aba Duda',
	component: Duda,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Quarta, 16/12/2026, 12h em Fortaleza: o dia do esboço aprovado (task 130.5). Sem nó no pen. */
const AGORA = new Date('2026-12-16T12:00:00-03:00')
const MIN = 60_000
const espera = (nome: string, motivo: string, minutos: number, username: string | null = null) => ({
	id: nome,
	nome,
	username,
	motivo,
	desde: new Date(AGORA.getTime() - minutos * MIN).toISOString(),
})

const dados: DudaLida = {
	agora: AGORA.toISOString(),
	mes: '2026-12',
	ligada: true,
	ligadaNoServidor: true,
	conversas: 142,
	primeiraRespostaSegundos: 41,
	foraDoHorario: 63,
	viraramLead: 58,
	porHora: [3, 1, 1, 0, 0, 1, 2, 4, 6, 8, 9, 8, 10, 9, 7, 7, 7, 8, 9, 10, 11, 9, 7, 5],
	desfechos: {
		VIROU_LEAD: 58,
		SO_OLHANDO: 38,
		SEM_INTERESSE: 12,
		COM_A_EQUIPE: 15,
		CONVERSANDO: 9,
		PAROU_DE_RESPONDER: 10,
	},
	esperando: [
		espera('Nivaldo Costa', 'Quis negociar o valor da entrada', 180, 'nivaldo.costa'),
		espera('Aline Duarte', 'Pediu para falar com uma pessoa', 120, 'alineduarte_'),
		espera('Rogério Matias', 'Perguntou de um imóvel usado', 60, 'rogerio.matias'),
		espera('Cláudia Freire', 'Não quis passar o WhatsApp', 35, 'claudiafreire'),
		espera('@edson.r', 'Pediu para falar com uma pessoa', 11, 'edson.r'),
	],
}

const cheia: DudaProps = {
	iniciais: 'JA',
	dados,
	agora: AGORA,
	mes: { id: '2026-12', rotulo: 'dezembro de 2026' },
	meses: mesesDoSeletor('2026-12').slice(1),
}

export const Cheia: StoryObj<typeof Duda> = { args: cheia }

export const Vazia: StoryObj<typeof Duda> = {
	args: {
		...cheia,
		dados: {
			...dados,
			conversas: 0,
			primeiraRespostaSegundos: null,
			foraDoHorario: 0,
			viraramLead: 0,
			porHora: Array(24).fill(0),
			desfechos: {
				VIROU_LEAD: 0,
				SO_OLHANDO: 0,
				SEM_INTERESSE: 0,
				COM_A_EQUIPE: 0,
				CONVERSANDO: 0,
				PAROU_DE_RESPONDER: 0,
			},
			esperando: [],
		},
	},
}

export const Desligada: StoryObj<typeof Duda> = { args: { ...cheia, dados: { ...dados, ligada: false } } }

export const DesligadaNoServidor: StoryObj<typeof Duda> = {
	args: { ...cheia, dados: { ...dados, ligadaNoServidor: false } },
}

export const Desligando: StoryObj<typeof Duda> = {
	args: { ...cheia, sobreposicao: <DialogoDeDesligar aoCancelar={() => {}} aoDesligar={() => {}} /> },
}

export const NomesLongos: StoryObj<typeof Duda> = {
	args: {
		...cheia,
		dados: {
			...dados,
			esperando: [
				espera(
					'Maria Aparecida do Nascimento Albuquerque Cavalcanti',
					'Quis saber se o apartamento de dois quartos em Mangabeira aceita FGTS de duas pessoas que ainda não são casadas no papel',
					60 * 24 * 12,
					'maria.aparecida.albuquerque.cav',
				),
				...dados.esperando.slice(1),
			],
		},
	},
}
