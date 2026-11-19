import type { Jornada } from '@jornada/entities'
import { TelaId } from '@jornada/enums'

/** Nulo, vazio ou só espaços: o cadastro legado pode ter vazio no lugar do nulo. */
export const ausente = (valor: string | null) => valor === null || valor.trim() === ''

/** O cadastro tem nome e telefone (pela mesma regra do `ausente`): a regra única de "contato completo" da task 119. */
export const contatoCompleto = (contato: { nome: string | null; telefone: string | null }) =>
	!ausente(contato.nome) && !ausente(contato.telefone)

/**
 * A tela que o app recebe, igual em toda resposta do app que a devolve (`GET /jornada`, `POST /jornada/credito`, a
 * conta, a renda e a análise). Sem nome ou sem telefone no cadastro, é a tela do contato, em qualquer estado e antes de
 * qualquer outra regra (task 119, D-2): o passo é uma regra sobre o dado, não um estado, para alcançar também quem já
 * passou do começo. Com os dois, sem a identidade ligada, a identidade não existe em produção: quem a espera vê os
 * imóveis com a faixa "Em breve" (task 29, frente 4), e o `estado` diz ao app qual faixa mostrar.
 */
export function telaNoApp(
	jornada: Jornada,
	identidadeLigada: boolean,
	contato: { nome: string | null; telefone: string | null },
): TelaId {
	if (!contatoCompleto(contato)) return TelaId.DADOS_DE_CONTATO
	return !identidadeLigada && jornada.aguardaIdentidade ? TelaId.EXPLORAR : jornada.telaAtual()
}
