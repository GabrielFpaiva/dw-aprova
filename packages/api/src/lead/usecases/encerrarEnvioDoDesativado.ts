import type { EnvioDoLeadRepository } from '@lead/repositories'
import type { Transaction } from '@shared/types/UnitOfWork'

/**
 * O envio aguardando do corretor que foi desativado acaba agora (distribuição automática, 08/12/2026): ele não consegue
 * mais aceitar, e o lead não espera o resto do prazo à toa. Devolve o id do envio encerrado, ou nulo.
 */
export async function encerrarEnvioDoDesativado(
	envioId: string | null,
	agora: Date,
	envios: EnvioDoLeadRepository,
	tx: Transaction,
): Promise<string | null> {
	if (!envioId) return null
	const envio = await envios.findByIdTravado(envioId, tx)
	if (!envio?.aguardando(agora)) return null
	envio.encerrarAntes(agora)
	await envios.save(envio, tx)
	return envio.id.value
}
