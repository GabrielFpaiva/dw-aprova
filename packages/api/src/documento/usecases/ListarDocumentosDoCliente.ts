import type { ApplicationErrors as ClienteApplicationErrors } from '@cliente/errors'
import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { EXIGIDOS_NO_PROCESSO, OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { alcanca, montarChecklist } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AcessoDocumentoRepository, DocumentoRepository } from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { contextoDoDocumento } from './carregarNoAlcance'

export const ListarDocumentosDoClienteInputSchema = z.object({ id: z.uuid() })

/**
 * A ficha de um documento, sem o que é interno da entidade. Reusado por `ObterDocumento` e
 * pelas duas filas — quatro usecases perguntando "como é um documento na saída" com um
 * schema só evita que um deles esqueça um campo que os outros três mandam.
 */
export const DocumentoResumoSchema = z.object({
	id: z.string(),
	clienteId: z.string(),
	negociacaoId: z.string().nullable(),
	tipo: z.enum(TipoDocumento),
	origem: z.enum(OrigemDocumento),
	situacao: z.enum(SituacaoDocumento),
	nomeArquivo: z.string(),
	contentType: z.string(),
	tamanhoBytes: z.number(),
	tentativa: z.number(),
	anexadoPor: z.string().nullable(),
	revisadoPor: z.string().nullable(),
	revisadoEm: z.date().nullable(),
	motivoDevolucao: z.string().nullable(),
	enviadoEm: z.date(),
})

export function paraResumo(documento: Documento): z.infer<typeof DocumentoResumoSchema> {
	return {
		id: documento.id.value,
		clienteId: documento.clienteId.value,
		negociacaoId: documento.negociacaoId?.value ?? null,
		tipo: documento.tipo,
		origem: documento.origem,
		situacao: documento.situacao,
		nomeArquivo: documento.nomeArquivo,
		contentType: documento.contentType,
		tamanhoBytes: documento.tamanhoBytes,
		tentativa: documento.tentativa,
		anexadoPor: documento.anexadoPor?.value ?? null,
		revisadoPor: documento.revisadoPor?.value ?? null,
		revisadoEm: documento.revisadoEm,
		motivoDevolucao: documento.motivoDevolucao,
		enviadoEm: documento.enviadoEm,
	}
}

/**
 * O motivo em vez de um booleano — a mesma decisão de `AcessoAoDocumento`, e pelo mesmo
 * motivo: a B09 precisa da diferença entre "acesso expirou, peça ao admin" e "você não tem
 * nada a ver com este cliente".
 */
const MotivoDeAcessoSchema = z.discriminatedUnion('alcanca', [
	z.object({
		alcanca: z.literal(true),
		porque: z.enum([
			'ADMIN',
			'NEGOCIACAO_ABERTA',
			'DENTRO_DO_PRAZO',
			'CONCESSAO',
			'CARTEIRA',
			'ATRIBUIDO',
			'PROPRIO',
		]),
	}),
	z.object({
		alcanca: z.literal(false),
		porque: z.enum(['PRAZO_EXPIRADO', 'FORA_DE_ESCOPO']),
	}),
])

export const ListarDocumentosDoClienteOutputSchema = z.object({
	/** Quem é o dono da ficha: a B09 escreve "Documentos de Ana Paula Santos" no título. */
	cliente: z.object({ id: z.string(), nome: z.string() }),
	itens: z.array(
		z.object({
			tipo: z.enum(TipoDocumento),
			documento: DocumentoResumoSchema.nullable(),
			/** Nulo quando não há documento — não existe acesso a motivar quando não há o quê ver. */
			acesso: MotivoDeAcessoSchema.nullable(),
			/**
			 * Até quando o corretor da negociação deste documento o alcança — a data gravada no
			 * encerramento. Nula com a negociação aberta ou sem negociação. A B09 escreve "Acesso até
			 * 25/10" e "acesso expirou em 01/09" com ela, em vez de um "30 dias" fixo que o prazo
			 * editável da G05 faria mentir. O nome termina em `Em` para o site revivê-la como data.
			 */
			acessoTerminaEm: z.date().nullable(),
		}),
	),
	aprovados: z.number(),
	exigidos: z.number(),
	/** O tamanho máximo por arquivo que vale agora, em MB: a B09 escreve "até N MB" com ele. */
	limiteDeArquivoMb: z.number(),
	/**
	 * A negociação ativa do cliente, onde o anexo do corretor pendura. A B09 não pode deduzi-la dos
	 * documentos: o cliente que só tem documentos do onboarding não tem nenhum com negociação.
	 */
	negociacaoAtivaId: z.string().nullable(),
	/**
	 * O telefone completo, para o WhatsApp do cabeçalho da B09 (fase 1E). Só chega a quem passou no
	 * gate do cliente (`findNoEscopo`), como o resto da tela.
	 */
	telefone: z.string().nullable(),
})

