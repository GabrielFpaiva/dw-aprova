import type { EstadoDoInteresse } from '@/components/hub/etapas'
import { aAcaoPodeTerAcontecido, ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

export type { EstadoDoInteresse }

/** Uma ação da linha da B05 (`AcaoDaLinha`, em `corretor/Interesses.tsx`). */
export interface AcaoDoInteresse {
	id: 'AGENDAR' | 'ATENDER' | 'REAGENDAR' | 'CANCELAR' | 'INICIAR_NEGOCIACAO' | 'DESFECHO' | 'ENCERRAR'
	rotulo: string
	tom?: 'danger' | 'green'
}

/**
 * O que a linha oferece. Quem manda é a visita viva, não o rótulo do interesse: visita cancelada
 * devolve a linha para "agendar", ainda que o interesse continue em `VISITA_AGENDADA`.
 *
 * `visita` é a visita viva, com o início dela; `agora` entra por parâmetro para a regra ser pura.
 *
 * O "Atender" diz o passo que dá (anexo B, item 21): do recebido, o contato; depois dele, a unidade
 * escolhida (`Interesse.atender`, na API). Antes era "Atender" sempre, e cada clique andava uma etapa.
 */
export function acoesDaLinha(
	estado: EstadoDoInteresse,
	visita: { inicioEm: Date } | null,
	agora: Date,
): AcaoDoInteresse[] {
	// Visita que já começou: o que falta é dizer como foi (D1); cancelar já não cabe.
	if (visita && agora.getTime() >= visita.inicioEm.getTime())
		return [
			{ id: 'DESFECHO', rotulo: 'Registrar desfecho' },
			{ id: 'REAGENDAR', rotulo: 'Reagendar' },
		]
	if (visita)
		return [
			{ id: 'REAGENDAR', rotulo: 'Reagendar' },
			{ id: 'CANCELAR', rotulo: 'Cancelar', tom: 'danger' },
		]
	const encerrar: AcaoDoInteresse = { id: 'ENCERRAR', rotulo: 'Encerrar', tom: 'danger' }
	if (estado === 'UNIDADE_ESCOLHIDA')
		return [{ id: 'INICIAR_NEGOCIACAO', rotulo: 'Iniciar negociação', tom: 'green' }, encerrar]
	if (estado === 'CONVERTIDO' || estado === 'NAO_SELECIONADO') return []
	// A visita vem depois do contato: a API recusa antes dele com INTERESSE_SEM_CONTATO (item 20).
	if (estado === 'RECEBIDO') return [{ id: 'ATENDER', rotulo: 'Registrar contato' }, encerrar]
	return [
		{ id: 'AGENDAR', rotulo: 'Agendar visita' },
		{ id: 'ATENDER', rotulo: 'Cliente escolheu o imóvel' },
		encerrar,
	]
}

/**
 * Quando a linha da B05 muda sozinha: o primeiro início de visita depois de `agora`, a hora em que
 * Reagendar/Cancelar vira Registrar desfecho/Reagendar (`acoesDaLinha`). A B05 não relê sozinha e o relógio
 * da linha nasce no render: sem um render nessa hora, a tela aberta antes da visita seguia oferecendo Cancelar
 * depois do início, e a API aceita o cancelamento (review do Codex na #276). `null` sem visita por começar.
 */
export function proximoInicioDeVisita(
	visitas: readonly ({ inicioEm: Date } | null)[],
	agora: Date,
): Date | null {
	let proximo: Date | null = null
	for (const visita of visitas) {
		const inicio = visita?.inicioEm
		if (inicio && inicio.getTime() > agora.getTime() && (!proximo || inicio.getTime() < proximo.getTime()))
			proximo = inicio
	}
	return proximo
}

/** O teto do `setTimeout`: acima de 2^31 − 1 ms (~24,8 dias) ele dispara na hora. */
export const MAIOR_ESPERA_MS = 2 ** 31 - 1

/** Quanto esperar até `momento`, com o teto do `setTimeout`: quem acorda antes confere a hora e espera de novo. */
export function esperaAte(momento: Date, agora: Date): number {
	return Math.min(Math.max(0, momento.getTime() - agora.getTime()), MAIOR_ESPERA_MS)
}

const FRASE_DA_RELEITURA = 'A lista foi atualizada.'
const FRASE_SEM_RELEITURA = 'Atualize a página para ver a situação de agora.'

/**
 * "A lista foi atualizada." só vale se a releitura deu certo: com ela caída, a tela ainda mostra o dado
 * velho e a frase troca por mandar atualizar a página (#226, callback real que esconde a falha da releitura).
 */
function conforme(texto: string, relida: boolean): string {
	return relida ? texto : texto.replace(FRASE_DA_RELEITURA, FRASE_SEM_RELEITURA)
}

const TEXTO_INTERESSE_FORA_DA_LISTA = 'Este interesse não está mais na sua lista. A lista foi atualizada.'

/** O erro do "Atender": a etapa que a tela mostrava já não é a do interesse (outra aba chegou antes). */
export function mensagemDoAtendimento(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'INTERESSE_MUDOU_DE_ETAPA')
		return 'Este interesse mudou de etapa em outra tela. A lista foi atualizada.'
	if (erro instanceof ErroDaApi && erro.codigo === 'INTERESSE_NAO_ENCONTRADO')
		return TEXTO_INTERESSE_FORA_DA_LISTA
	return 'Não foi possível concluir. Tente de novo.'
}

