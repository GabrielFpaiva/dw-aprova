import { EstadoCivil, TipoRenda } from '@cliente/enums'
import type { ApplicationErrors as ClienteApplicationErrors } from '@cliente/errors'
import { escopoDe } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import type { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import { alcanca, arquivoDaVaga, checklistDoCliente, type ItemDoChecklist } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import {
	AcessoDocumentoRepository,
	DocumentoPersonalizadoRepository,
	DocumentoRepository,
} from '@documento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PreAnaliseRepository } from '@pre-analise/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { abertasDoCliente } from './abertasDoCliente'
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
	/** A vaga do documento personalizado (task 89): o nome e a descrição que a tela escreve no lugar do tipo. */
	personalizado: z.object({ id: z.string(), nome: z.string(), descricao: z.string() }).nullable(),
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
		personalizado: documento.personalizado
			? {
					id: documento.personalizado.id.value,
					nome: documento.personalizado.nome,
					descricao: documento.personalizado.descricao,
				}
			: null,
	}
}

/**
 * O motivo em vez de um booleano — a mesma decisão de `AcessoAoDocumento`, e pelo mesmo
 * motivo: a B09 precisa da diferença entre "acesso expirou, peça ao Gerente" e "você não tem
 * nada a ver com este cliente".
 */
const MotivoDeAcessoSchema = z.discriminatedUnion('alcanca', [
	z.object({
		alcanca: z.literal(true),
		porque: z.enum([
			'GERENTE',
			'NEGOCIACAO_ABERTA',
			'DENTRO_DO_PRAZO',
			'CONCESSAO',
			'CARTEIRA',
			'ATRIBUIDO',
			'PRE_ANALISE',
			'PROPRIO',
		]),
	}),
	z.object({
		alcanca: z.literal(false),
		porque: z.enum(['PRAZO_EXPIRADO', 'FORA_DE_ESCOPO']),
	}),
])

const ItemSchema = z.object({
	tipo: z.enum(TipoDocumento),
	/**
	 * `revisadoPorNome` é o que a B09 escreve em "aprovado por …": `revisadoPor` é o id, e o id na
	 * tela foi o item 6 do anexo B. Nulo sem revisão, ou se a pessoa não existe mais na equipe.
	 * `anexadoPorNome`, o mesmo para quem anexou pelo Hub: corretor ou Gerente (segunda review da #201).
	 */
	documento: DocumentoResumoSchema.extend({
		revisadoPorNome: z.string().nullable(),
		anexadoPorNome: z.string().nullable(),
	}).nullable(),
	/** Nulo quando não há documento — não existe acesso a motivar quando não há o quê ver. */
	acesso: MotivoDeAcessoSchema.nullable(),
	/**
	 * Até quando o corretor da negociação deste documento o alcança — a data gravada no
	 * encerramento. Nula com a negociação aberta ou sem negociação. A B09 escreve "Acesso até
	 * 25/10" e "acesso expirou em 01/09" com ela, em vez de um "30 dias" fixo que o prazo
	 * editável da G05 faria mentir. O nome termina em `Em` para o site revivê-la como data.
	 */
	acessoTerminaEm: z.date().nullable(),
})

/**
 * A vaga de um documento personalizado (task 89): o nome e a descrição que alguém pediu, quem pediu e
 * quando, e o arquivo dela (`arquivoDaVaga`) com o mesmo acesso das outras linhas. `documento` nulo é o
 * pedido pendente.
 */
const PersonalizadoSchema = ItemSchema.omit({ tipo: true }).extend({
	id: z.string(),
	nome: z.string(),
	descricao: z.string(),
	negociacaoId: z.string(),
	pedidoPorNome: z.string().nullable(),
	pedidoEm: z.date(),
	/**
	 * Task 97: o pedido da negociação ativa que quem lê pediu (ou qualquer um, para o Gerente), sem
	 * nenhum documento apontando para a vaga, nem um envio parado. A B09 e a D05 oferecem "Cancelar pedido".
	 */
	podeCancelar: z.boolean(),
})

