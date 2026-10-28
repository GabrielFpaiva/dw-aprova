import type { Meta, StoryObj } from '@storybook/react-vite'
import type { ItemDaVitrine } from '../api/tipos'
import type { Aviso } from '../lib/avisos'
import { Explorar, type SinoDoExplorar } from './Explorar'
import predio from './fotos-de-exemplo/predio.jpg'

const item = (nome: string, bairro: string, metragem: number, fotos = [predio]): ItemDaVitrine => ({
	id: nome,
	nome,
	bairro,
	cidade: 'João Pessoa',
	uf: 'PB',
	fotos,
	quartos: { de: 2, ate: 2 },
	metragem: { de: metragem, ate: metragem },
})

/** Os três do pen e mais quinze, para a contagem "18 imóveis" sair da lista, como no app. */
const VITRINE: ItemDaVitrine[] = [
	item('Residencial Jardim Sul', 'Mangabeira', 45),
	item('Recanto Verde', 'Geisel', 46),
	item('Alto do Mangueiral', 'Mangabeira', 42),
	...Array.from({ length: 15 }, (_, i) => item(`Residencial ${i + 4}`, 'Bancários', 48)),
]

/**
 * O sino (task 112): os avisos do pen (`K24kbd`), um de cada tipo do push de visita, com o texto que a API manda
 * (`EnviarLembreteDeVisita`) e a hora contada do meio-dia de 22/10. Os dois primeiros são novos.
 */
const AGORA = new Date(2026, 9, 22, 12, 0).getTime()
const aviso = (tipo: string, titulo: string, corpo: string, chegouEm: number, lido: boolean): Aviso => ({
	id: `v1|${tipo}|${titulo}|${corpo}`,
	titulo,
	corpo,
	tipo,
	chegouEm,
	achadoEm: chegouEm,
	lido,
})
const AVISOS: Aviso[] = [
	aviso('LEMBRETE_2H', 'Sua visita é daqui a pouco', 'Hoje, 22/10, 14:00.', AGORA - 5 * 60_000, false),
	aviso(
		'LEMBRETE_24H',
		'Sua visita é amanhã',
		'Amanhã, 22/10, 14:00. Até lá!',
		new Date(2026, 9, 21, 14, 0).getTime(),
		false,
	),
	aviso(
		'AVISO_ALTERACAO',
		'Sua visita mudou de horário',
		'Agora é 22/10, 14:00.',
		new Date(2026, 9, 20, 16, 0).getTime(),
		true,
	),
	aviso(
		'CONFIRMACAO',
		'Visita marcada',
		'Sua visita ficou para 22/10, 10:00.',
		new Date(2026, 9, 19, 11, 0).getTime(),
		true,
	),
	aviso(
		'AVISO_CANCELAMENTO',
		'Sua visita foi cancelada',
		'Fale com seu corretor para remarcar.',
		new Date(2026, 9, 18, 9, 0).getTime(),
		true,
	),
]
const sino = (s: Partial<SinoDoExplorar>): SinoDoExplorar => ({
	avisos: [],
	aberto: false,
	agora: AGORA,
	aoAlternar: () => {},
	aoFechar: () => {},
	aoVerAviso: () => {},
	...s,
})

const meta: Meta<typeof Explorar> = {
	title: 'Explorar/13 · Explorar',
	component: Explorar,
	args: { itens: VITRINE, busca: '', aoBuscar: () => {}, faixa: null, aoAbrir: () => {}, aoIrPara: () => {} },
	/** A barra de status do quadro é pintada com o topo, como no pen. */
	parameters: { fundoDaBarraDeStatus: 'bg-green-soft' },
}
export default meta

export const Padrao: StoryObj<typeof Explorar> = { parameters: { fidelity: { pen: 'm4I76' } } }
export const ComAviso: StoryObj<typeof Explorar> = {
	args: { faixa: 'IDENTIDADE_EM_BREVE' },
	parameters: { fidelity: { pen: 'b5q7L' } },
}
/** Com a Didit ligada, o explorar aberto pela seta das telas 04 (ruling do coordenador, 20/10). */
export const ConfirmeAIdentidade: StoryObj<typeof Explorar> = {
	args: { faixa: 'CONFIRME_A_IDENTIDADE', aoAgirNaFaixa: () => {} },
	parameters: { fidelity: { pen: 'pTiTg' } },
}
export const ContinueAPreAprovacao: StoryObj<typeof Explorar> = {
	args: { faixa: 'CONTINUE_A_PREAPROVACAO', aoAgirNaFaixa: () => {} },
	parameters: { fidelity: { pen: 't29Pre' } },
}
export const EmAnalise: StoryObj<typeof Explorar> = {
	args: { faixa: 'EM_ANALISE' },
	parameters: { fidelity: { pen: 'c3IGs' } },
}
export const Recusada: StoryObj<typeof Explorar> = {
	args: { faixa: 'RECUSADA', aoAgirNaFaixa: () => {} },
	parameters: { fidelity: { pen: 'hD8oM' } },
}
/** Task 119 (D-2): sem nome ou WhatsApp; ainda sem desenho no pen. */
export const CompleteOsDados: StoryObj<typeof Explorar> = {
	args: { faixa: 'COMPLETE_OS_DADOS', aoAgirNaFaixa: () => {} },
}
/** Duas novas: o sino tocando, com o número (`A1COVF`). */
export const ComNotificacao: StoryObj<typeof Explorar> = {
	args: { sino: sino({ avisos: AVISOS }) },
	parameters: { fidelity: { pen: 'A1COVF' } },
}
/** O painel aberto: a nova com a marca verde, a lida sem (`K24kbd`). */
export const NotificacoesAbertas: StoryObj<typeof Explorar> = {
	args: { sino: sino({ avisos: AVISOS, aberto: true }) },
	parameters: { fidelity: { pen: 'K24kbd' } },
}
export const NotificacoesAbertasSemNenhuma: StoryObj<typeof Explorar> = {
	args: { sino: sino({ aberto: true }) },
	parameters: { fidelity: { pen: 'imFw7' } },
}
/** Mais de 9 novas: "9+". */
export const MuitasNotificacoes: StoryObj<typeof Explorar> = {
	args: {
		sino: sino({
			avisos: Array.from({ length: 12 }, (_, i) => ({
				...(AVISOS[0] as Aviso),
				id: `a${i}`,
				chegouEm: AGORA - i * 60_000,
			})),
		}),
	},
}
export const BuscaSemResultado: StoryObj<typeof Explorar> = { args: { busca: 'Cabo Branco' } }
export const VitrineVazia: StoryObj<typeof Explorar> = { args: { itens: [] } }
export const Carregando: StoryObj<typeof Explorar> = { args: { itens: undefined } }
/** Sem foto e com uma foto que não abre: o bloco `ph-warm` no lugar, nunca o quadro em branco. */
export const SemFoto: StoryObj<typeof Explorar> = {
	args: {
		itens: [
			{ ...item('Sem foto', 'Geisel', 46, []), quartos: null, metragem: null },
			item('Foto quebrada', 'Mangabeira', 45, ['https://exemplo.invalido/foto.jpg']),
		],
	},
}
