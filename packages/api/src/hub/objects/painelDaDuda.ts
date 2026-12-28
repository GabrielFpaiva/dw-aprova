/**
 * O que a aba Duda e a coluna dela na esteira contam (task 130.5, spec `2026-12-28-task-130-5-aba-duda-design.md`). Sem
 * banco: recebe os fatos de cada conversa do Direct em que a Duda respondeu, e o relógio.
 */
import type { EstadoConversa } from '@atendimento/enums'
import type { Mes } from '@meta/objects'

/** Sem escrever por este tempo, a pessoa parou de responder. É também a janela da Meta para a Duda poder escrever. */
export const SILENCIO_MS = 24 * 60 * 60_000
/** O horário da equipe em Fortaleza: das 8h, inclusive, às 18h, exclusive. */
export const ABRE_AS = 8
export const FECHA_AS = 18
/** As respostas da barra: renda, FGTS, carteira, restrição, nome e WhatsApp. */
export const RESPOSTAS_DA_QUALIFICACAO = 6
/** Fortaleza é -03:00 o ano inteiro (ver `Mes`). */
const FUSO_MS = 3 * 60 * 60_000

export const DESFECHOS_DA_CONVERSA = [
	'VIROU_LEAD',
	'SO_OLHANDO',
	'SEM_INTERESSE',
	'COM_A_EQUIPE',
	'CONVERSANDO',
	'PAROU_DE_RESPONDER',
] as const
export type DesfechoDaConversa = (typeof DESFECHOS_DA_CONVERSA)[number]

export interface ConversaDaDuda {
	id: string
	/** O que a pessoa disse. */
	nome: string | null
	perfilNome: string | null
	perfilUsername: string | null
	estado: `${EstadoConversa}`
	temLead: boolean
	/** Quantas das seis a pessoa já deu. */
	respostas: number
	temTelefone: boolean
	anuncio: string | null
	/** A mensagem que abriu a rodada da primeira resposta; nula se a guarda de 12 meses já a apagou. */
	chamouEm: Date | null
	/** Nula: a Meta recusou o único envio da Duda, e a conversa só está aqui porque espera a equipe. */
	respondeuEm: Date | null
	ultimaDaPessoaEm: Date
	chamadoEm: Date | null
	chamadoMotivo: string | null
}

export interface QuemEspera {
	id: string
	nome: string
	/** O @, para achar a pessoa na caixa do Direct. */
	username: string | null
	motivo: string
	desde: Date
}

export interface PainelDaDuda {
	conversas: number
	/** A mediana, em segundos; nula sem conversa no mês. */
	primeiraRespostaSegundos: number | null
	foraDoHorario: number
	viraramLead: number
	/** Quantas chamaram em cada hora de Fortaleza, da 0h às 23h. */
	porHora: number[]
	desfechos: Record<DesfechoDaConversa, number>
}

export const nomeDaPessoa = (c: Pick<ConversaDaDuda, 'nome' | 'perfilNome' | 'perfilUsername'>): string =>
	c.nome ?? c.perfilNome ?? (c.perfilUsername ? `@${c.perfilUsername}` : 'Pessoa do Instagram')

/** Para no primeiro caso que servir: a soma dos desfechos é sempre o total. */
export function desfechoDa(c: ConversaDaDuda, agora: Date): DesfechoDaConversa {
	if (c.temLead) return 'VIROU_LEAD'
	if (c.estado === 'BARRADA') return 'SO_OLHANDO'
	if (c.estado === 'ENCERRADA') return 'SEM_INTERESSE'
	if (c.estado === 'COM_PESSOA') return 'COM_A_EQUIPE'
	return agora.getTime() - c.ultimaDaPessoaEm.getTime() < SILENCIO_MS ? 'CONVERSANDO' : 'PAROU_DE_RESPONDER'
}

function mediana(valores: number[]): number | null {
	if (valores.length === 0) return null
	const v = [...valores].sort((a, b) => a - b)
	const meio = Math.floor(v.length / 2)
	return v.length % 2 ? v[meio]! : (v[meio - 1]! + v[meio]!) / 2
}

/** Cada pessoa conta uma vez, no mês da primeira resposta da Duda. */
export function painelDaDuda(todas: readonly ConversaDaDuda[], mes: Mes, agora: Date): PainelDaDuda {
	const { inicio, fim } = mes.intervalo()
	const doMes = todas.flatMap(({ respondeuEm, ...c }) =>
		respondeuEm && respondeuEm >= inicio && respondeuEm < fim ? [{ ...c, respondeuEm }] : [],
	)
	const porHora = Array<number>(24).fill(0)
	const desfechos = Object.fromEntries(DESFECHOS_DA_CONVERSA.map(d => [d, 0])) as PainelDaDuda['desfechos']
	const esperas: number[] = []
	for (const c of doMes) {
		const hora = new Date((c.chamouEm ?? c.respondeuEm).getTime() - FUSO_MS).getUTCHours()
		porHora[hora]! += 1
		desfechos[desfechoDa(c, agora)] += 1
		// o relógio da Meta pode estar à frente do nosso
		if (c.chamouEm) esperas.push(Math.max(0, c.respondeuEm.getTime() - c.chamouEm.getTime()))
	}
	const ms = mediana(esperas)
	return {
		conversas: doMes.length,
		primeiraRespostaSegundos: ms === null ? null : Math.round(ms / 1000),
		foraDoHorario: porHora.reduce((n, q, hora) => (hora < ABRE_AS || hora >= FECHA_AS ? n + q : n), 0),
		viraramLead: desfechos.VIROU_LEAD,
		porHora,
		desfechos,
	}
}

/** Quem espera alguém agora, em qualquer mês: do mais antigo ao mais novo. */
export function quemEsperaAEquipe(todas: readonly ConversaDaDuda[]): QuemEspera[] {
	return todas
		.flatMap(c =>
			c.chamadoEm
				? [
						{
							id: c.id,
							nome: nomeDaPessoa(c),
							username: c.perfilUsername,
							motivo: c.chamadoMotivo ?? 'Pediu para falar com uma pessoa',
							desde: c.chamadoEm,
						},
					]
				: [],
		)
		.sort((a, b) => a.desde.getTime() - b.desde.getTime() || a.id.localeCompare(b.id))
}

/** Quem está na coluna Duda da esteira. Com lead, a pessoa já está na Triagem ou adiante. */
export const naColunaDaDuda = (c: ConversaDaDuda, agora: Date): boolean =>
	!c.temLead && (c.chamadoEm !== null || desfechoDa(c, agora) === 'CONVERSANDO')
