import {
	Alarm,
	Bell,
	Calendar,
	CalendarCheck,
	CalendarX,
	ClockClockwise,
	type Icon,
} from '@phosphor-icons/react'
import { TipoLembrete } from '../../../api/src/visita/enums/TipoLembrete'

/**
 * O ícone de cada aviso no painel do sino (task 112), pelo `tipo` que vem no `data` do push. Hoje o único push do cliente
 * é o de visita (`EnviarLembreteDeVisita`), e o `Record` pelo enum da API faz o `tsc` cobrar o ícone de um tipo novo. O
 * pen (`K24kbd`) usa os mesmos, no peso fill: `calendar-check`, `calendar`, `alarm`, `clock-clockwise` e `calendar-x`.
 */
const ICONE_DO_TIPO: Record<TipoLembrete, Icon> = {
	[TipoLembrete.CONFIRMACAO]: CalendarCheck,
	[TipoLembrete.LEMBRETE_24H]: Calendar,
	[TipoLembrete.LEMBRETE_2H]: Alarm,
	[TipoLembrete.AVISO_ALTERACAO]: ClockClockwise,
	[TipoLembrete.AVISO_CANCELAMENTO]: CalendarX,
}

const ehTipoConhecido = (tipo: string): tipo is TipoLembrete => Object.hasOwn(ICONE_DO_TIPO, tipo)

/** O tipo que o app não conhece, ou o aviso sem tipo (o da bandeja sem dados), fica com o próprio sino. */
export const iconeDoAviso = (tipo: string | null): Icon =>
	tipo && ehTipoConhecido(tipo) ? ICONE_DO_TIPO[tipo] : Bell
