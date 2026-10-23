import type { ApplicationErrors as ClienteApplicationErrors } from '@cliente/errors'
import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import {
	EventoDoHistorico,
	FinalidadeDownload,
	OrigemDocumento,
	SituacaoDocumento,
	TipoDocumento,
} from '@documento/enums'
import { alcanca, chaveDoPareamento, ehAcesso, eventoDoHistorico, vagasDoHistorico } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository, TrilhaDosDocumentos } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { contextoDoDocumento } from './carregarNoAlcance'

export const HistoricoDosDocumentosInputSchema = z.object({ id: z.uuid() })

export const EventoDoHistoricoSchema = z.object({
	id: z.string(),
	documentoId: z.string(),
	tipo: z.enum(TipoDocumento),
	/** O reenvio é outro documento, com a tentativa seguinte: é o que a tela chama de "reanexado". */
	tentativa: z.number(),
	/**
	 * O id do documento que abriu a vaga deste (`vagasDoHistorico`): a tela conta uma linha do tempo
	 * por vaga. Dois contracheques são duas vagas; o reenvio de um devolvido segue na vaga dele.
	 */
	vaga: z.string(),
	evento: z.enum(EventoDoHistorico),
	em: z.date(),
	/** Nulo quando quem agiu foi o cliente (pelo app) ou o sistema (a rotina): `autorTipo` diz qual. */
	autor: z.object({ nome: z.string().nullable(), papel: z.string().nullable() }).nullable(),
	autorTipo: z.enum(['USUARIO', 'CLIENTE', 'SISTEMA']),
	/** Quem lê é quem agiu: a tela escreve "você". */
	doLeitor: z.boolean(),
	/** Só na correção solicitada: o motivo que o correspondente escreveu, como a linha da B09 já mostra. */
	motivo: z.string().nullable(),
	/** Só no download: a opção da C07. A descrição livre não vem. */
	finalidade: z.enum(FinalidadeDownload).nullable(),
})

export const HistoricoDosDocumentosOutputSchema = z.object({
	eventos: z.array(EventoDoHistoricoSchema),
	/**
	 * Quantos documentos do cliente ficaram de fora por estarem fora do alcance de quem lê (negociação
	 * de outro corretor, ou com o prazo de acesso vencido). A B09 lista essas linhas, e o histórico
	 * sem eles não pode dizer "nenhum documento" (revisar-pr da #150). Para o Gerente, zero.
	 */
	foraDoAlcance: z.number(),
})

/**
 * A linha do tempo dos documentos do cliente na B09 (task 14): por documento, anexado, enviado no
 * app, aprovado, correção solicitada, abandonado, e os acessos — lidos da auditoria.
 *
 * O recorte é o da B09. O corretor passa pelo mesmo gate do cliente (`findNoEscopo`: fora da carteira
 * responde como inexistente) e só vê a trilha dos documentos que ele ainda alcança (`alcanca`): o de
 * negociação de outro corretor, ou com o prazo expirado, não conta a história a ele — é o mesmo corte
 * que tira o "Abrir" da linha. O Gerente vê todos, só leitura (decisão 11).
 *
 * Os acessos (abrir, baixar) aparecem só quando quem acessou foi um corretor, e para o corretor só os
 * dele: o registro de quem mais abriu é da auditoria (A12, C07), que é do Gerente. O correspondente não
 * lê a B09.
 */
@injectable()
export class HistoricoDosDocumentos extends Handler<
	typeof HistoricoDosDocumentosInputSchema,
	typeof HistoricoDosDocumentosOutputSchema