/**
 * A B09 inteira: o checklist dos exigidos, o documento vivo de cada um (ou nenhum), quantos
 * já foram aprovados e, por documento, se este leitor ainda alcança e por quê.
 */
@injectable()
export class ListarDocumentosDoCliente extends Handler<
	typeof ListarDocumentosDoClienteInputSchema,
	typeof ListarDocumentosDoClienteOutputSchema
> {
	readonly name = 'listar_documentos_do_cliente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.ADMIN_GERAL, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarDocumentosDoClienteInputSchema
	readonly outputSchema = ListarDocumentosDoClienteOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly acessos: AcessoDocumentoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		/**
		 * O mesmo gate de `ObterCliente`: fora do escopo responde igual a não existir, para
		 * não confirmar a um corretor estranho que aquele CPF é cliente de outra carteira.
		 * É a porta de entrada da tela — o motivo por documento, abaixo, é outra pergunta.
		 */
		const cliente = await this.clientes.findNoEscopo(input.id, escopoDe(usuario), ctx.tx)
		if (!cliente) {
			throw new BaseError<ClienteApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
		}

		const documentosDoCliente = await this.documentos.findDoCliente(input.id, ctx.tx)
		const checklist = montarChecklist(EXIGIDOS_NO_PROCESSO, documentosDoCliente)

		const itens = await Promise.all(
			checklist.map(async item => {
				if (!item.documento) return { tipo: item.tipo, documento: null, acesso: null, acessoTerminaEm: null }

				/**
				 * `FORA_DE_ESCOPO` fica na lista como um item, não vira exceção como em
				 * `carregarNoAlcance`: o cliente já passou pelo gate acima, e a lista dele pode
				 * legitimamente cruzar documento de outra negociação — é exatamente essa linha,
				 * com o motivo explícito, que a nota 2 do desenho da B09 pede.
				 */
				const contexto = await contextoDoDocumento(
					this.negociacoes,
					this.acessos,
					item.documento,
					cliente.corretorId?.value ?? null,
					usuario.id,
					ctx.tx,
				)
				const motivo = alcanca(usuario, contexto)
				return {
					tipo: item.tipo,
					documento: paraResumo(item.documento),
					acesso: motivo,
					/** Prazo de negociação alheia não é da conta de quem lê: só o motivo vai. */
					acessoTerminaEm:
						!motivo.alcanca && motivo.porque === 'FORA_DE_ESCOPO' ? null : contexto.acessoDoCorretorAte,
				}
			}),
		)

		const tiposExigidos = new Set(EXIGIDOS_NO_PROCESSO)
		const aprovados = checklist.filter(
			item => tiposExigidos.has(item.tipo) && item.documento?.situacao === SituacaoDocumento.APROVADO,
		).length

		return {
			cliente: { id: cliente.id.value, nome: cliente.nome ?? 'Cliente sem nome' },
			itens,
			aprovados,
			exigidos: EXIGIDOS_NO_PROCESSO.length,
			limiteDeArquivoMb: await limiteDeArquivoVigenteMb(ctx.tx),
			negociacaoAtivaId:
				(await this.negociacoes.findAtivaDoCliente(cliente.id.value, ctx.tx))?.id.value ?? null,
			telefone: cliente.telefone,
		}
	}
}
