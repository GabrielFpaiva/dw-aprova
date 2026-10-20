import { randomUUID } from 'node:crypto'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { avisoAssinado, lerAviso } from './assinatura'
import type { ProvaDeVidaErrors } from './ProvaDeVidaErrors'
import {
	type AvisoConferido,
	type CabecalhosDoAviso,
	type DecisaoDaIdentidade,
	type DecisaoFinal,
	type ImagensDoDocumento,
	ProvaDeVidaProvider,
	type SessaoAberta,
} from './ProvaDeVidaProvider'

const CENARIOS = [
	'APROVADA',
	'ROSTO_RECUSADO',
	'DOCUMENTO_RECUSADO',
	'EXPIRADA',
	'EM_ANDAMENTO',
	'INDISPONIVEL',
	/** Aprovada sem a frente do documento (plano P8). */
	'SEM_IMAGEM',
	/** Aprovada, mas a imagem não baixa (Review Focus 2). */
	'IMAGEM_FALHA',
	/** Aprovada, com a imagem acima do teto da Didit (teste da #300). */
	'IMAGEM_GRANDE',
] as const
export type CenarioDaProvaDeVida = (typeof CENARIOS)[number]

function lerCenario(valor: string | undefined): CenarioDaProvaDeVida {
	if (valor === undefined || valor === '') return 'APROVADA'
	if ((CENARIOS as readonly string[]).includes(valor)) return valor as CenarioDaProvaDeVida
	throw new Error(`PROVA_DE_VIDA_CENARIO desconhecido: ${valor} (use ${CENARIOS.join(', ')})`)
}

export const SEGREDO_DO_MOCK = 'segredo-do-aviso-da-prova-de-vida-de-mentira'

/** PNG 1×1 válido: o `pdf-lib` embute de verdade, e o documento de teste vira PDF como o de produção. */
export const DOCUMENTO_DE_TESTE = Uint8Array.from(
	Buffer.from(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
		'base64',
	),
)

const aprovada = { status: 'Approved', score: 90, riscos: [] }
const DECISOES: Record<'APROVADA' | 'ROSTO_RECUSADO' | 'DOCUMENTO_RECUSADO' | 'EXPIRADA', DecisaoFinal> = {
	APROVADA: {
		status: 'APROVADA',
		resultado: 'CONFIRMADO',
		etapas: { documento: aprovada, vida: aprovada, rosto: aprovada },
	},
	ROSTO_RECUSADO: {
		status: 'RECUSADA',
		resultado: 'ROSTO_NAO_CONFIRMADO',
		etapas: {
			documento: aprovada,
			vida: aprovada,
			rosto: { status: 'Declined', score: 12, riscos: ['LOW_FACE_MATCH_SIMILARITY'] },
		},
	},
	DOCUMENTO_RECUSADO: {
		status: 'RECUSADA',
		resultado: 'DOCUMENTO_NAO_CONFIRMADO',
		etapas: {
			documento: { status: 'Declined', score: null, riscos: ['DOCUMENTO_ILEGIVEL'] },
			vida: null,
			rosto: null,
		},
	},
	EXPIRADA: {
		status: 'EXPIRADA',
		resultado: 'EXPIRADA',
		etapas: { documento: null, vida: null, rosto: null },
	},
}

const indisponivel = (cenario: string) =>
	new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_INDISPONIVEL', { cenario })

/**
 * A Didit de mentira. O cenário vem de `PROVA_DE_VIDA_CENARIO` (padrão `APROVADA`), e os testes o trocam no campo.
 * Reaproveita a sessão inacabada do mesmo cliente, como a Didit faz com o mesmo `vendor_data`.
 *
 * `configurado` é mutável só para o e2e do app (plano P1): o `api-percurso.ts` o registra desligado, e o leitor
 * de teste liga.
 */
@injectable()
export class MockProvaDeVidaProvider extends ProvaDeVidaProvider {
	configurado = true
	readonly nome = 'MOCK' as const
	cenario: CenarioDaProvaDeVida = lerCenario(process.env.PROVA_DE_VIDA_CENARIO)
	readonly segredo = SEGREDO_DO_MOCK
	readonly abertas: { clienteId: string; cpf: string; sessaoId: string }[] = []
	readonly apagadas: string[] = []
	falharAoApagar = false
	/** Os Users (`vendor_data`) apagados, e a falha ao apagar (revisor da #300). */
	readonly usuariosApagados: string[] = []
	falharAoApagarUsuario = false
	/** O documento que o aprovado devolve: o teste troca por uma imagem grande (J6). */
	imagens: ImagensDoDocumento = { frente: DOCUMENTO_DE_TESTE, verso: null }
	/** Quantas vezes a decisão foi pedida: prova o intervalo da consulta. */
	consultas = 0
	private readonly decididas = new Set<string>()

	async abrirSessao({ clienteId, cpf }: { clienteId: string; cpf: string }): Promise<SessaoAberta> {
		if (this.cenario === 'INDISPONIVEL') throw indisponivel(this.cenario)
		const inacabada = [...this.abertas]
			.reverse()
			.find(a => a.clienteId === clienteId && !this.decididas.has(a.sessaoId))
		const sessaoId = inacabada?.sessaoId ?? randomUUID()
		if (!inacabada) this.abertas.push({ clienteId, cpf, sessaoId })
		return { sessaoId, url: `mock:${sessaoId}` }
	}

	async decisao(sessaoId: string): Promise<DecisaoDaIdentidade> {
		this.consultas += 1
		if (this.cenario === 'INDISPONIVEL') throw indisponivel(this.cenario)
		if (this.cenario === 'EM_ANDAMENTO') return { final: false }
		this.decididas.add(sessaoId)
		const chave = ['SEM_IMAGEM', 'IMAGEM_FALHA', 'IMAGEM_GRANDE'].includes(this.cenario)
			? 'APROVADA'
			: (this.cenario as keyof typeof DECISOES)
		return { final: true, ...DECISOES[chave] }
	}

	async baixarDocumento(_sessaoId: string): Promise<ImagensDoDocumento> {
		if (this.cenario === 'SEM_IMAGEM') throw new BaseError<ProvaDeVidaErrors>('DOCUMENTO_SEM_IMAGEM')
		if (this.cenario === 'IMAGEM_FALHA') throw indisponivel(this.cenario)
		if (this.cenario === 'IMAGEM_GRANDE') throw new BaseError<ProvaDeVidaErrors>('IMAGEM_ACIMA_DO_TETO')
		return this.imagens
	}

	async apagarSessao(sessaoId: string): Promise<void> {
		if (this.falharAoApagar) throw indisponivel('falharAoApagar')
		this.apagadas.push(sessaoId)
	}

	async apagarUsuario(clienteId: string): Promise<void> {
		if (this.falharAoApagarUsuario) throw indisponivel('falharAoApagarUsuario')
		this.usuariosApagados.push(clienteId)
	}

	conferirAviso(corpoCru: string, cabecalhos: CabecalhosDoAviso, agora: Date): AvisoConferido | null {
		return avisoAssinado(corpoCru, cabecalhos.assinatura, cabecalhos.horario, this.segredo, agora)
			? lerAviso(corpoCru)
			: null
	}
}
