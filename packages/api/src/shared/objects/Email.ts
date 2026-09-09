import { z } from 'zod'

/**
 * Endereço de e-mail, sempre em caixa baixa.
 *
 * O Supabase Auth guarda o endereço em caixa baixa, e a nossa tabela é `varchar` com unique
 * sensível a caixa. Sem normalizar aqui, `Joao@dw.com` e `joao@dw.com` são endereços
 * diferentes para nós e o mesmo para o Auth — e o resultado é um convite que passa nas duas
 * checagens prévias, é emitido, e falha para sempre no aceite com `EMAIL_JA_CADASTRADO`
 * vindo do outro lado.
 *
 * `trim` antes: endereço copiado de e-mail ou planilha vem com espaço nas pontas, e um
 * espaço invisível criaria a mesma divergência de forma ainda mais difícil de enxergar.
 */
export const EmailSchema = z.string().trim().toLowerCase().pipe(z.email().max(160))
