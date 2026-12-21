import type { TomSelo } from '@/components/hub/Selo'
import { diaRelativo } from './formatar'

/**
 * A distribuição automática dos leads (refeita em 21/12): o que o Hub lê de `GET /distribuicao` e o que o selo da barra
 * do corretor e a tabela da gerente derivam dela. Ligar e desligar não é do Hub (é a trava de lançamento, da equipe
 * técnica); o Hub pausa e volta, por `PUT /distribuicao/pausa`.
 */

export const CAMINHO_DA_DISTRIBUICAO = '/distribuicao'
export const CAMINHO_DA_PAUSA = '/distribuicao/pausa'

export type SituacaoNaDistribuicao =
	| 'RECEBENDO'
	| 'PAUSADO_POR_ELE'
	| 'PAUSADO_PELA_GERENTE'
	| 'PAUSADO_SOZINHO'
	| 'FORA_DO_HORARIO'

export type OpcaoDaPausa = 'UMA_HORA' | 'ATE_AMANHA' | 'VOLTAR'

export interface RegrasDaDistribuicao {
	prazoDoAceiteMinutos: number
	tentativas: number
	abreAs: number
	fechaAs: number
	cobrancaMinutos: number
	avisoAGerenteMinutos: number
	perdidosParaPausar: number
	semNinguemMinutos: number
}

export interface PessoaNaDistribuicao {
	id: string
	nome: string
	situacao: SituacaoNaDistribuicao
	/** Texto ISO do JSON. */
	pausadaAte: string | null
	leadsHoje: number
	tempoDeAceiteSegundos: number | null
	aguardandoAceite: boolean
}

/** O que `GET /distribuicao` devolve (`VerDistribuicaoOutputSchema`, na API). */
export interface DistribuicaoLida {
	ligada: boolean
	agora: string
	regras: RegrasDaDistribuicao
	eu: { situacao: SituacaoNaDistribuicao; pausadaAte: string | null } | null
	equipe: PessoaNaDistribuicao[]
}

/** "14h", "14h30": a hora curta de Fortaleza, como a pessoa fala. */
export function horaCurta(instante: Date): string {
	const [h, m] = new Intl.DateTimeFormat('pt-BR', {
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23',
		timeZone: 'America/Fortaleza',
	})
		.format(instante)
		.split(':')
	return `${Number(h)}h${m === '00' ? '' : m}`
}

/** "até 14h", "até amanhã, 8h", "até 24/12, 8h". */
export function ateQuando(ate: Date, agora: Date): string {
	const dia = diaRelativo(ate, agora)
	return dia === 'hoje' ? `até ${horaCurta(ate)}` : `até ${dia}, ${horaCurta(ate)}`
}

/** O selo da barra do corretor: "Recebendo leads", "Pausado até 14h". */
export function seloDaDistribuicao(
	eu: NonNullable<DistribuicaoLida['eu']>,
	agora: Date,
): { rotulo: string; tom: TomSelo } {
	if (eu.situacao === 'RECEBENDO') return { rotulo: 'Recebendo leads', tom: 'green' }
	if (eu.situacao === 'FORA_DO_HORARIO') return { rotulo: 'Fora do horário', tom: 'neutro' }
	return {
		rotulo: eu.pausadaAte ? `Pausado ${ateQuando(new Date(eu.pausadaAte), agora)}` : 'Pausado',
		tom: 'warn',
	}
}

/** A frase do menu do selo: o que está acontecendo, do ponto de vista do corretor. */
export function explicacaoDoSelo(
	eu: NonNullable<DistribuicaoLida['eu']>,
	regras: RegrasDaDistribuicao,
): string {
	switch (eu.situacao) {
		case 'RECEBENDO':
			return `Os leads chegam por aqui e você tem ${regras.prazoDoAceiteMinutos} minutos para aceitar.`
		case 'FORA_DO_HORARIO':
			return `Os leads voltam a chegar às ${regras.abreAs}h.`
		case 'PAUSADO_SOZINHO':
			return `Você saiu por não responder ${regras.perdidosParaPausar} leads seguidos. Volte quando puder atender.`
		case 'PAUSADO_PELA_GERENTE':
			return 'A gerente pausou o envio de leads para você.'
		case 'PAUSADO_POR_ELE':
			return 'Você não recebe leads novos enquanto estiver pausado.'
	}
}

