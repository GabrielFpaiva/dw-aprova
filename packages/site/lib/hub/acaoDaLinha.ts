/**
 * A ação principal da linha das listas de leads (task 125-B): qual ação aparece como botão e quais vão ao menu ⋯.
 * Uma ação cheia por linha; as outras ficam no ⋯ (sem botão ⋯ quando o menu é vazio). Funções puras: a tela decide o
 * que está disponível (`gerente/Leads.tsx`, `corretor/conectadas/LeadsConectada.tsx`) e aqui só se escolhe a principal.
 */

// ---------- A02, o gerente (L-2) ----------

export type AcaoDoGerente = 'TRIAR' | 'DELEGAR' | 'RETOMAR' | 'ENVIAR' | 'REDISTRIBUIR' | 'VINCULAR'

export interface EntradaDoGerente {
	/** A coluna de triagem está ligada para esta fila. */
	temTriagem: boolean
	triagem: { encerrada: boolean } | null
	delegadaA: string | null
	acaoDeEnvio: 'Enviar ao corretor' | 'Redistribuir' | null
	acaoDeVinculo: boolean
}

export interface AcoesDoGerente {
	principal: AcaoDoGerente | null
	menu: AcaoDoGerente[]
}

/** A principal é a primeira disponível nesta ordem. Redistribuir, Delegar e Vincular nunca são principais. */
const PRINCIPAL_DO_GERENTE: readonly AcaoDoGerente[] = ['RETOMAR', 'ENVIAR', 'TRIAR']

const MENU_DO_GERENTE: readonly AcaoDoGerente[] = ['TRIAR', 'DELEGAR', 'ENVIAR', 'REDISTRIBUIR', 'VINCULAR']

function disponivelParaOGerente(acao: AcaoDoGerente, entrada: EntradaDoGerente): boolean {
	switch (acao) {
		case 'TRIAR':
			return entrada.temTriagem && !entrada.triagem?.encerrada
		case 'DELEGAR':
			return entrada.temTriagem && entrada.triagem === null && entrada.delegadaA === null
		case 'RETOMAR':
			return entrada.temTriagem && entrada.delegadaA !== null
		case 'ENVIAR':
			return entrada.acaoDeEnvio === 'Enviar ao corretor'
		case 'REDISTRIBUIR':
			return entrada.acaoDeEnvio === 'Redistribuir'
		case 'VINCULAR':
			return entrada.acaoDeVinculo
	}
}

export function acoesDoLeadDoGerente(entrada: EntradaDoGerente): AcoesDoGerente {
	const principal = PRINCIPAL_DO_GERENTE.find(acao => disponivelParaOGerente(acao, entrada)) ?? null
	const menu = MENU_DO_GERENTE.filter(acao => acao !== principal && disponivelParaOGerente(acao, entrada))
	return { principal, menu }
}

// ---------- B02, o corretor (L-3) ----------

/** O contato leva o rótulo de `rotuloDoContato` ("Reabrir" no `SEM_POSSIBILIDADE`). */
export type AcaoDoCorretor =
	| { tipo: 'CONTATO'; rotulo: string }
	| { tipo: 'LIBERAR' }
	| { tipo: 'INFORMAR_CPF' }
	| { tipo: 'ENCERRAR' }

export interface EntradaDoCorretor {
	/** Um estado que o site não conhece (a API subiu antes) é aceito: a linha fica sem principal. */
	estado: string
	/** O rótulo de `rotuloDoContato`; `null` (ou vazio) quando a API não dá próximo contato. */
	contato: string | null
	podeLiberar: boolean
	podeEncerrar: boolean
	podeInformarCpf: boolean
}

export interface AcoesDoCorretor {
	principal: AcaoDoCorretor | null
	menu: AcaoDoCorretor[]
}

/** O menu ⋯: as disponíveis que não são a principal, nesta ordem. Encerrar é sempre o último. */
export function acoesDoLeadDoCorretor(entrada: EntradaDoCorretor): AcoesDoCorretor {
	const disponiveis: AcaoDoCorretor[] = []
	if (entrada.contato) disponiveis.push({ tipo: 'CONTATO', rotulo: entrada.contato })
	if (entrada.podeLiberar) disponiveis.push({ tipo: 'LIBERAR' })
	if (entrada.podeInformarCpf) disponiveis.push({ tipo: 'INFORMAR_CPF' })
	if (entrada.podeEncerrar) disponiveis.push({ tipo: 'ENCERRAR' })

	const principal = principalDoCorretor(entrada.estado, disponiveis)
	return { principal, menu: disponiveis.filter(acao => acao !== principal) }
}

function principalDoCorretor(estado: string, disponiveis: readonly AcaoDoCorretor[]): AcaoDoCorretor | null {
	const da = (tipo: AcaoDoCorretor['tipo']) => disponiveis.find(acao => acao.tipo === tipo) ?? null
	switch (estado) {
		case 'NOVO':
		case 'CONTATO_PENDENTE':
			return da('CONTATO')
		case 'CONTATO_REALIZADO':
		case 'EM_AVALIACAO':
			return da('LIBERAR') ?? da('CONTATO')
		default:
			// RECUPERADO, SEM_POSSIBILIDADE e o estado que o site não conhece
			return null
	}
}

// ---------- A02, a urgência (L-4) ----------

export interface UrgenciaDoLead {
	urgente: boolean
	/** O "prazo era N d" da 2ª linha da célula Espera; `null` sem urgência ou sem um prazo inteiro maior que zero. */
	prazoEraDias: number | null
}

export function urgenciaDoLead(
	vencendoOPrazo: boolean | undefined,
	prazoDeContatoDias: number | null | undefined,
): UrgenciaDoLead {
	if (vencendoOPrazo !== true) return { urgente: false, prazoEraDias: null }
	const valido =
		typeof prazoDeContatoDias === 'number' && Number.isInteger(prazoDeContatoDias) && prazoDeContatoDias > 0
	return { urgente: true, prazoEraDias: valido ? prazoDeContatoDias : null }
}
