import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { mesesDoSeletor } from '@/lib/hub/desempenho'
import { Desempenho, type DesempenhoProps } from './Desempenho'
import { DialogoDeMeta } from './DialogoDeMeta'

const meta: Meta<typeof Desempenho> = {
	title: 'Hub/Gerente/Metas e desempenho',
	component: Desempenho,
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Sem nó no pen (task 73): sem `fidelity`. Dado fixo, setembro de 2026. */
const args: DesempenhoProps = {
	iniciais: 'GP',
	mes: { id: '2026-09', rotulo: 'setembro de 2026' },
	meses: mesesDoSeletor('2026-09'),
	vendas: { valor: '7', detalhe: 'meta da equipe: 13 vendas' },
	vgv: { valor: 'R$ 1.290.000,50', detalhe: 'somado dos contratos assinados' },
	comissao: { valor: 'R$ 58.525,03', detalhe: 'gravada na assinatura · 1 sem percentual' },
	podeDefinirMeta: true,
	corretores: [
		{
			id: '1',
			nome: 'Marina Souza',
			ativo: true,
			progresso: '4 de 4 · 100%',
			metaBatida: true,
			temMeta: true,
			vgv: 'R$ 690.000',
			comissao: 'R$ 34.500',
		},
		{
			id: '2',
			nome: 'Diego Barros',
			ativo: true,
			progresso: '2 de 6 · 33%',
			metaBatida: false,
			temMeta: true,
			vgv: 'R$ 335.000,50',
			comissao: 'R$ 9.025,03 · 1 sem percentual',
		},
		{
			id: '3',
			nome: 'Camila Rocha',
			ativo: true,
			progresso: '0 · sem meta',
			metaBatida: false,
			temMeta: false,
			vgv: 'R$ 0',
			comissao: 'R$ 0',
		},
		{
			id: '4',
			nome: 'Rafael Lima',
			ativo: false,
			progresso: '1 · sem meta',
			metaBatida: false,
			temMeta: false,
			vgv: 'R$ 265.000',
			comissao: 'R$ 15.000',
		},
		{
			id: '5',
			nome: 'Paulo Nunes',
			ativo: false,
			progresso: '0 de 3 · 0%',
			metaBatida: false,
			temMeta: true,
			vgv: 'R$ 0',
			comissao: 'R$ 0',
		},
	],
}

export const Padrao: StoryObj<typeof Desempenho> = { args }

/** Mês que já acabou: a meta não muda mais, e a ação some das linhas. */
export const MesEncerrado: StoryObj<typeof Desempenho> = {
	args: { ...args, mes: { id: '2026-08', rotulo: 'agosto de 2026' }, podeDefinirMeta: false },
}

export const DefinindoMeta: StoryObj<typeof Desempenho> = {
	args: {
		...args,
		sobreposicao: <DialogoDeMeta corretor="Diego Barros" mes="setembro de 2026" texto="8" atual={6} />,
	},
}

export const MetaRecusada: StoryObj<typeof Desempenho> = {
	args: {
		...args,
		sobreposicao: (
			<DialogoDeMeta
				corretor="Diego Barros"
				mes="setembro de 2026"
				texto="8"
				atual={6}
				erro="Este mês já acabou, e a meta dele não muda mais."
			/>
		),
	},
}
