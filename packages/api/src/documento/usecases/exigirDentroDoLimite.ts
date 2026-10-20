import type { ApplicationErrors } from '@documento/errors'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { BYTES_POR_MB } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * O tamanho declarado cabe no limite da G05 que vale agora? O Zod da entrada só barra o teto do
 * Storage; o limite editável é lido do banco, na transação de quem inicia o anexo. A recusa diz o
 * limite, para a tela escrever "até N MB" — spec `2026-09-24-limite-de-arquivo-editavel-design.md`.
 *
 * Só no início: a confirmação confere o tamanho real contra o declarado (que passou por aqui) e
 * contra o teto, para quem já terminou o upload dentro do limite não ser reprovado se ele baixar
 * antes de confirmar. Quem ainda não subiu o arquivo quando o limite baixa é barrado pelo bucket,
 * que a G05 atualiza na mesma transação.
 */
export async function exigirDentroDoLimite(tamanhoBytes: number, tx: Transaction): Promise<void> {
	const limiteMb = await limiteDeArquivoVigenteMb(tx)
	if (tamanhoBytes > limiteMb * BYTES_POR_MB) {
		// o limite vai na resposta (`publicDetails`), para a tela dizer "até N MB" pelo que vale (I3 da revisão da 31)
		throw new BaseError<ApplicationErrors>(
			'ARQUIVO_ACIMA_DO_LIMITE',
			{ limiteMb, tamanhoBytes },
			{ limiteMb: String(limiteMb) },
		)
	}
}
