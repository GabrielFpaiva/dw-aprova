import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { ETAPA_CLIENTE, rotuloNoCabecalho } from '../etapas'
import { Cliente } from './Cliente'
import { DialogoDeAtribuirPreAnalise } from './DialogoDeAtribuirPreAnalise'
import { NAVBAR_DO_GERENTE } from './navbar'

const meta: Meta<typeof Cliente> = {
	title: 'Hub/Admin/A04 Cliente',
	component: Cliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'M6Ly8', kind: 'screens' } },
	args: {
		iniciaisUsuario: 'GF',
		cliente: {
			nome: 'Ana Paula Santos',
			iniciais: 'AS',
			dados:
				'CPF •••.482.•••-••  ·  (83) 9••••-4821  ·  Casado(a)  ·  Primeiro imóvel  ·  cliente desde 12/08/2026',
			etapa: rotuloNoCabecalho('FINANCIAMENTO', ETAPA_CLIENTE.FINANCIAMENTO),
		},
		contagem: { INTERESSES: 3, DOCUMENTOS: 7, VISITAS: 2, HISTORICO: 41 },
		abaAtiva: 'RESUMO',
		jornada: [
			{ titulo: 'Interesse recebido', detalhe: '12/08 · Reserva do Vale · T2 · 704', estado: 'feito' },
			{ titulo: 'Contato realizado', detalhe: '12/08 · Marina Souza', estado: 'feito' },
			{ titulo: 'Visita agendada', detalhe: '15/08 · visita realizada em 16/08', estado: 'feito' },
			{ titulo: 'Cliente escolheu a unidade', detalhe: '18/08 · T2 · 704 confirmada', estado: 'feito' },
			{ titulo: 'Negociação iniciada', detalhe: '18/08 · unidade bloqueada para os demais', estado: 'feito' },
			{
				titulo: 'Financiamento em andamento',
				detalhe: '23/08 · em análise · Rodrigo Caldas',
				estado: 'atual',
			},
			{ titulo: 'Contrato assinado', detalhe: '—', estado: 'futuro' },
			{ titulo: 'Imóvel entregue', detalhe: '—', estado: 'futuro' },
		],
		responsaveis: [
			{ papel: 'Corretora', nome: 'Marina Souza', iniciais: 'MS' },
			{ papel: 'Correspondente', nome: 'Rodrigo Caldas', iniciais: 'RC' },
		],
		unidade: {
			href: '/dwhub/imoveis',
			dados: [
				{ rotulo: 'Empreendimento', valor: 'Reserva do Vale' },
				{ rotulo: 'Unidade', valor: 'T2 · 704 · 7º andar' },
				{ rotulo: 'Metragem', valor: '78 m² · 3 quartos' },
				{ rotulo: 'Valor', valor: 'R$ 342.000' },
				{ rotulo: 'Situação', valor: 'Bloqueada para este cliente' },
			],
		},
	},
}

/** B16 · a mesma tela vista pelo corretor da carteira: o WhatsApp no cabeçalho, à mão em todas as abas. */
export const DoCorretor: StoryObj<typeof Cliente> = {
	args: { ...Padrao.args, doCorretor: true, telefoneParaContato: '83991234821' },
}

/** Os args do pen d2fJ5Q: sem correspondente em "Quem cuida", e a jornada sem o nome dele. */
const argsDaOrfa = {
	...Padrao.args,
	jornada: (Padrao.args?.jornada ?? []).map(p =>
		p.titulo === 'Financiamento em andamento' ? { ...p, detalhe: '23/08 · em análise' } : p,
	),
	responsaveis: [
		{ papel: 'Corretora', nome: 'Marina Souza', iniciais: 'MS' },
		{ papel: 'Correspondente', nome: '—', iniciais: '—' },
	],
	preAnaliseOrfa: {
		correspondentes: [
			{ id: 'fernanda', nome: 'Fernanda Melo', disponivel: true },
			{ id: 'rodrigo', nome: 'Rodrigo Caldas', disponivel: false },
			{ id: 'carla', nome: 'Carla Mendes', disponivel: true },
		],
		escolhido: 'fernanda',
		aoEscolher: () => {},
		aoAtribuir: () => {},
	},
}

/** B16.1 · a pré-análise sem correspondente (task 106.5, E-3b): a escolha no painel, entre o cabeçalho e as abas. */
export const PreAnaliseSemCorrespondente: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 'd2fJ5Q', kind: 'screens' } },
	args: argsDaOrfa,
}

/** B16.1 · sem correspondente ativo (sem pen): o painel diz onde resolver, em vez de pedir escolha. */
export const PreAnaliseSemNinguemParaReceber: StoryObj<typeof Cliente> = {
	args: {
		...argsDaOrfa,
		preAnaliseOrfa: { ...argsDaOrfa.preAnaliseOrfa, correspondentes: [], escolhido: null },
	},
}

/** B16.2 · a confirmação do "Atribuir" sobre o painel. */
export const AtribuirPreAnalise: StoryObj<typeof Cliente> = {
	parameters: { fidelity: { pen: 's9YuJ', kind: 'screens' } },
	args: argsDaOrfa,
	render: args => (
		<>
			<Cliente {...args} />
			<DialogoDeAtribuirPreAnalise correspondente="Fernanda Melo" cliente="Ana Paula Santos" />
		</>
	),
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A04} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
