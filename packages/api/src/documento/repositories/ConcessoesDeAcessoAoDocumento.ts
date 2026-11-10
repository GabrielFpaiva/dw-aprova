import { alcanca, MS_POR_DIA } from '@documento/objects'
import type { Negociacao } from '@negociacao/entities'
import { prazosVigentes } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import type { Transaction } from '@shared/types/UnitOfWork'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConcessoesDeAcesso, type NovaConcessaoDeAcesso } from '@solicitacao/repositories'
import { injectable } from 'tsyringe-neo'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository } from './AcessoDocumentoRepository'

/**
 * A implementação de `documento` para o port `ConcessoesDeAcesso`, que `solicitacao`
 * declara. Mora aqui porque a regra de acesso (`alcanca`) e a tabela `acesso_documento`
 * moram aqui — `AbrirSolicitacao`/`AprovarSolicitacao` só enxergam a pergunta e a escrita,
 * nunca `alcanca` nem `AcessoDocumentoRepository` diretamente.
 *
 * Registrada em `documento/registry.ts` contra o token de `solicitacao`: quem tem a
 * implementação registra, do mesmo jeito que os outros tokens deste módulo.
 */
@injectable()
export class ConcessoesDeAcessoAoDocumento extends ConcessoesDeAcesso {
	constructor(private readonly acessos: AcessoDocumentoRepository) {
		super()
	}

	/**
	 * Monta um `AuthenticatedUser` sintético de `CORRETOR`: quem pede liberação de acesso é
	 * sempre o corretor da negociação (`AbrirSolicitacao` já garantiu isso via o alcance de
	 * `carregarNegociacaoNoAlcance`), e `alcanca` decide por papel. `temConcessaoViva: false`
	 * é de propósito — esta pergunta é "o prazo comum já venceu?", não "existe uma exceção
	 * viva?": uma concessão anterior não deveria impedir um novo pedido.
	 */
	async prazoComumExpirou(
		negociacao: Negociacao,
		usuarioId: string,
		agora: Date = new Date(),
	): Promise<boolean> {
		const usuario: AuthenticatedUser = { id: usuarioId, email: '', papel: Papel.CORRETOR }

		const motivo = alcanca(
			usuario,
			{
				clienteId: negociacao.clienteId.value,
				acessoDoCorretorAte: negociacao.acessoCorretorAte,
				corretorDaNegociacaoId: negociacao.corretorId.value,
				correspondenteDaNegociacaoId: negociacao.correspondenteId?.value ?? null,
				corretorDaCarteiraId: null,
				corretorDoClienteId: null,
				correspondenteDoClienteId: null,
				correspondenteDaPreAnaliseId: null,
				temConcessaoViva: false,
			},
			agora,
		)

		return !motivo.alcanca && motivo.porque === 'PRAZO_EXPIRADO'
	}

	/**
	 * O prazo da concessão é decisão daqui, não de quem chama — ver a nota no port. É o prazo de
	 * acesso da `G05` que vale **agora**; a concessão grava a própria `expira_em`, então mudar o
	 * prazo depois não mexe nas já dadas.
	 */
	async conceder(concessao: NovaConcessaoDeAcesso, tx?: Transaction): Promise<void> {
		const { acessoAposFimDias } = await prazosVigentes(tx)
		await this.acessos.conceder(
			{
				...concessao,
				expiraEm: new Date(Date.now() + acessoAposFimDias * MS_POR_DIA),
			},
			tx,
		)
	}
}
