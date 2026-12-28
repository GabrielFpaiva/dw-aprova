import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import { mesesDoSeletor } from '@/lib/hub/desempenho'
import { opcoesDeCampanha, rotuloDoPeriodo, type TrafegoLido, trafegoNaTela } from '@/lib/hub/trafego'
import { Trafego, type TrafegoProps } from './Trafego'

const meta: Meta<typeof Trafego> = {
	title: 'Hub/Gerente/Tráfego',
	component: Trafego,
	excludeStories: ['imagem'],
	parameters: { layout: 'fullscreen' },
}
export default meta

/** Quarta, 16/12/2026, 12h em Fortaleza: o dia do esboço aprovado (task 130.6). Sem nó no pen. */
const AGORA = new Date('2026-12-16T12:00:00-03:00')

/** Uma miniatura sem rede. */
export const imagem = (cor: string) =>
	`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="64"><rect width="96" height="64" fill="${cor}"/><path d="M12 64V34l22-16 22 16v30zm52 0V26h20v38z" fill="#fff" opacity=".7"/></svg>`)}`

/** [investido em centavos, contatos, leads, visitas, contratos] */
function numeros(
	investido: number | null,
	contatos: number,
	leads: number,
	visitas: number,
	contratos: number,
) {
	const por = (n: number) => (investido === null || n === 0 ? null : Math.round(investido / n))
	return {
		investido,
		contatos,
		leads,
		visitas,
		contratos,
		custoPorLead: por(leads),
		custoPorVisita: por(visitas),
		custoPorContrato: por(contratos),
	}
}

const FGTS = '[IA] [DW] [FORM] Use seu FGTS na entrada - 16/12/2026'
const TOUR = '[IA] [DW] [DIRECT] Tour do apartamento em Mangabeira - 16/12/2026'
const ALUGUEL = '[IA] [DW] Saia do aluguel - 16/12/2026'
const PAGINA = [4, 5, 4, 6, 3, 2, 5, 6, 5, 4, 6, 3, 3, 5, 6, 5]
const DUDA = [2, 3, 3, 4, 2, 1, 4, 5, 4, 3, 5, 3, 2, 5, 6, 6]

const LIDO: TrafegoLido = {
	agora: AGORA.toISOString(),
	mes: '2026-12',
	lidaEm: '2026-12-16T11:00:00-03:00',
	noAr: 3,
	total: numeros(248_000, 214, 130, 41, 6),
	campanhas: [
		{ id: '900001', nome: FGTS, noAr: true, imagem: imagem('#1b7f8c'), ...numeros(112_000, 108, 66, 21, 4) },
		{ id: '900002', nome: TOUR, noAr: true, imagem: imagem('#7b8794'), ...numeros(86_000, 71, 42, 15, 2) },
		{ id: '900003', nome: ALUGUEL, noAr: true, imagem: null, ...numeros(50_000, 35, 22, 5, 0) },
	],
	porDia: PAGINA.map((pagina, i) => ({
		dia: `2026-12-${String(i + 1).padStart(2, '0')}`,
		duda: DUDA[i] ?? 0,
		pagina,
	})),
	opcoes: [
		{ id: '900001', nome: FGTS },
		{ id: '900002', nome: TOUR },
		{ id: '900003', nome: ALUGUEL },
	],
}

const tela = (lido: TrafegoLido, mudancas: Partial<TrafegoProps> = {}): TrafegoProps => ({
	iniciais: 'JA',
	mes: { id: lido.mes, rotulo: rotuloDoPeriodo(lido.mes, AGORA) },
	meses: mesesDoSeletor('2026-12').slice(1),
	campanha: { escolhida: null, opcoes: opcoesDeCampanha(lido.opcoes) },
	dados: trafegoNaTela(lido, AGORA),
	...mudancas,
})

type Story = StoryObj<typeof Trafego>

const celular: Partial<Story> = {
	parameters: {
		viewport: { options: { celular: { name: 'Celular', styles: { width: '390px', height: '844px' } } } },
	},
	globals: { viewport: { value: 'celular' } },
}

export const Cheia: Story = { args: tela(LIDO) }
export const Celular: Story = { ...celular, args: tela(LIDO) }

/** Antes da primeira leitura da Meta: só o que o Hub já sabe. */
export const SemMeta: Story = {
	args: tela({
		...LIDO,
		lidaEm: null,
		noAr: 0,
		total: numeros(null, 214, 130, 41, 6),
		campanhas: [
			{ id: 'NAO_IDENTIFICADA', nome: '', noAr: false, imagem: null, ...numeros(null, 214, 130, 41, 6) },
		],
		opcoes: [{ id: 'NAO_IDENTIFICADA', nome: '' }],
	}),
}

export const DadoVelho: Story = { args: tela({ ...LIDO, lidaEm: '2026-12-15T14:00:00-03:00' }) }

export const MesVazio: Story = {
	args: tela({
		...LIDO,
		noAr: 0,
		total: numeros(0, 0, 0, 0, 0),
		campanhas: [],
		opcoes: [],
		porDia: LIDO.porDia.map(d => ({ ...d, duda: 0, pagina: 0 })),
	}),
}
