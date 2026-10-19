/**
 * Os limites da identidade (task 29, frente 4), contados antes de chamar a Didit: cada verificação que termina gasta
 * a cota grátis (500 por recurso por mês). Cinco sessões novas por cliente em 24 h cobrem quem erra a luz algumas
 * vezes; acima disso a 04H manda falar com a DW. A sessão inacabada que a Didit devolve de novo não conta.
 */
export const SESSOES_DE_IDENTIDADE_POR_DIA = 5
export const JANELA_DO_LIMITE_MS = 24 * 60 * 60 * 1000
/** A consulta da decisão pela API da Didit, por sessão: a tela de espera pergunta a cada 3 s (spec). */
export const INTERVALO_DA_CONSULTA_MS = 5000
/** Pedidos de sessão por IP, na janela padrão do `RateLimit`. */
export const LIMITE_POR_IP_DA_IDENTIDADE = 20
