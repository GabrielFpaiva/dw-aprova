import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { acaoNovoLead, NAVBAR_DO_CORRETOR } from './conectadas/navbar'
import { DialogoDeNovoLead } from './DialogoDeNovoLead'
import { VisaoGeralCorretor, type VisaoGeralCorretorProps } from './VisaoGeral'

const meta: Meta<typeof VisaoGeralCorretor> = {
	title: 'Hub/Corretor/B01 Visão geral',
	component: VisaoGeralCorretor,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof VisaoGeralCorretor> = {
	parameters: { fidelity: { pen: 'xaHtp', kind: 'screens' } },
	args: {
		iniciais: 'MS',
		// o verde "Novo lead" do pen (M8sWBf); na story, não abre nada
		aoNovoLead: () => {},
		saudacao: 'Bom dia, Marina',
		periodo: '30',
		clientes: { valor: 32, detalhe: '5 entraram nos últimos 30 dias' },
		negociacoes: { valor: 12, detalhe: '3 aguardando o banco' },
		precisaDeVoce: { valor: 6, detalhe: '2 vencendo o prazo hoje' },
		fila: [
			{
				id: '1',
				iniciais: 'AS',
				cliente: 'Ana Paula Santos',
				detalhe: 'Lead sem contato desde a captura · Reserva do Vale',
				quando: 'há 2 dias',
				selo: { tom: 'danger', rotulo: 'Contato pendente' },
				href: '/dwhub/leads',
			},
			{
				id: '2',
				iniciais: 'CL',
				cliente: 'Carlos Henrique Lima',
				detalhe: 'Interesse em T2 · 704 · aguardando seu retorno',
				quando: 'há 5 h',
				selo: { tom: 'warn', rotulo: 'Interesse novo' },
				href: '/dwhub/interesses',
			},
			{
				id: '3',
				iniciais: 'JO',
				cliente: 'Jéssica Oliveira',
				detalhe: 'Documento devolvido · comprovante ilegível',
				quando: 'há 1 dia',
				selo: { tom: 'danger', rotulo: 'Corrigir documento' },
				href: '/dwhub/clientes',
			},
			{
				id: '4',
				iniciais: 'RM',
				cliente: 'Rafael Menezes',
				detalhe: 'Visita confirmada para amanhã às 15 h · Vista Norte',
				quando: 'amanhã',
				selo: { tom: 'info', rotulo: 'Visita agendada' },
				href: '/dwhub/interesses',
			},
			{
				id: '5',
				iniciais: 'TS',
				cliente: 'Thiago Souza',
				detalhe: 'Cliente escolheu a unidade · pronto para iniciar',
				quando: 'há 20 min',
				selo: { tom: 'green', rotulo: 'Pode avançar' },
				href: '/dwhub/negociacoes/nova',
			},
			{
				id: '6',
				iniciais: 'LP',
				cliente: 'Letícia Prado',
				detalhe: 'Visita a confirmar · Reserva do Vale · T2 · 1104',
				quando: 'há 4 h',
				selo: { tom: 'warn', rotulo: 'Confirmar visita' },
				href: '/dwhub/interesses',
			},
		],
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela
			forma={ESQUELETO_DA_TELA.B01}
			navbar={{ ...NAVBAR_DO_CORRETOR, iniciais: 'MS', acao: acaoNovoLead(() => {}) }}
		/>
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof VisaoGeralCorretor> = {
	args: Padrao.args,
	parameters: { movimento: true },
}

const LEAD = {
	nome: 'Marcos Vieira',
	cpf: '529.982.247-25',
	telefone: '(83) 9 9876-5432',
	email: '',
	consentimento: true,
	origem: '',
	observacao: '',
}

/**
 * O diálogo do "Novo lead" (task 18) sobre a B01. Sem nó no pen: o pen desenha só o botão da navbar,
 * e o diálogo segue os outros do Hub até o desenho chegar. Fora da régua por isso.
 */
export const NovoLead = {
	render: () => (
		<>
			<VisaoGeralCorretor {...(Padrao.args as VisaoGeralCorretorProps)} />
			<DialogoDeNovoLead valores={LEAD} erros={{}} />
		</>
	),
}

/** Enviado: os campos ficam só de leitura, o botão gira e o diálogo não fecha até a resposta. */
export const NovoLeadEnviando = {
	render: () => (
		<>
			<VisaoGeralCorretor {...(Padrao.args as VisaoGeralCorretorProps)} />
			<DialogoDeNovoLead valores={LEAD} erros={{}} enviando />
		</>
	),
}

/** O que a tela recusa antes de enviar, com as mensagens da B14. */
export const NovoLeadInvalido = {
	render: () => (
		<>
			<VisaoGeralCorretor {...(Padrao.args as VisaoGeralCorretorProps)} />
			<DialogoDeNovoLead
				valores={{
					nome: '',
					cpf: '529.982.247-2',
					telefone: '9876-5432',
					email: 'marcos@gmail',
					consentimento: false,
					origem: '',
					observacao: '',
				}}
				erros={{
					nome: 'Informe o nome completo.',
					cpf: 'CPF incompleto. Confira os 11 dígitos.',
					telefone: 'Telefone incompleto. Inclua o DDD.',
					email: 'Falta o domínio depois do @.',
					consentimento: 'Confirme que o cliente autorizou a consulta de crédito.',
				}}
			/>
		</>
	),
}

/** O CPF já é cliente da carteira: o erro no campo e o caminho para o cliente, sem repetir o cadastro. */
export const NovoLeadCpfDaCarteira = {
	render: () => (
		<>
			<VisaoGeralCorretor {...(Padrao.args as VisaoGeralCorretorProps)} />
			<DialogoDeNovoLead
				valores={LEAD}
				erros={{ cpf: 'Esse CPF já é cliente da sua carteira.' }}
				aoAbrirExistente={() => {}}
			/>
		</>
	),
}

/** O CPF é de outra carteira (ou de ninguém): a mesma frase da B14, sem dado nenhum do cliente. */
export const NovoLeadCpfDeOutraCarteira = {
	render: () => (
		<>
			<VisaoGeralCorretor {...(Padrao.args as VisaoGeralCorretorProps)} />
			<DialogoDeNovoLead
				valores={LEAD}
				erros={{ cpf: 'CPF já cadastrado fora da sua carteira. Fale com o Gerente.' }}
			/>
		</>
	),
}
