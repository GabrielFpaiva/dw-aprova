import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { ESQUELETO_DA_TELA } from '@/lib/hub/esqueleto'
import { EstadoDaTela } from '../EstadoDaTela'
import { NAVBAR_DO_CORRESPONDENTE } from './conectadas/navbar'
import { RegistrarRetorno } from './RegistrarRetorno'

const meta: Meta<typeof RegistrarRetorno> = {
	title: 'Hub/Correspondente/C05 Registrar retorno da Caixa',
	component: RegistrarRetorno,
	parameters: { layout: 'fullscreen' },
}
export default meta

export const Padrao: StoryObj<typeof RegistrarRetorno> = {
	parameters: { fidelity: { pen: 'S8M8LB', kind: 'screens' } },
	args: {
		iniciais: 'RC',
		subtitulo: 'Ana Paula Santos · processo 2026-0841 · em análise desde 23/08',
		corretor: 'Marina Souza',
		protocolo: '2026-0841',
		tipo: 'INCONFORMIDADE',
		data: '03/09/2026',
		descricao: 'Comprovante de renda mais recente, dos últimos 90 dias. Prazo de resposta até 08/09.',
	},
}

/** Correção do corretor em aberto: "Em conformidade" desligada, com o motivo embaixo. */
export const CorrecaoComOCorretor: StoryObj<typeof RegistrarRetorno> = {
	args: {
		...Padrao.args,
		subtitulo: 'Ana Paula Santos · processo 2026-0841 · não conforme desde 01/09',
		conformidadeBloqueada:
			'A correção pedida ao corretor ainda está em aberto: registre a conformidade depois que ele marcar "Corrigido".',
	},
}

/** A leitura a caminho: o esqueleto com a forma desta tela (supertask de 29/09, A7). */
export const Carregando = {
	render: () => (
		<EstadoDaTela forma={ESQUELETO_DA_TELA.C05} navbar={{ ...NAVBAR_DO_CORRESPONDENTE, iniciais: 'RC' }} />
	),
}

/**
 * A mesma tela com o movimento ligado (supertask de 29/09, A8): a entrada do corpo, as linhas em
 * cascata e o diálogo. Fora da régua — ela mede as stories paradas —, e com o movimento reduzido do
 * sistema vale só o fade.
 */
export const ComMovimento: StoryObj<typeof RegistrarRetorno> = {
	args: Padrao.args,
	parameters: { movimento: true },
}
