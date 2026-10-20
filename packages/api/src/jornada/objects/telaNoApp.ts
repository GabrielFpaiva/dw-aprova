import type { Jornada } from '@jornada/entities'
import { TelaId } from '@jornada/enums'

/**
 * A tela que o app recebe, igual em toda rota do app que a devolve (`GET /jornada` e `POST /jornada/credito`). Sem a
 * Didit configurada, a identidade não existe em produção: quem a espera vê os imóveis com a faixa "Em breve"
 * (task 29, frente 4), e o `estado` diz ao app qual faixa mostrar.
 */
export function telaNoApp(jornada: Jornada, identidadeLigada: boolean): TelaId {
	return !identidadeLigada && jornada.aguardaIdentidade ? TelaId.EXPLORAR : jornada.telaAtual()
}
