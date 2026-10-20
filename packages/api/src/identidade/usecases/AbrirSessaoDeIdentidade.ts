// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SessaoDeIdentidade } from '@identidade/entities'
import type { ApplicationErrors } from '@identidade/errors'
import { JANELA_DO_LIMITE_MS, SESSOES_DE_IDENTIDADE_POR_DIA } from '@identidade/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SessaoDeIdentidadeRepository } from '@identidade/repositories'
import type { ApplicationErrors as ErrosDaIdentificacao } from '@identificacao/errors'
import { AceiteSchema, TERMOS_VIGENTES } from '@identificacao/objects'
import type {
	ApplicationErrors as ErrosDaJornada,
	DomainErrors as ErrosDoDominioDaJornada,
} from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { type ProvaDeVidaErrors, ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const AbrirSessaoDeIdentidadeInputSchema = z.object({ consentimento: AceiteSchema })
export const AbrirSessaoDeIdentidadeOutputSchema = z.object({
	url: z.string(),
	provedor: z.enum(['DIDIT', 'MOCK']),
})

/**
 * A 04A abre a verificação da Didit (task 29, frente 4). O aceite do rosto vai junto (R6) e fica na sessão.
 *
 * **Limite antes da Didit.** Cinco sessões novas por cliente em 24 h. A Didit devolve a mesma sessão inacabada
 * para o mesmo cliente, e essa não conta: no limite, a API ainda pergunta (abrir não gasta cota) e só entrega o link
 * se a sessão já existia. A sessão nova que a Didit criou e não foi entregue vence sozinha, sem custo.
 *
 * A contagem não trava nada (revisão do plano, J11): dois pedidos juntos no limite podem abrir uma sessão a mais. A
 * Didit devolve a mesma sessão inacabada para o mesmo cliente, então o custo é no máximo uma sessão da cota, e travar
 * prenderia uma conexão do Postgres durante a chamada à Didit.
 *
 * A chamada à Didit fica fora da transação: rede não prende conexão do Postgres.
 */
@injectable()
export class AbrirSessaoDeIdentidade extends Handler<
	typeof AbrirSessaoDeIdentidadeInputSchema,
	typeof AbrirSessaoDeIdentidadeOutputSchema
> {
	readonly name = 'abrir_sessao_de_identidade'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = AbrirSessaoDeIdentidadeInputSchema
	readonly outputSchema = AbrirSessaoDeIdentidadeOutputSchema

	constructor(
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly sessoes: SessaoDeIdentidadeRepository,
		private readonly jornadas: JornadaRepository,
		private readonly clientes: ClienteRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		if (!this.provaDeVida.configurado) throw new BaseError<ProvaDeVidaErrors>('PROVA_DE_VIDA_NAO_CONFIGURADA')
		if (input.consentimento.versao !== TERMOS_VIGENTES) {
			throw new BaseError<ErrosDaIdentificacao>('TERMOS_DESATUALIZADOS')
		}

		const jornada = await this.jornadas.findByClienteId(clienteId, ctx.tx)
		if (!jornada) throw new BaseError<ErrosDaJornada>('JORNADA_NAO_ENCONTRADA')
		if (!jornada.aguardaIdentidade) {
			throw new BaseError<ErrosDoDominioDaJornada>('TRANSICAO_INVALIDA', { estado: jornada.estado })
		}

		const agora = new Date()
		const desde = new Date(agora.getTime() - JANELA_DO_LIMITE_MS)
		const recentes = await this.sessoes.countDoClienteDesde(clienteId, desde, ctx.tx)
		const noLimite = recentes >= SESSOES_DE_IDENTIDADE_POR_DIA
		const ultima = await this.sessoes.findUltimaDoCliente(clienteId, ctx.tx)
		// no limite e sem sessão inacabada, nem pergunta à Didit
		if (noLimite && (!ultima || ultima.decidida))
			throw new BaseError<ApplicationErrors>('PROVA_DE_VIDA_EM_EXCESSO')

		const cliente = await this.clientes.findById(clienteId, ctx.tx)
		if (!cliente) throw new BaseError<ErrosDaJornada>('JORNADA_NAO_ENCONTRADA')
		const aberta = await this.provaDeVida.abrirSessao({ clienteId, cpf: cliente.cpf.value })

		return this.withTransaction(ctx, async tx => {
			const existente = await this.sessoes.findBySessaoDidit(aberta.sessaoId, tx)
			if (!existente && noLimite) throw new BaseError<ApplicationErrors>('PROVA_DE_VIDA_EM_EXCESSO')
			const sessao =
				existente ??
				SessaoDeIdentidade.abrir({
					clienteId,
					sessaoDidit: aberta.sessaoId,
					consentimentoVersao: input.consentimento.versao,
					agora,
				})
			const nova = existente ? false : await this.sessoes.insertIfNew(sessao, tx)
			// outro pedido gravou a mesma sessão entre a leitura e o insert: vale a dele
			const gravada = nova ? sessao : ((await this.sessoes.findBySessaoDidit(aberta.sessaoId, tx)) ?? sessao)
			await this.auditar(tx, ctx, {
				entidade: 'prova_de_vida',
				entidadeId: gravada.id.value,
				clienteId,
				dados: { reaproveitada: !nova },
			})
			return { url: aberta.url, provedor: this.provaDeVida.nome }
		})
	}
}