> {
	readonly name = 'historico_dos_documentos'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = HistoricoDosDocumentosInputSchema
	readonly outputSchema = HistoricoDosDocumentosOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly trilha: TrilhaDosDocumentos,
		private readonly preAnalises: PreAnaliseRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser
		const cliente = await this.clientes.findNoEscopo(input.id, escopoDe(usuario), ctx.tx)
		if (!cliente) throw new BaseError<ClienteApplicationErrors>('CLIENTE_NAO_ENCONTRADO')

		const todos = await this.documentos.findDoCliente(cliente.id.value, ctx.tx)
		/**
		 * O contexto de acesso só depende da negociação do documento (o cliente é um só): é lido uma
		 * vez por negociação, não uma por tentativa (review da #150). Cada correção e cada reenvio é um
		 * documento novo, e uma volta ao banco por documento crescia com o histórico.
		 */
		const alcancePorNegociacao = new Map<string | null, boolean>()
		for (const documento of todos) {
			const chave = documento.negociacaoId?.value ?? null
			if (alcancePorNegociacao.has(chave)) continue
			const contexto = await contextoDoDocumento(
				this.negociacoes,
				this.acessos,
				this.preAnalises,
				documento,
				cliente.corretorId?.value ?? null,
				usuario.id,
				ctx.tx,
			)
			alcancePorNegociacao.set(chave, alcanca(usuario, contexto).alcanca)
		}
		const porId = new Map(
			todos.filter(d => alcancePorNegociacao.get(d.negociacaoId?.value ?? null)).map(d => [d.id.value, d]),
		)

		const linhas = await this.trilha.linhas(cliente.id.value, [...porId.keys()], ctx.tx)
		const vagas = vagasDoHistorico(
			[...porId.values()].map(d => ({
				id: d.id.value,
				// o personalizado (task 89) pareia pela vaga, não pelo tipo (Codex na #222)
				tipo: chaveDoPareamento(d.tipo, d.personalizado?.id.value),
				comNegociacao: d.negociacaoId !== null,
				// a mesma origem do `devolucoesEmAberto` (revisor da #299)
				doApp: d.origem === OrigemDocumento.APP && d.negociacaoId === null,
				situacao: d.situacao,
				criadoEm: d.enviadoEm.getTime(),
				devolvidoEm: d.situacao === SituacaoDocumento.DEVOLVIDO ? (d.revisadoEm?.getTime() ?? null) : null,
				// do documento, no relógio da aplicação como `criadoEm` — e não o `em` da trilha, que é o
				// `defaultNow()` do banco, outro relógio (revisar-pr da #150)
				abandonadoEm: d.abandonadoEm?.getTime() ?? null,
			})),
		)

		const eventos: this['output']['eventos'] = []
		for (const linha of linhas) {
			const evento = eventoDoHistorico(linha)
			const documento = porId.get(linha.documentoId)
			if (!evento || !documento) continue
			const doLeitor = linha.autorTipo === 'USUARIO' && linha.autorId === usuario.id
			if (ehAcesso(evento)) {
				// o papel da época: o que o corretor de hoje abriu quando era Gerente ou correspondente não é
				// acesso de corretor (segundo review da #150)
				const doCorretor = linha.autorPapel === Papel.CORRETOR
				if (usuario.papel === Papel.CORRETOR ? !(doLeitor && doCorretor) : !doCorretor) continue
			}
			eventos.push({
				id: linha.id,
				documentoId: linha.documentoId,
				tipo: documento.tipo,
				tentativa: documento.tentativa,
				vaga: vagas.get(linha.documentoId) ?? linha.documentoId,
				evento,
				em: linha.em,
				autor: linha.autorTipo === 'USUARIO' ? { nome: linha.autorNome, papel: linha.autorPapel } : null,
				autorTipo: linha.autorTipo,
				doLeitor,
				motivo: evento === EventoDoHistorico.CORRECAO_SOLICITADA ? linha.motivo : null,
				finalidade:
					evento === EventoDoHistorico.BAIXADO && linha.finalidade
						? (linha.finalidade as FinalidadeDownload)
						: null,
			})
		}
		return { eventos, foraDoAlcance: todos.length - porId.size }
	}
}
