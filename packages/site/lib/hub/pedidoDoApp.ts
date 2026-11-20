import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'

/** O nome do cliente não vem na fila do app e o Hub não tem leitura leve por id: o início do id basta para achar. */
export const clienteAbreviado = (clienteId: string) => clienteId.slice(0, 8)

/** Outro Gerente já acolheu: a linha está velha, a tela relê. */
export const ehPedidoVelho = (erro: unknown) =>
	erro instanceof ErroDaApi && erro.codigo === 'PEDIDO_DO_APP_NAO_ENCONTRADO'

export const mensagemDoAcolhimento = (erro: unknown) =>
	textoGeralDaAcao(erro) ?? 'Não foi possível acolher. Tente de novo.'
