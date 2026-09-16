export enum EstadoInteresse {
	RECEBIDO = 'RECEBIDO',
	CONTATO_REALIZADO = 'CONTATO_REALIZADO',
	VISITA_AGENDADA = 'VISITA_AGENDADA',
	UNIDADE_ESCOLHIDA = 'UNIDADE_ESCOLHIDA',
	CONVERTIDO = 'CONVERTIDO',
	NAO_SELECIONADO = 'NAO_SELECIONADO',
}

/**
 * A ordem do atendimento. `avancar()` anda um passo nesta lista e nada mais — pular etapa
 * faria a barra de progresso da tela 25 do Hub mentir sobre o que já aconteceu.
 *
 * `VISITA_AGENDADA` é etapa, não agendamento: o agregado `Visita` é de outra task, e nada
 * aqui guarda data. Quem ler só o enum vai supor que existe.
 */
export const ORDEM: readonly EstadoInteresse[] = [
	EstadoInteresse.RECEBIDO,
	EstadoInteresse.CONTATO_REALIZADO,
	EstadoInteresse.VISITA_AGENDADA,
	EstadoInteresse.UNIDADE_ESCOLHIDA,
]

export const ESTADOS_TERMINAIS: ReadonlySet<EstadoInteresse> = new Set([
	EstadoInteresse.CONVERTIDO,
	EstadoInteresse.NAO_SELECIONADO,
])
