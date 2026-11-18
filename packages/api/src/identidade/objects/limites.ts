/** Pedidos de `POST /identidade` por IP, na janela padrão do `RateLimit`. */
export const LIMITE_POR_IP_DA_IDENTIDADE = 20

/**
 * O teto de cada foto do documento que o app manda (frente e verso). O app manda JPEG com o lado maior em 1600 px,
 * que fica bem abaixo disso; acima, a entrada é recusada antes de qualquer coisa.
 */
export const BYTES_DA_FOTO_DO_DOCUMENTO = 2 * 1024 * 1024