const MENSAGEM_DA_VISITA: Record<string, string> = {
	VISITA_NO_PASSADO: 'Essa data e hora já passaram. Escolha um horário futuro.',
	VISITA_JA_AGENDADA: 'Este interesse já tem uma visita marcada. Reagende a que existe.',
	INTERESSE_SEM_CONTATO: 'Registre o contato com o cliente antes de agendar a visita.',
	INTERESSE_ENCERRADO: 'Este interesse foi encerrado. A lista foi atualizada.',
	TRANSICAO_DE_VISITA_INVALIDA: 'Esta visita mudou em outra tela. A lista foi atualizada.',
	VISITA_NAO_ENCONTRADA: 'Esta visita mudou em outra tela. A lista foi atualizada.',
	INTERESSE_NAO_ENCONTRADO: TEXTO_INTERESSE_FORA_DA_LISTA,
}

/** O texto do erro de agendar, reagendar ou cancelar a visita (anexo B, item 20): antes, um só para tudo. */
export function mensagemDaVisita(erro: unknown, relida = true): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	const texto = erro instanceof ErroDaApi && erro.codigo ? MENSAGEM_DA_VISITA[erro.codigo] : undefined
	return texto ? conforme(texto, relida) : 'Não foi possível salvar agora. Tente de novo.'
}

/** O `CancelarVisita` exige 3 letras de motivo; a tela cobra antes, em vez de um `ENTRADA_INVALIDA` mudo. */
export function erroDoCancelamento(motivo: string): string | undefined {
	return motivo.trim().length < 3 ? 'Escreva o motivo do cancelamento, com ao menos 3 letras.' : undefined
}

/** O erro de registrar o desfecho da visita (D1). */
export function mensagemDoDesfecho(erro: unknown, relida = true): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi) {
		if (erro.codigo === 'TRANSICAO_DE_VISITA_INVALIDA')
			return conforme('Esta visita ainda não começou ou já foi encerrada. A lista foi atualizada.', relida)
		if (erro.codigo === 'VISITA_NAO_ENCONTRADA')
			return conforme('Esta visita mudou em outra tela. A lista foi atualizada.', relida)
	}
	return 'Não foi possível registrar o desfecho. Tente de novo.'
}

/** O erro de encerrar o interesse (D2). */
export function mensagemDoEncerramento(erro: unknown, relida = true): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi) {
		if (erro.codigo === 'TRANSICAO_DE_INTERESSE_INVALIDA')
			return conforme('Este interesse já foi encerrado. A lista foi atualizada.', relida)
		if (erro.codigo === 'INTERESSE_NAO_ENCONTRADO')
			return conforme('Este interesse não está mais na sua fila. A lista foi atualizada.', relida)
	}
	return 'Não foi possível encerrar o interesse. Tente de novo.'
}

/**
 * 404 e 409: a tela estava velha, então relê a lista depois de mostrar o erro. E a falha depois do commit
 * (`aAcaoPodeTerAcontecido`): a ação pode estar gravada, e o diálogo aberto oferecia repeti-la (revisão da
 * PR B, task 101).
 */
export function releDepoisDe(erro: unknown): boolean {
	return (
		(erro instanceof ErroDaApi && (erro.status === 404 || erro.status === 409)) ||
		aAcaoPodeTerAcontecido(erro)
	)
}
