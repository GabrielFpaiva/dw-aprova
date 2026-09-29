import { ErroDaApi } from './api'

export type EstadoDoInteresse =
	| 'RECEBIDO'
	| 'CONTATO_REALIZADO'
	| 'VISITA_AGENDADA'
	| 'UNIDADE_ESCOLHIDA'
	| 'CONVERTIDO'
	| 'NAO_SELECIONADO'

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
	return [
		{ id: 'AGENDAR', rotulo: 'Agendar visita' },
		{ id: 'ATENDER', rotulo: estado === 'RECEBIDO' ? 'Registrar contato' : 'Cliente escolheu a unidade' },
	]
}

/** O erro do "Atender": a etapa que a tela mostrava já não é a do interesse (outra aba chegou antes). */
export function mensagemDoAtendimento(erro: unknown): string {
	if (erro instanceof ErroDaApi && erro.codigo === 'INTERESSE_MUDOU_DE_ETAPA')
		return 'Este interesse mudou de etapa em outra tela. A lista foi atualizada.'
	return 'Não foi possível concluir. Tente de novo.'
}
