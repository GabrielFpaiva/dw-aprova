import type { ApplicationErrors as ErrosDoCliente } from '@cliente/errors'
import { alcanca, escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { primeiraLevaDoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada } from '@jornada/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository, LeiturasDaPreAprovacao } from '@jornada/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const ObterPreAprovacaoInputSchema = z.object({ clienteId: z.uuid() })
export const ObterPreAprovacaoOutputSchema = z.object({
	clienteId: z.string(),
	nome: z.string().nullable(),
	/** O WhatsApp do cliente em análise (task 119, C-D5): o Hub o mostra no bloco; nulo quando ele não informou. */
	telefone: z.string().nullable(),
	estado: z.enum(EstadoJornada),
	documentos: z.array(
		z.object({
			id: z.string(),
			tipo: z.enum(TipoDocumento),
			situacao: z.enum(SituacaoDocumento),
			nomeArquivo: z.string(),
			enviadoEm: z.date(),
			motivoDevolucao: z.string().nullable(),
			/** O "Aprovar" do corretor só confere: a hora da conferência, e o documento segue esperando o correspondente. */
			conferidoPeloCorretorEm: z.date().nullable(),
		}),
	),
	devolvidos: z.array(z.object({ tipo: z.enum(TipoDocumento), motivo: z.string().nullable() })),
	recusa: z.object({ em: z.date(), motivo: z.string() }).nullable(),
	/** Em análise: quando a leva foi mandada (a régua da fila). */
	enviadaEm: z.date().nullable(),
	podeRevisar: z.boolean(),
	podeRecusar: z.boolean(),
	podeLiberar: z.boolean(),
	/** Sem corretor que confira ninguém revisa (J1; a carteira da Gerente também, task 118): o Hub diz "Atribua um corretor para revisar" e leva ao envio do lead. */
	semCorretor: z.boolean(),
	leadId: z.string().nullable(),
})

/**
 * O bloco "Pré-aprovação do app" da ficha do cliente (task 29, frente 4; plano P4). Quem revisa é o corretor da
 * carteira (R1); o Gerente lê, recusa e libera a recusada (R3). Fora da carteira responde como o `ObterCliente`:
 * não existe. O cliente sem corretor (J1) não tem quem revise: o Gerente vê o lead para atribuir um.
 */
@injectable()
export class ObterPreAprovacao extends Handler<
	typeof ObterPreAprovacaoInputSchema,
	typeof ObterPreAprovacaoOutputSchema
> {
	readonly name = 'obter_pre_aprovacao'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = ObterPreAprovacaoInputSchema
	readonly outputSchema = ObterPreAprovacaoOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly jornadas: JornadaRepository,
		private readonly documentos: DocumentoRepository,
		private readonly leituras: LeiturasDaPreAprovacao,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const cliente = await this.clientes.findById(input.clienteId, ctx.tx)
		const jornada = cliente ? await this.jornadas.findByClienteId(cliente.id.value, ctx.tx) : null
		const corretorId = cliente?.corretorId?.value ?? null
		if (!cliente || !jornada || !alcanca(escopoDe(usuario), corretorId)) {
			throw new BaseError<ErrosDoCliente>('CLIENTE_NAO_ENCONTRADO')
		}

		const leva = primeiraLevaDoApp(
			await this.documentos.findDoCliente(cliente.id.value, ctx.tx),
			cliente.renda?.tipo ?? null,
		)
		const emAnalise = jornada.estado === EstadoJornada.EM_ANALISE
		const recusada = jornada.estado === EstadoJornada.RECUSADA
		// sem dono ativo que confira (corretor, ou a Gerente no modo corretor, task 118 D-5), falta um corretor, como no J1
		const semCorretorQueConfira = corretorId === null || !(await this.leituras.ehCorretor(corretorId))
		return {
			clienteId: cliente.id.value,
			nome: cliente.nome,
			telefone: cliente.telefone,
			estado: jornada.estado,
			// o conjunto vigente e os devolvidos que esperam o reenvio, na vaga deles (o Hub mostra os dois)
			documentos: [...leva.vigentes, ...leva.devolvidosNaLeva].map(d => ({
				id: d.id.value,
				tipo: d.tipo,
				situacao: d.situacao,
				nomeArquivo: d.nomeArquivo,
				enviadoEm: d.enviadoEm,
				motivoDevolucao: d.motivoDevolucao,
				conferidoPeloCorretorEm: d.conferidoPeloCorretorEm,
			})),
			devolvidos: leva.devolvidos,
			recusa: recusada ? await this.leituras.ultimaRecusa(cliente.id.value) : null,
			// a mesma régua do "enviada em" da fila
			enviadaEm: emAnalise ? await this.leituras.enviadaEm(cliente.id.value) : null,
			podeRevisar: emAnalise && usuario.papel === Papel.CORRETOR && corretorId === usuario.id,
			podeRecusar: emAnalise,
			podeLiberar: recusada && usuario.papel === Papel.GERENTE,
			semCorretor: semCorretorQueConfira,
			leadId: semCorretorQueConfira ? await this.leituras.leadDoCliente(cliente.id.value) : null,
		}
	}
}
