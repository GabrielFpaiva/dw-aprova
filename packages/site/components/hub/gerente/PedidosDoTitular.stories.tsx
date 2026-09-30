import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { ALERTAS_POR_EMAIL, PEDIDOS_DO_TITULAR } from '../menuDoPerfil'
import { RegistrarPedido } from './DialogosDoPedido'
import { NAVBAR_DO_GERENTE } from './navbar'
import { PedidosDoTitular } from './PedidosDoTitular'

const meta: Meta<typeof PedidosDoTitular> = {
	title: 'Hub/Admin/A15 Pedidos do titular',
	component: PedidosDoTitular,
	parameters: { layout: 'fullscreen' },
	// Ligada, abre o A15.1; aqui é só o botão da navbar existir.
	args: { aoRegistrar: () => {} },
}
export default meta

export const Padrao: StoryObj<typeof PedidosDoTitular> = {
	parameters: { fidelity: { pen: 'LlKRv', kind: 'screens' } },
	args: {
		iniciais: 'GF',
		filtroDeTipo: 'Todos os tipos',
		abertos: { valor: 7, detalhe: '2 aguardando resposta do titular' },
		vencendo: { valor: 2, detalhe: 'O mais antigo vence sexta, 25/09' },
		respondidosNoMes: { valor: 5, detalhe: '1 recusado, com motivo' },
		contagem: { TODOS: 12, ABERTOS: 7, AGUARDANDO_TITULAR: 2, RESPONDIDOS: 4, RECUSADOS: 1 },
		abaAtiva: 'TODOS',
		pedidos: [
			{
				id: '1',
				titular: 'Ana Paula Santos',
				tipo: 'COPIA',
				canal: 'WHATSAPP',
				recebidoEm: '10/09',
				prazo: '2 d',
				tomDoPrazo: 'urgente',
				estado: 'EM_ANALISE',
			},
			{
				id: '2',
				titular: 'Marcos Vieira · lead',
				tipo: 'ELIMINACAO',
				canal: 'EMAIL',
				recebidoEm: '11/09',
				prazo: 'pausado',
				tomDoPrazo: 'pausado',
				estado: 'AGUARDANDO_TITULAR',
			},
			{
				id: '3',
				titular: 'Bruna Ferraz',
				tipo: 'CORRECAO',
				canal: 'TELEFONE',
				recebidoEm: '13/09',
				prazo: '5 d',
				estado: 'IDENTIDADE_CONFIRMADA',
			},
			{
				id: '4',
				titular: 'Rafael Menezes',
				tipo: 'COMPARTILHAMENTO',
				canal: 'WHATSAPP',
				recebidoEm: '21/09',
				prazo: '13 d',
				estado: 'RECEBIDO',
			},
			{
				id: '5',
				titular: 'Juliana Prado',
				tipo: 'ELIMINACAO',
				canal: 'EMAIL',
				recebidoEm: '02/09',
				prazo: '—',
				estado: 'RECUSADO',
			},
			{
				id: '6',
				titular: 'Carlos Henrique Lima',
				tipo: 'COPIA',
				canal: 'WHATSAPP',
				recebidoEm: '01/09',
				prazo: '—',
				estado: 'RESPONDIDO',
			},
		],
	},
}

export const Registrando: StoryObj<typeof PedidosDoTitular> = {
	name: 'A15.1 Registrar pedido',
	parameters: { fidelity: { pen: 'j7t56h', kind: 'screens' } },
	args: {
		...Padrao.args,
		dialogo: (
			<RegistrarPedido
				valores={{
					titular: 'Ana Paula Santos · CPF •••.982.•••-••',
					tipo: 'COPIA',
					canal: 'WHATSAPP',
					recebidoEm: '23/09/2026',
					descricao: 'Quer uma cópia de todos os dados e documentos que a DW tem dele.',
				}}
				ajudaDoRecebimento="Quando o titular pediu. O prazo vence em 08/10/2026."
			/>
		),
	},
}

export const MenuDoPerfil: StoryObj<typeof PedidosDoTitular> = {
	name: 'G · Menu do perfil',
	parameters: { fidelity: { pen: 'cjkut', kind: 'screens' } },
	args: { ...Padrao.args, menuDoPerfil: { itens: [PEDIDOS_DO_TITULAR, ALERTAS_POR_EMAIL], aberto: true } },
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.A15} navbar={{ ...NAVBAR_DO_GERENTE, iniciais: 'GP' }} />
	),
}
