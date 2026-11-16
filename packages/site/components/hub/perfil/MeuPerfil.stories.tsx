import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ALERTAS, TIPOS_DA_G04 } from '@/lib/hub/alertas'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { PreferenciasDeAlertas } from './Alertas'
import { MeuPerfil } from './MeuPerfil'
import { Seguranca } from './Seguranca'

/** Meu perfil (task 92; layout A da task 124): sem nó no pen, fora da régua de fidelidade. */
const meta: Meta<typeof MeuPerfil> = {
	title: 'Hub/Perfil/Meu perfil',
	component: MeuPerfil,
	parameters: { layout: 'fullscreen' },
}
export default meta

const SENHA_VAZIA = { atual: '', nova: '', confirmacao: '' }
const PREFERENCIAS = (
	<PreferenciasDeAlertas
		linhas={TIPOS_DA_G04.map(tipo => ({ tipo, ...ALERTAS[tipo], ligado: tipo !== 'PROCESSO_PARADO' }))}
		frequencia="NA_HORA"
	/>
)

/** O corretor: os cinco blocos, com o CRECI e o CPF mascarado da API. */
export const Corretor: StoryObj<typeof MeuPerfil> = {
	args: {
		iniciais: 'RC',
		nome: 'Rodrigo Caldas',
		email: 'rodrigo@dwimoveisjp.com.br',
		papel: 'Corretor',
		ativo: true,
		whatsapp: '(83) 9 9912-4477',
		salvo: '83999124477',
		seguranca: <Seguranca {...SENHA_VAZIA} />,
		dadosProfissionais: { creci: 'CRECI-PB 12345-F', cpf: '***.982.247-**' },
		carteira: [
			{ rotulo: 'Leads em aberto', valor: '7' },
			{ rotulo: 'Clientes na carteira', valor: '37' },
		],
		preferencias: PREFERENCIAS,
	},
}

/** A gerente: sem dados profissionais; a carteira é o tamanho da equipe. */
export const Gerente: StoryObj<typeof MeuPerfil> = {
	args: {
		...Corretor.args,
		iniciais: 'GF',
		nome: 'Gabriela Ferreira',
		email: 'gabriela@dwimoveisjp.com.br',
		papel: 'Gerente',
		dadosProfissionais: undefined,
		carteira: [
			{ rotulo: 'Corretores ativos', valor: '8' },
			{ rotulo: 'Correspondentes ativos', valor: '3' },
		],
	},
}

/** Quem entrou antes da task 92 (ainda sem WhatsApp), e o financeiro, que não tem carteira. */
export const FinanceiroSemWhatsapp: StoryObj<typeof MeuPerfil> = {
	args: {
		...Gerente.args,
		papel: 'Financeiro',
		whatsapp: '',
		salvo: null,
		carteira: undefined,
	},
}

/** A senha atual errada: a recusa do Supabase, traduzida. A leitura da carteira que falhou fica com o traço. */
export const SenhaRecusada: StoryObj<typeof MeuPerfil> = {
	args: {
		...Corretor.args,
		seguranca: (
			<Seguranca
				atual="••••••••"
				nova="nova-senha-12"
				confirmacao="nova-senha-12"
				erro="A senha atual não confere."
			/>
		),
		carteira: [
			{ rotulo: 'Leads em aberto', valor: '—' },
			{ rotulo: 'Clientes na carteira', valor: '37' },
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela. */
export const Carregando = {
	render: () => <EstadoDaTela forma={ESQUELETO_DA_TELA.MEU_PERFIL} navbar={{ iniciais: 'RC' }} />,
}
