import { z } from 'zod'

export const RESULTADOS_DA_IDENTIDADE = [
	'CONFIRMADO',
	'ROSTO_NAO_CONFIRMADO',
	'DOCUMENTO_NAO_CONFIRMADO',
	'EXPIRADA',
] as const
export type ResultadoDaIdentidade = (typeof RESULTADOS_DA_IDENTIDADE)[number]

/** Uma etapa da verificação (documento, prova de vida, rosto), como a auditoria a guarda: nunca imagem. */
export const EtapaDaDecisaoSchema = z.object({
	status: z.string(),
	score: z.number().nullable(),
	riscos: z.array(z.string()),
})
export type EtapaDaDecisao = z.infer<typeof EtapaDaDecisaoSchema>

export const DecisaoFinalSchema = z.object({
	status: z.enum(['APROVADA', 'RECUSADA', 'EXPIRADA']),
	resultado: z.enum(RESULTADOS_DA_IDENTIDADE),
	etapas: z.object({
		documento: EtapaDaDecisaoSchema.nullable(),
		vida: EtapaDaDecisaoSchema.nullable(),
		rosto: EtapaDaDecisaoSchema.nullable(),
	}),
})
export type DecisaoFinal = z.infer<typeof DecisaoFinalSchema>
export type DecisaoDaIdentidade = { final: false } | ({ final: true } & DecisaoFinal)

export interface SessaoAberta {
	readonly sessaoId: string
	/** O link da verificação. Leva o token da sessão: é segredo, não vai para log nem auditoria. */
	readonly url: string
}

export interface ImagensDoDocumento {
	readonly frente: Uint8Array
	readonly verso: Uint8Array | null
}

/**
 * O aviso assinado. `OUTRO` é o aviso sem sessão ou sem evento (os `webhook_type` de usuário, atividade ou transação,
 * se o destino da Didit assinar esses também): a rota responde 200 e não faz nada, senão a Didit repete (revisão do
 * plano, J7).
 */
export type AvisoConferido =
	| { readonly tipo: 'SESSAO'; readonly sessaoId: string; readonly eventoId: string }
	| { readonly tipo: 'OUTRO' }

export interface CabecalhosDoAviso {
	readonly assinatura: string | null
	readonly horario: string | null
}

/**
 * A porta da identidade do app (task 29, frente 4): documento, prova de vida e rosto, numa sessão do fornecedor (a
 * Didit, `DiditProvaDeVidaProvider`). O padrão é o da consulta de crédito e do push: `configurado` decide se a
 * identidade existe em produção, e a `ProvaDeVidaNaoConfigurada` recusa tudo enquanto as credenciais não chegam.
 *
 * A selfie nunca passa por aqui: a captura é do fornecedor. O que volta é a decisão e, no aprovado, a foto do
 * documento, que vira o `RG_CPF` da primeira leva.
 */
export abstract class ProvaDeVidaProvider {
	abstract readonly configurado: boolean
	abstract readonly nome: 'DIDIT' | 'MOCK'
	abstract abrirSessao(p: { clienteId: string; cpf: string }): Promise<SessaoAberta>
	/** `{ final: false }` enquanto a pessoa não terminou. Falha de rede lança `PROVA_DE_VIDA_INDISPONIVEL`. */
	abstract decisao(sessaoId: string): Promise<DecisaoDaIdentidade>
	/** Relê a decisão para ter links novos (são de vida curta). Sem a frente: `DOCUMENTO_SEM_IMAGEM` (plano P8). */
	abstract baixarDocumento(sessaoId: string): Promise<ImagensDoDocumento>
	abstract apagarSessao(sessaoId: string): Promise<void>
	/**
	 * Apaga o User do cliente no fornecedor (o `vendor_data`): a sessão apagada não o leva, e ele guarda o nome e a data
	 * de nascimento lidos do documento (revisor da #300). Sem nada a apagar, passa.
	 */
	abstract apagarUsuario(clienteId: string): Promise<void>
	/** O aviso (webhook) com a assinatura e o horário conferidos, ou `null` quando um dos dois não confere. */
	abstract conferirAviso(corpoCru: string, cabecalhos: CabecalhosDoAviso, agora: Date): AvisoConferido | null
}