export const ListarDocumentosDoClienteOutputSchema = z.object({
	/** Quem é o dono da ficha: a B09 escreve "Documentos de Ana Paula Santos" no título. */
	cliente: z.object({ id: z.string(), nome: z.string() }),
	/**
	 * As duas levas (spec `2026-09-28-documentos-em-duas-levas-design.md`), cada uma com as suas
	 * vagas e o seu "X de Y aprovados". O contador sai da mesma lista que a tela mostra.
	 */
	levas: z.array(
		z.object({
			leva: z.enum(['PRIMEIRA', 'SEGUNDA']),
			itens: z.array(ItemSchema),
			aprovados: z.number(),
			/** Soma das vagas: a primeira leva de quem tem renda formal é 4 (dois contracheques). */
			exigidos: z.number(),
		}),
	),
	/**
	 * Documentos vivos que não ocupam vaga: tipo que a regra não pede a este cliente, excedente de um
	 * tipo, de negociação anterior. Aparecem, não contam no "X de Y". Ao corretor, sem os de negociação
	 * anterior cujo tipo tem vaga (`foraDasVagasVisiveis`); os outros papéis veem todos.
	 */
	outros: z.array(ItemSchema),
	/**
	 * Os documentos personalizados (task 89), fora das levas e dos `outros`: toda vaga com arquivo, e o
	 * pedido pendente só da negociação ativa (na encerrada não há mais onde anexar). Não contam no "X de Y".
	 */
	personalizados: z.array(PersonalizadoSchema),
	/** A renda declarada; nula enquanto ninguém declarou, e aí a primeira leva sai sem contracheque. */
	renda: z.object({ tipo: z.enum(TipoRenda), valorMensalCentavos: z.number().nullable() }).nullable(),
	/** O estado civil declarado (task 105): decide a certidão da segunda leva; nulo, a leva sai sem certidão. */
	estadoCivil: z.enum(EstadoCivil).nullable(),
	/** O tamanho máximo por arquivo que vale agora, em MB: a B09 escreve "até N MB" com ele. */
	limiteDeArquivoMb: z.number(),
	/**
	 * A negociação ativa do cliente, onde o anexo do corretor pendura. A B09 não pode deduzi-la dos
	 * documentos: o cliente que só tem documentos do onboarding não tem nenhum com negociação.
	 */
	negociacaoAtivaId: z.string().nullable(),
	/**
	 * Se a negociação ativa já tem correspondente. O anexo só avisa alguém quando tem
	 * (`documentoParaRevisar`, em `shared/notificacao/regras.ts`): antes disso a B09 não diz
	 * "o correspondente foi avisado".
	 */
	correspondenteNaNegociacao: z.boolean(),
	/**
	 * Quem o anexo de quem lê avisa (task 48), pelo critério da notificação (`responsavelOuGerentes`,
	 * menos o autor, que o `derivar` tira): o correspondente ativo; com ele inativo, os Gerentes ativos
	 * além de quem lê, ou `NINGUEM` se não houver; nulo sem correspondente. A B09 dizia "o
	 * correspondente foi avisado" com a conta dele desativada.
	 */
	avisoDoAnexo: z.enum(['CORRESPONDENTE', 'GERENTE', 'NINGUEM']).nullable(),
	/**
	 * O telefone completo, para o WhatsApp do cabeçalho da B09 (fase 1E). Só chega a quem passou no
	 * gate do cliente (`findNoEscopo`), como o resto da tela.
	 */
	telefone: z.string().nullable(),
})

/**
 * A B09 inteira: as duas levas com as vagas exigidas para a renda do cliente, o documento vivo de
 * cada vaga (ou nenhum), quantos já foram aprovados, os documentos de fora da regra e, por
 * documento, se este leitor ainda alcança e por quê.
 */
@injectable()
export class ListarDocumentosDoCliente extends Handler<
	typeof ListarDocumentosDoClienteInputSchema,
	typeof ListarDocumentosDoClienteOutputSchema
