// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { ApplicationErrors } from '@documento/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessosDoCorrespondente, UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProcessoCaixaRepository } from '@financiamento/repositories'
import type { DomainErrors as JornadaDomainErrors, ApplicationErrors as JornadaErrors } from '@jornada/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { reavaliarPreAnalise } from '@pre-analise/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { RECEBEM_COMPROVANTE } from './EnviarDocumentoDoOnboarding'
import { verificarArquivoEnviado } from './verificarArquivoEnviado'

const InputSchema = z.object({ id: z.uuid() })
const OutputSchema = z.object({ situacao: z.enum(SituacaoDocumento), documentosEnviados: z.number() })

function doCliente(documento: Documento | null, clienteId: string): Documento {
	if (
		!documento ||
		documento.clienteId.value !== clienteId ||
		documento.negociacaoId !== null ||
		documento.origem !== OrigemDocumento.APP
	) {
		throw new BaseError<ApplicationErrors>('DOCUMENTO_NAO_ENCONTRADO')
	}
	return documento
}

@injectable()
export class ConfirmarDocumentoDoOnboarding extends Handler<typeof InputSchema, typeof OutputSchema> {
	readonly name = 'confirmar_documento_do_onboarding'
	readonly auditoria = 'registra'
	override readonly publico = true
	readonly inputSchema = InputSchema
	readonly outputSchema = OutputSchema
	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly jornadas: JornadaRepository,
		private readonly storage: DocumentoStorage,
		private readonly clientes: ClienteRepository,
		private readonly preAnalises: PreAnaliseRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly processosCaixa: ProcessoCaixaRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly processosDoCorrespondente: ProcessosDoCorrespondente,
	) {
		super()
	}

	/**
	 * A pré-análise do cliente (task 106.5, E-4), antes do `auditar`: o documento novo aguardando pode reabrir a que
	 * encerrou (o reenvio depois de devolvido). O confirmar roda antes do envio para análise, então só reavalia a que já
	 * existe: sem linha, a pré-análise não nasce aqui, nasce no `POST /jornada/analise` (decisão do consultor, 22/10,
	 * opção C), e a trilha não leva `preAnalise`.
	 */
	private async reavaliarSeExiste(clienteId: string, tx: Transaction) {
		if ((await this.preAnalises.findDoCliente(clienteId, tx)) === null) return undefined
		const { correspondenteAntes, correspondenteDepois } = await reavaliarPreAnalise(
			{
				documentos: this.documentos,
				negociacoes: this.negociacoes,
				processosCaixa: this.processosCaixa,
				jornadas: this.jornadas,
				preAnalises: this.preAnalises,
				usuarios: this.usuarios,
				processosDoCorrespondente: this.processosDoCorrespondente,
			},
			clienteId,
			tx,
		)
		return { correspondenteAntes, correspondenteDepois }
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const clienteId = ctx.clienteId
		if (!clienteId) throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		const documento = doCliente(await this.documentos.findById(input.id, ctx.tx), clienteId)
		await verificarArquivoEnviado(this.storage, documento)

		return this.withTransaction(ctx, async tx => {
			// Trava o documento para evitar contagem duplicada e a jornada para não perder incrementos.
			const atual = doCliente(await this.documentos.findByIdForUpdate(input.id, tx), clienteId)
			const jornada = await this.jornadas.findByClienteIdForUpdate(clienteId, tx)
			if (!jornada) throw new BaseError<JornadaErrors>('JORNADA_NAO_ENCONTRADA')
			const confirmaAgora = atual.situacao === SituacaoDocumento.ENVIANDO
			if (confirmaAgora) {
				if (atual.tipo === TipoDocumento.COMPROVANTE_RESIDENCIA) {
					// o comprovante não entra na contagem da jornada; só precisa da jornada no passo dos documentos
					if (!RECEBEM_COMPROVANTE.has(jornada.estado))
						throw new BaseError<JornadaDomainErrors>('TRANSICAO_INVALIDA', { estado: jornada.estado })
				} else {
					// sem renda, o envio já teria sido recusado (task 29, frente 2): a confirmação recusa igual
					const renda = (await this.clientes.findById(clienteId, tx))?.renda?.tipo
					if (!renda) throw new BaseError<JornadaDomainErrors>('TIPO_RENDA_NAO_ESCOLHIDO')
					jornada.registrarDocumentoDeRenda()
					await this.jornadas.save(jornada, tx)
				}
				atual.confirmarEnvio()
				await this.documentos.save(atual, tx)
			}
			const preAnalise = await this.reavaliarSeExiste(clienteId, tx)
			// A repetição não muda nada, mas é uma confirmação que o cliente mandou: registrada, marcada.
			await this.auditar(tx, ctx, {
				entidade: 'documento',
				entidadeId: atual.id.value,
				clienteId: clienteId,
				dados: {
					tipo: atual.tipo,
					situacao: atual.situacao,
					retomada: !confirmaAgora,
					...(preAnalise ? { preAnalise } : {}),
				},
			})
			return { situacao: atual.situacao, documentosEnviados: jornada.documentosEnviados }
		})
	}
}
