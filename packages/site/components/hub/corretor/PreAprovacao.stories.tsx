import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import type { PreAprovacaoLida } from '@/lib/hub/preAprovacao'
import { Cliente } from '../gerente/Cliente'
import { Padrao as A04 } from '../gerente/Cliente.stories'
import { PreAprovacao, type PreAprovacaoProps } from './PreAprovacao'

/** A B16 com o bloco "Pré-aprovação do app" (task 29, frente 4): o corretor revisa (`y2F4k`), o Gerente libera (`RhGrt`). */
const meta: Meta<typeof Cliente> = {
	title: 'Hub/Corretor/B16 Pré-aprovação do app',
	component: Cliente,
	parameters: { layout: 'fullscreen' },
}
export default meta

const dia = (d: number) => new Date(2026, 9, d, 12)
const doc = (
	id: string,
	tipo: string,
	p: Partial<PreAprovacaoLida['documentos'][number]> = {},
): PreAprovacaoLida['documentos'][number] => ({
	id,
	tipo,
	situacao: 'AGUARDANDO_REVISAO',
	nomeArquivo: `${id}.pdf`,
	enviadoEm: dia(18),
	motivoDevolucao: null,
	conferidoPeloCorretorEm: null,
	...p,
})

/** A leva do desenho: identidade, dois contracheques (o anterior devolvido) e o comprovante. */
export const EM_ANALISE: PreAprovacaoLida = {
	clienteId: 'c1',
	nome: 'Ana Paula Santos',
	estado: 'EM_ANALISE',
	documentos: [
		doc('rg', 'RG_CPF'),
		doc('cc1', 'CONTRACHEQUE', { enviadoEm: dia(18) }),
		doc('cc2', 'CONTRACHEQUE', {
			enviadoEm: new Date(2026, 9, 17, 12),
			situacao: 'DEVOLVIDO',
			motivoDevolucao: 'A foto ficou cortada',
		}),
		doc('cr', 'COMPROVANTE_RESIDENCIA'),
	],
	devolvidos: [],
	recusa: null,
	enviadaEm: dia(18),
	podeRevisar: true,
	podeRecusar: true,
	podeLiberar: false,
	semCorretor: false,
	leadId: null,
}

const ACOES: Omit<PreAprovacaoProps, 'leitura'> = {
	aoVer: () => {},
	aoConferir: () => {},
	aoDevolver: () => {},
	aoRecusar: () => {},
	aoLiberar: () => {},
}

export const RECUSADA: PreAprovacaoLida = {
	...EM_ANALISE,
	estado: 'RECUSADA',
	recusa: {
		em: dia(18),
		motivo: 'a renda informada não cobre a parcela do menor imóvel. A corretora vai conversar com o cliente.',
	},
	podeRevisar: false,
	podeRecusar: false,
	podeLiberar: true,
}

export const B16PreAprovacao: StoryObj<typeof Cliente> = {
	name: 'B16 · Cliente com pré-aprovação do app',
	parameters: { fidelity: { pen: 'y2F4k', kind: 'screens' } },
	args: {
		...A04.args,
		iniciaisUsuario: 'MS',
		doCorretor: true,
		esperaPreAprovacao: true,
		preAprovacao: <PreAprovacao leitura={EM_ANALISE} {...ACOES} />,
	},
}

/** O cliente sem corretor (J1): o Gerente vê o bloco sem as ações de revisão e atribui um corretor. Sem nó no pen. */
export const B16SemCorretor: StoryObj<typeof Cliente> = {
	name: 'B16 · Pré-aprovação sem corretor (Gerente)',
	args: {
		...A04.args,
		doGerente: true,
		esperaPreAprovacao: true,
		preAprovacao: (
			<PreAprovacao
				leitura={{ ...EM_ANALISE, semCorretor: true, podeRevisar: false }}
				{...ACOES}
				aoAtribuirCorretor={() => {}}
			/>
		),
	},
}

export const B16Recusada: StoryObj<typeof Cliente> = {
	name: 'B16 · Pré-aprovação recusada (Gerente)',
	parameters: { fidelity: { pen: 'RhGrt', kind: 'screens' } },
	args: {
		...A04.args,
		doGerente: true,
		esperaPreAprovacao: true,
		preAprovacao: <PreAprovacao leitura={RECUSADA} {...ACOES} />,
	},
}
