import type { EstadoDoInteresse } from '@/components/hub/etapas'
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

export type { EstadoDoInteresse }

/** Uma ação da linha da B05 (`AcaoDaLinha`, em `corretor/Interesses.tsx`). */
export interface AcaoDoInteresse {
	id: 'AGENDAR' | 'ATENDER' | 'REAGENDAR' | 'CANCELAR' | 'INICIAR_NEGOCIACAO'
	rotulo: string
	tom?: 'danger' | 'green'
}

/**
 * O que a linha oferece. Quem manda é a visita viva, não o rótulo do interesse: visita cancelada
 * devolve a linha para "agendar", ainda que o interesse continue em `VISITA_AGENDADA`.
 *
 * O "Atender" diz o passo que dá (anexo B, item 21): do recebido, o contato; depois dele, a unidade
 * escolhida (`Interesse.atender`, na API). Antes era "Atender" sempre, e cada clique andava uma etapa.
 */
export function acoesDaLinha(estado: EstadoDoInteresse, temVisita: boolean): AcaoDoInteresse[] {
	if (temVisita)
		return [
			{ id: 'REAGENDAR', rotulo: 'Reagendar' },
			{ id: 'CANCELAR', rotulo: 'Cancelar', tom: 'danger' },
		]
	if (estado === 'UNIDADE_ESCOLHIDA')
		return [{ id: 'INICIAR_NEGOCIACAO', rotulo: 'Iniciar negociação', tom: 'green' }]
	if (estado === 'CONVERTIDO' || estado === 'NAO_SELECIONADO') return []
	// A visita vem depois do contato: a API recusa antes dele com INTERESSE_SEM_CONTATO (item 20).
	if (estado === 'RECEBIDO') return [{ id: 'ATENDER', rotulo: 'Registrar contato' }]
	return [
		{ id: 'AGENDAR', rotulo: 'Agendar visita' },
		{ id: 'ATENDER', rotulo: 'Cliente escolheu o imóvel' },
	]
}

/** O erro do "Atender": a etapa que a tela mostrava já não é a do interesse (outra aba chegou antes). */
export function mensagemDoAtendimento(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	if (erro instanceof ErroDaApi && erro.codigo === 'INTERESSE_MUDOU_DE_ETAPA')
		return 'Este interesse mudou de etapa em outra tela. A lista foi atualizada.'
	return 'Não foi possível concluir. Tente de novo.'
}

const MENSAGEM_DA_VISITA: Record<string, string> = {
	VISITA_NO_PASSADO: 'Essa data e hora já passaram. Escolha um horário futuro.',
	VISITA_JA_AGENDADA: 'Este interesse já tem uma visita marcada. Reagende a que existe.',
	INTERESSE_SEM_CONTATO: 'Registre o contato com o cliente antes de agendar a visita.',
	INTERESSE_ENCERRADO: 'Este interesse foi encerrado. A lista foi atualizada.',
	TRANSICAO_DE_VISITA_INVALIDA: 'Esta visita mudou em outra tela. A lista foi atualizada.',
	VISITA_NAO_ENCONTRADA: 'Esta visita mudou em outra tela. A lista foi atualizada.',
}

/** O texto do erro de agendar, reagendar ou cancelar a visita (anexo B, item 20): antes, um só para tudo. */
export function mensagemDaVisita(erro: unknown): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	const texto = erro instanceof ErroDaApi && erro.codigo ? MENSAGEM_DA_VISITA[erro.codigo] : undefined
	return texto ?? 'Não foi possível salvar agora. Tente de novo.'
}

/** O `CancelarVisita` exige 3 letras de motivo; a tela cobra antes, em vez de um `ENTRADA_INVALIDA` mudo. */
export function erroDoCancelamento(motivo: string): string | undefined {
	return motivo.trim().length < 3 ? 'Escreva o motivo do cancelamento, com ao menos 3 letras.' : undefined
}