/** As escolhas do menu: pausado, voltar; recebendo (ou fora do horário), pausar 1 hora ou até amanhã. */
export function opcoesDoSelo(situacao: SituacaoNaDistribuicao): { opcao: OpcaoDaPausa; rotulo: string }[] {
	if (situacao === 'RECEBENDO' || situacao === 'FORA_DO_HORARIO')
		return [
			{ opcao: 'UMA_HORA', rotulo: 'Pausar por 1 hora' },
			{ opcao: 'ATE_AMANHA', rotulo: 'Pausar até amanhã' },
		]
	return [{ opcao: 'VOLTAR', rotulo: 'Voltar a receber' }]
}

/** A situação na tabela da gerente e no filtro. */
export const SITUACAO_NA_EQUIPE: Record<SituacaoNaDistribuicao, { rotulo: string; tom: TomSelo }> = {
	RECEBENDO: { rotulo: 'Recebendo', tom: 'green' },
	PAUSADO_POR_ELE: { rotulo: 'Pausado pelo corretor', tom: 'warn' },
	PAUSADO_PELA_GERENTE: { rotulo: 'Pausado pela gerente', tom: 'warn' },
	PAUSADO_SOZINHO: { rotulo: 'Pausado sem resposta', tom: 'danger' },
	FORA_DO_HORARIO: { rotulo: 'Fora do horário', tom: 'neutro' },
}

export const pausado = (situacao: SituacaoNaDistribuicao) => situacao.startsWith('PAUSADO')

/** "1 min 20 s", "45 s"; sem aceite no período, "—". */
export function tempoDeAceite(segundos: number | null): string {
	if (segundos === null) return '—'
	if (segundos < 60) return `${segundos} s`
	const minutos = Math.floor(segundos / 60)
	const resto = segundos % 60
	return resto === 0 ? `${minutos} min` : `${minutos} min ${resto} s`
}

const semAcento = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** A busca e o filtro da tabela da gerente, na lista que já veio (a equipe cabe na tela). */
export function equipeFiltrada(
	equipe: readonly PessoaNaDistribuicao[],
	busca: string,
	situacao: SituacaoNaDistribuicao | null,
): PessoaNaDistribuicao[] {
	const texto = semAcento(busca)
	return equipe.filter(
		p => (!situacao || p.situacao === situacao) && (!texto || semAcento(p.nome).includes(texto)),
	)
}

/** O aviso da ação da gerente, que o "Desfazer" acompanha. */
export function avisoDaPausa(opcao: OpcaoDaPausa, nomes: readonly string[]): string {
	const quem = nomes.length === 1 ? nomes[0] : `${nomes.length} corretores`
	if (opcao === 'VOLTAR') return `${quem} ${nomes.length === 1 ? 'voltou' : 'voltaram'} a receber leads.`
	const quando = opcao === 'UMA_HORA' ? 'por 1 hora' : 'até amanhã'
	return `${quem} ${nomes.length === 1 ? 'pausado' : 'pausados'} ${quando}.`
}

/** As regras em vigor, em frases curtas, para a gerente ver (não edita). */
export function regrasEmTexto(regras: RegrasDaDistribuicao): { rotulo: string; valor: string }[] {
	return [
		{ rotulo: 'Prazo para aceitar', valor: `${regras.prazoDoAceiteMinutos} minutos por corretor` },
		{ rotulo: 'Tentativas', valor: `até ${regras.tentativas} corretores; depois o lead vem para você` },
		{
			rotulo: 'Horário',
			valor: `das ${regras.abreAs}h às ${regras.fechaAs}h; o lead da noite sai na abertura`,
		},
		{
			rotulo: 'Ninguém disponível',
			valor: `o lead vem para você depois de ${regras.semNinguemMinutos} minutos`,
		},
		{
			rotulo: 'Primeiro contato',
			valor: `o corretor é cobrado com ${duracao(regras.cobrancaMinutos)} e você é avisada com ${duracao(regras.avisoAGerenteMinutos)}`,
		},
		{
			rotulo: 'Pausa automática',
			valor: `quem não responde ${regras.perdidosParaPausar} leads seguidos sai até o dia seguinte`,
		},
	]
}

function duracao(minutos: number): string {
	if (minutos % 60 !== 0) return `${minutos} min`
	const horas = minutos / 60
	return `${horas} h`
}