> {
	readonly name = 'listar_documentos_do_cliente'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR, Papel.CORRESPONDENTE] as const
	readonly inputSchema = ListarDocumentosDoClienteInputSchema
	readonly outputSchema = ListarDocumentosDoClienteOutputSchema

	constructor(
		private readonly documentos: DocumentoRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly clientes: ClienteRepository,
		private readonly acessos: AcessoDocumentoRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly vagas: DocumentoPersonalizadoRepository,
		private readonly preAnalises: PreAnaliseRepository,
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
		const vagasDoCliente = await this.vagas.findDoCliente(input.id, ctx.tx)
		const renda = cliente.renda?.tipo ?? null
		const nomes = await this.usuarios.nomesPorId(
			[
				...documentosDoCliente.flatMap(d => [
					...(d.revisadoPor ? [d.revisadoPor.value] : []),
					...(d.anexadoPor ? [d.anexadoPor.value] : []),
				]),
				...vagasDoCliente.map(v => v.criadoPor.value),
			],
			ctx.tx,
		)
		const negociacaoAtiva = await this.negociacoes.findAtivaDoCliente(cliente.id.value, ctx.tx)
		const negociacaoAtivaId = negociacaoAtiva?.id.value ?? null
		const avisoDoAnexo = await this.avisoDoAnexo(negociacaoAtiva?.correspondenteId?.value ?? null, ctx)

		/**
		 * `FORA_DE_ESCOPO` fica na lista como um item, não vira exceção como em
		 * `carregarNoAlcance`: o cliente já passou pelo gate acima, e a lista dele pode
		 * legitimamente cruzar documento de outra negociação — é exatamente essa linha,
		 * com o motivo explícito, que a nota 2 do desenho da B09 pede.
		 */
		const comAcesso = (itens: ItemDoChecklist[]) =>
			Promise.all(
				itens.map(async item => {
					if (!item.documento)
						return { tipo: item.tipo, documento: null, acesso: null, acessoTerminaEm: null }
					const contexto = await contextoDoDocumento(
						this.negociacoes,
						this.acessos,
						this.preAnalises,
						item.documento,
						cliente.corretorId?.value ?? null,
						usuario.id,
						ctx.tx,
					)
					const motivo = alcanca(usuario, contexto)
					return {
						tipo: item.tipo,
						documento: {
							...paraResumo(item.documento),
							revisadoPorNome: nomes.get(item.documento.revisadoPor?.value ?? '') ?? null,
							anexadoPorNome: nomes.get(item.documento.anexadoPor?.value ?? '') ?? null,
						},
						acesso: motivo,
						/** Prazo de negociação alheia não é da conta de quem lê: só o motivo vai. */
						acessoTerminaEm:
							!motivo.alcanca && motivo.porque === 'FORA_DE_ESCOPO' ? null : contexto.acessoDoCorretorAte,
					}
				}),
			)

		/**
		 * As devoluções que nenhum reenvio fechou, com o mesmo pareamento da fila de correções: o
		 * recorte é o cliente inteiro (as negociações que aparecem nos documentos dele e o onboarding).
		 */
		const abertas = await abertasDoCliente(this.documentos, cliente.id.value, documentosDoCliente, ctx.tx)
		/**
		 * A mesma regra da contagem da aba Documentos (B16, B08): `checklistDoCliente`. O corretor não vê
		 * os de negociação anterior que a vaga atual já pede; o Gerente vê todos (task 54 — o filtro
		 * morava no site, e a contagem da API não o conhecia).
		 */
		const checklist = checklistDoCliente({
			renda,
			estadoCivil: cliente.estadoCivil,
			documentos: documentosDoCliente,
			negociacaoAtivaId,
			abertas,
			veTudo: usuario.papel !== Papel.CORRETOR,
		})
		const levas = await Promise.all(
			checklist.levas.map(async ({ leva, exigidas, vagas }) => {
				const itens = await comAcesso(vagas)
				return {
					leva,
					itens,
					aprovados: itens.filter(i => i.documento?.situacao === SituacaoDocumento.APROVADO).length,
					exigidos: exigidas.reduce((total, e) => total + e.quantidade, 0),
				}
			}),
		)

		const arquivos = documentosDoCliente.map(d => ({
			documento: d,
			personalizadoId: d.personalizado?.id.value ?? null,
			situacao: d.situacao,
			estaVivo: d.estaVivo,
		}))
		const personalizados = await Promise.all(
			vagasDoCliente.flatMap(vaga => {
				const arquivo = arquivoDaVaga(vaga.id.value, arquivos)?.documento ?? null
				if (!arquivo && vaga.negociacaoId.value !== negociacaoAtivaId) return []
				return [
					(async () => {
						const [item] = await comAcesso([{ tipo: TipoDocumento.PERSONALIZADO, documento: arquivo }])
						const { tipo: _, ...linha } = item as NonNullable<typeof item>
						return {
							...linha,
							id: vaga.id.value,
							nome: vaga.nome,
							descricao: vaga.descricao,
							negociacaoId: vaga.negociacaoId.value,
							pedidoPorNome: nomes.get(vaga.criadoPor.value) ?? null,
							pedidoEm: vaga.criadoEm,
							podeCancelar:
								vaga.negociacaoId.value === negociacaoAtivaId &&
								(vaga.criadoPor.value === usuario.id || usuario.papel === Papel.GERENTE) &&
								!documentosDoCliente.some(d => d.personalizado?.id.value === vaga.id.value),
						}
					})(),
				]
			}),
		)

		return {
			cliente: { id: cliente.id.value, nome: cliente.nome ?? 'Cliente sem nome' },
			levas,
			outros: await comAcesso(checklist.outros),
			personalizados,
			renda: cliente.renda?.props() ?? null,
			estadoCivil: cliente.estadoCivil,
			limiteDeArquivoMb: await limiteDeArquivoVigenteMb(ctx.tx),
			negociacaoAtivaId,
			correspondenteNaNegociacao: Boolean(negociacaoAtiva?.correspondenteId),
			avisoDoAnexo,
			telefone: cliente.telefone,
		}
	}

	private async avisoDoAnexo(
		correspondenteId: string | null,
		ctx: ExecutionContext,
	): Promise<'CORRESPONDENTE' | 'GERENTE' | 'NINGUEM' | null> {
		if (!correspondenteId) return null
		const correspondente = await this.usuarios.findById(correspondenteId, ctx.tx)
		if (correspondente?.ativo) return 'CORRESPONDENTE'
		const gerentes = await this.usuarios.gerentesAtivos(ctx.tx)
		return gerentes.some(id => id !== ctx.usuario?.id) ? 'GERENTE' : 'NINGUEM'
	}
}
