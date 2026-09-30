import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { DialogoDoFinanceiro } from '../DialogoDoFinanceiro'
import { AREAS_DO_FINANCEIRO } from '../Navbar'
import { FilaDoFinanceiro } from './FilaDoFinanceiro'

/**
 * A fila do financeiro (task 69). Sem nó no pen: as stories ficam para a task 36 desenhar e medir, e
 * por isso não levam `parameters.fidelity`.
 */
const meta: Meta<typeof FilaDoFinanceiro> = {
	title: 'Hub/Financeiro/Fila do financeiro',
	component: FilaDoFinanceiro,
	parameters: { layout: 'fullscreen' },
}
export default meta

const agir = { aoClicar: () => {} }

export const Padrao: StoryObj<typeof FilaDoFinanceiro> = {
	args: {
		iniciais: 'FS',
		navbar: { areas: AREAS_DO_FINANCEIRO, ativa: 'financeiro' },
		contagem: {
			EM_ABERTO: 4,
			AGUARDANDO_PREFEITURA: 2,
			PREFEITURA_PAGOU: 1,
			NOTA_EMITIDA: 0,
			PAGAMENTO_EFETUADO: 1,
			ENCERRADO: 12,
		},
		abaAtiva: 'EM_ABERTO',
		vendas: [
			{
				id: '1',
				cliente: 'Ana Paula Santos',
				unidade: 'Reserva do Vale · T2 · 704',
				corretor: 'Marcos Silva',
				valor: '—',
				desde: '9 d',
				etapa: { rotulo: 'Aguardando a prefeitura', tom: 'warn' },
				acao: { rotulo: 'Registrar pagamento da prefeitura', ...agir },
			},
			{
				id: '2',
				cliente: 'Bruno Lima',
				unidade: 'Parque das Flores · A · 101',
				corretor: 'Juliana Costa',
				valor: '—',
				desde: '4 d',
				etapa: { rotulo: 'Aguardando a prefeitura', tom: 'warn' },
				acao: { rotulo: 'Registrar pagamento da prefeitura', ...agir },
			},
			{
				id: '3',
				cliente: 'Carla Dias',
				unidade: 'Reserva do Vale · T1 · 302',
				corretor: 'Marcos Silva',
				valor: '—',
				desde: '2 d',
				etapa: { rotulo: 'Prefeitura pagou', tom: 'info' },
				acao: { rotulo: 'Registrar nota emitida', ...agir },
			},
			{
				id: '4',
				cliente: 'Davi Rocha',
				unidade: 'Parque das Flores · B · 204',
				corretor: 'Juliana Costa',
				valor: 'Pago R$ 4.500',
				desde: '1 d',
				etapa: { rotulo: 'Pagamento efetuado', tom: 'info' },
				acao: { rotulo: 'Encerrar financeiro', ...agir },
			},
		],
	},
}

export const Vazia: StoryObj<typeof FilaDoFinanceiro> = {
	args: {
		...Padrao.args,
		contagem: {
			EM_ABERTO: 0,
			AGUARDANDO_PREFEITURA: 0,
			PREFEITURA_PAGOU: 0,
			NOTA_EMITIDA: 0,
			PAGAMENTO_EFETUADO: 0,
			ENCERRADO: 12,
		},
		vendas: [],
	},
}

/** O registro da nota, com o erro de validação no valor. */
export const RegistrarNota: StoryObj<typeof FilaDoFinanceiro> = {
	args: {
		...Padrao.args,
		sobreposicao: (
			<DialogoDoFinanceiro
				passo="nota"
				subtitulo="Carla Dias · Reserva do Vale · T1 · 302"
				digitado={{ data: '29/09/2026', numero: 'NFS-e 457', valor: 'R$ 0', forma: '' }}
				erroNoCampo={{ campo: 'valor', texto: 'Use reais com até dois centavos: 4.500 ou 4.500,50.' }}
			/>
		),
	},
}
