import type { Transaction } from '@shared/types/UnitOfWork'

export type PlataformaDispositivo = 'ANDROID' | 'IOS' | 'WEB'

export interface Dispositivo {
	id: string
	clienteId: string
	token: string
	plataforma: PlataformaDispositivo
}

/**
 * Os aparelhos onde um cliente recebe push.
 *
 * Porta própria, e não um método de `ClienteRepository`, pelo mesmo motivo da fila de
 * lembrete: quem lê isto é o consumidor da fila, que não precisa saber o que é um cliente.
 */
export abstract class DispositivoRepository {
	/**
	 * Grava o aparelho, ou reaponta para este cliente o token que já existia.
	 *
	 * Devolve `true` quando o token já estava no banco — é o que a auditoria registra como
	 * `reaproveitado`, e é o caso de outra pessoa entrar no mesmo aparelho.
	 */
	abstract registrar(
		clienteId: string,
		token: string,
		plataforma: PlataformaDispositivo,
		tx?: Transaction,
	): Promise<boolean>

	/** Apaga o aparelho daquele cliente. Devolve o que foi apagado, ou `null`. */
	abstract remover(clienteId: string, token: string, tx?: Transaction): Promise<Dispositivo | null>

	abstract doCliente(clienteId: string, tx?: Transaction): Promise<Dispositivo[]>

	/**
	 * Mantém no máximo `limite` aparelhos por cliente, descartando os de `visto_em` mais antigo.
	 * Devolve quantos saíram.
	 *
	 * Sem isto a tabela não tem teto: quem tem um token de cliente pode mandar strings diferentes
	 * em `POST /dispositivos` indefinidamente, e cada linha vira uma chamada ao FCM em todo aviso
	 * daquele cliente. Podar o mais antigo em vez de recusar o novo é o que não quebra o caso
	 * real — trocar de celular deve funcionar sem ninguém limpar nada.
	 */
	abstract podarExcedentes(clienteId: string, limite: number, tx?: Transaction): Promise<number>

	/**
	 * Apaga por token, sem cliente: é o que o consumidor chama quando o transporte responde
	 * que aquele aparelho não existe mais. Não é ação de ninguém, é limpeza.
	 */
	abstract descartar(token: string, tx?: Transaction): Promise<void>
}
