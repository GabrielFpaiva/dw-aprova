import { Empreendimento, Unidade } from '@estoque/entities'
import { EstadoUnidade } from '@estoque/enums'
import type { ApplicationErrors, DomainErrors } from '@estoque/errors'
import {
	chavesDaGaleria,
	galeriaKey,
	PREFIXO_DA_FOTO,
	parcelaAceita,
	urlsDaGaleria,
	urlsPublicasDaGaleria,
	valorDaUnidadeAceito,
} from '@estoque/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
import type { AuthErrors } from '@shared/auth/AuthErrors'
import { PAPEIS_INTERNOS, Papel, type PapelInterno } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoStorage, FotoStorage } from '@shared/storage'
import { BYTES_POR_MB, TETO_DE_ARQUIVO_BYTES } from '@shared/storage/LimitesDocumento'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

const endereco = z.object({
	logradouro: z.string().trim(),
	numero: z.string().trim(),
	bairro: z.string().trim(),
	cidade: z.string().trim(),
	uf: z
		.string()
		.trim()
		.regex(/^(?:[A-Za-z]{2})?$/),
	cep: z
		.string()
		.trim()
		.regex(/^(?:\d{5}-?\d{3})?$/),
})
const empreendimentoInput = {
	nome: z.string().trim().min(1).max(160),
	endereco,
	descricao: z.string(),
	caracteristicas: z.array(z.string()),
	galeria: z.array(galeriaKey),
	/**
	 * O valor do prédio (task 93), de onde saem a simulação, o VGV e a comissão. Opcional: o site de antes
	 * não manda, e a edição sem ele mantém o que estava.
	 */
	valor: z.string().refine(valorDaUnidadeAceito).nullish(),
	/** O que o atendimento do Instagram informa (spec da Duda, D-17). Como o `valor`: ausente mantém, nulo apaga. */
	parcelaAPartirDe: z.string().refine(parcelaAceita).nullish(),
	quartos: z.string().trim().max(40).nullish(),
	metragem: z.string().trim().max(40).nullish(),
	entrega: z.string().trim().max(60).nullish(),
}
const informacoesView = {
	parcelaAPartirDe: z.string().nullable(),
	quartos: z.string().nullable(),
	metragem: z.string().nullable(),
	entrega: z.string().nullable(),
}
const unidadeInput = {
	empreendimentoId: z.uuid(),
	bloco: z.string().min(1).max(32),
	numero: z.string().min(1).max(32),
	andar: z.number().int().min(-2147483648).max(2147483647),
	planta: z.string().min(1).max(120),
	quartos: z.number().int().nonnegative().max(2147483647),
	metragem: z.number().positive().max(999999.99).multipleOf(0.01),
	/** Mais que zero: o contrato congela o valor como VGV, e não há venda de R$ 0 (review da #188). */
	valor: z.string().refine(valorDaUnidadeAceito),
}
const unidadeView = {
	id: z.uuid(),
	empreendimentoId: z.uuid(),
	bloco: z.string(),
	numero: z.string(),
	andar: z.number(),
	planta: z.string(),
	quartos: z.number(),
	metragem: z.number(),
	valor: z.string(),
	estado: z.enum(EstadoUnidade),
	motivoBloqueio: z.string().nullable(),
}
const gerente = [Papel.GERENTE] as const

/**
 * Quem vê o estoque inteiro, o oculto e a unidade indisponível: a equipe que vende. O FINANCEIRO fica
 * de fora — opera só o módulo financeiro (task 68) — e vê como o app (review da #184).
 */
const EQUIPE_DO_ESTOQUE: readonly PapelInterno[] = PAPEIS_INTERNOS.filter(p => p !== Papel.FINANCEIRO)

/**
 * Quem vê o estoque como o app: só o publicado e, dele, só a unidade disponível. É todo mundo que
 * não é da equipe do estoque — o app chega anônimo ou com o token de cliente (`clienteId`), sem
 * `usuario`. Antes o filtro olhava o papel CLIENTE, que ninguém tem, e "Ocultar do app" não ocultava
 * nada (anexo B, item 42).
 */
function vistoPeloApp(ctx: ExecutionContext): boolean {
	const papel = ctx.usuario?.papel
	return !papel || !EQUIPE_DO_ESTOQUE.includes(papel as PapelInterno)
}

/**
 * As leituras do estoque são `publico` só para aceitar o token curto do app, como a
 * `ObterMinhaNegociacao`: sem conta e sem esse token, continuam recusadas. A conta da equipe
 * desativada recebe o mesmo 403 `CONTA_DESATIVADA` do `Handler` (task 106.9), e não o 401.
 */
function exigirContaOuApp(ctx: ExecutionContext): void {
	if (ctx.usuario || ctx.clienteId) return
	if (ctx.contaDesativada) throw new BaseError<AuthErrors>('CONTA_DESATIVADA')
	throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem conta e sem token de cliente' })
}
const view = (u: Unidade) => ({
	id: u.id.value,
	empreendimentoId: u.empreendimentoId.value,
	bloco: u.bloco,
	numero: u.numero,
	andar: u.andar,
	planta: u.planta,
	quartos: u.quartos,
	metragem: u.metragem,
	valor: u.valor,
	estado: u.estado,
	motivoBloqueio: u.motivoBloqueio,
})
const viewEmpreendimento = async (e: Empreendimento, documentos: DocumentoStorage, fotos: FotoStorage) => ({
	id: e.id.value,
	nome: e.nome,
	endereco: e.endereco,
	descricao: e.descricao,
	caracteristicas: e.caracteristicas,
	galeria: await urlsDaGaleria(e.galeria, { documentos, fotos }),
	galeriaChaves: chavesDaGaleria(e.galeria),
	publicado: e.publicado,
	valor: e.valor,
	...e.informacoes,
})

export const CriarEmpreendimentoInputSchema = z.object(empreendimentoInput)
export const CriarEmpreendimentoOutputSchema = z.object({ id: z.uuid() })
@injectable()
export class CriarEmpreendimento extends Handler<
	typeof CriarEmpreendimentoInputSchema,
	typeof CriarEmpreendimentoOutputSchema
> {
	readonly name = 'criar_empreendimento'
	readonly auditoria = 'registra'
	readonly inputSchema = CriarEmpreendimentoInputSchema
	readonly outputSchema = CriarEmpreendimentoOutputSchema
	override readonly papeis = gerente
	constructor(private readonly repo: EmpreendimentoRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const op = async (tx: Transaction) => {
			const e = Empreendimento.criar(input)
			await this.repo.save(e, tx)
			await this.auditar(tx, ctx, {
				entidade: 'empreendimento',
				entidadeId: e.id.value,
				clienteId: null,
				dados: { nome: e.nome },
			})
			return { id: e.id.value }
		}
		return ctx.tx ? op(ctx.tx) : this.repo.withTransaction(op)
	}
}

export const EditarEmpreendimentoInputSchema = z.object({ id: z.uuid(), ...empreendimentoInput })
export const EditarEmpreendimentoOutputSchema = z.object({
	empreendimento: z.object({
		id: z.uuid(),
		nome: z.string(),
		endereco,
		descricao: z.string(),
		caracteristicas: z.array(z.string()),
		galeria: z.array(z.string()),
		publicado: z.boolean(),
		valor: z.string().nullable(),
		...informacoesView,
	}),
})
@injectable()
export class EditarEmpreendimento extends Handler<
	typeof EditarEmpreendimentoInputSchema,
	typeof EditarEmpreendimentoOutputSchema
> {
	readonly name = 'editar_empreendimento'
	readonly auditoria = 'registra'
	readonly inputSchema = EditarEmpreendimentoInputSchema
	readonly outputSchema = EditarEmpreendimentoOutputSchema
	override readonly papeis = gerente
	constructor(private readonly repo: EmpreendimentoRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const op = async (tx: Transaction) => {
			const atual = await this.repo.findById(input.id, tx)
			if (!atual) throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_NAO_ENCONTRADO')
			const e = Empreendimento.restore({
				...input,
				publicado: atual.publicado,
				valor: input.valor === undefined ? atual.valor : input.valor,
				parcelaAPartirDe:
					input.parcelaAPartirDe === undefined ? atual.parcelaAPartirDe : input.parcelaAPartirDe,
				quartos: input.quartos === undefined ? atual.quartos : input.quartos,
				metragem: input.metragem === undefined ? atual.metragem : input.metragem,
				entrega: input.entrega === undefined ? atual.entrega : input.entrega,
			})
			await this.repo.updateMetadata(e, tx)
			await this.auditar(tx, ctx, {
				entidade: 'empreendimento',
				entidadeId: e.id.value,
				clienteId: null,
				dados: { nome: e.nome },
			})
			return e
		}
		const e = await (ctx.tx ? op(ctx.tx) : this.repo.withTransaction(op))
		return {
			empreendimento: {
				id: e.id.value,
				nome: e.nome,
				endereco: e.endereco,
				descricao: e.descricao,
				caracteristicas: e.caracteristicas,
				galeria: e.galeria,
				publicado: e.publicado,
				valor: e.valor,
				...e.informacoes,
			},
		}
	}
}

export const PublicacaoInputSchema = z.object({ id: z.uuid(), publicado: z.boolean() })
export const PublicacaoOutputSchema = z.object({ publicado: z.boolean() })
@injectable()
export class PublicarEmpreendimento extends Handler<
	typeof PublicacaoInputSchema,
	typeof PublicacaoOutputSchema
> {
	/** União, e não `string`: o `OcultarEmpreendimento` sobrescreve, e o `auditar` precisa do literal. */
	readonly name: 'publicar_empreendimento' | 'ocultar_empreendimento' = 'publicar_empreendimento'
	readonly auditoria = 'registra'
	readonly inputSchema = PublicacaoInputSchema
	readonly outputSchema = PublicacaoOutputSchema
	override readonly papeis = gerente
	constructor(private readonly repo: EmpreendimentoRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const op = async (tx: Transaction) => {
			const e = await this.repo.findById(input.id, tx)
			if (!e) throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_NAO_ENCONTRADO')
			await this.repo.updatePublicacao(input.id, input.publicado, tx)
			await this.auditar(tx, ctx, {
				entidade: 'empreendimento',
				entidadeId: input.id,
				clienteId: null,
				dados: { publicado: input.publicado },
			})
			return { publicado: input.publicado }
		}
		return ctx.tx ? op(ctx.tx) : this.repo.withTransaction(op)
	}
}
@injectable()
export class OcultarEmpreendimento extends PublicarEmpreendimento {
	override readonly name = 'ocultar_empreendimento'
}

/**
 * Os tipos que o bucket das fotos aceita (migration 0047) e que a `galeriaKey` também aceita. `webp`
 * e `avif` passam na chave, mas o bucket recusaria o envio: a porta de cima recusa antes.
 */
const EXTENSAO_DA_IMAGEM = { 'image/png': 'png', 'image/jpeg': 'jpg' } as const
export const IniciarEnvioDaGaleriaInputSchema = z.object({
	contentType: z.enum(Object.keys(EXTENSAO_DA_IMAGEM) as (keyof typeof EXTENSAO_DA_IMAGEM)[]),
	tamanhoBytes: z.number().int().positive().max(TETO_DE_ARQUIVO_BYTES),
})
export const IniciarEnvioDaGaleriaOutputSchema = z.object({
	chave: galeriaKey,
	uploadUrl: z.string(),
	expiresAt: z.date(),
})
/**
 * Primeiro passo de uma imagem nova da galeria: gera a chave e assina o envio direto ao bucket
 * público das fotos (task 74). Não grava nada — a chave só entra no empreendimento quando o
 * formulário salva, e é o criar ou editar que audita. Imagem enviada e nunca salva fica órfã no
 * bucket; ninguém chega a ela, porque o nome é um uuid aleatório e o bucket nunca é listado.
 */
@injectable()
export class IniciarEnvioDaGaleria extends Handler<
	typeof IniciarEnvioDaGaleriaInputSchema,
	typeof IniciarEnvioDaGaleriaOutputSchema
> {
	readonly name = 'iniciar_envio_da_galeria'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = IniciarEnvioDaGaleriaInputSchema
	readonly outputSchema = IniciarEnvioDaGaleriaOutputSchema
	override readonly papeis = gerente
	constructor(
		private readonly fotos: FotoStorage,
		private readonly regras: RegrasOperacionais,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// O bucket barra acima do limite da G05; recusar aqui dá à tela o limite, em vez de um PUT falho.
		const { limiteDeArquivoMb: limiteMb } = (await this.regras.buscar(ctx.tx)).regra
		if (input.tamanhoBytes > limiteMb * BYTES_POR_MB)
			throw new BaseError<ApplicationErrors>(
				'ARQUIVO_ACIMA_DO_LIMITE',
				{ limiteMb, tamanhoBytes: input.tamanhoBytes },
				{ limiteMb: String(limiteMb) },
			)
		const chave = `${PREFIXO_DA_FOTO}${crypto.randomUUID()}.${EXTENSAO_DA_IMAGEM[input.contentType]}`
		const { url, expiresAt } = await this.fotos.signedUploadUrl(chave)
		return { chave, uploadUrl: url, expiresAt }
	}
}

export const ListarEmpreendimentosInputSchema = z.object({})
const empreendimentoViewSchema = z.object({
	id: z.uuid(),
	nome: z.string(),
	endereco,
	descricao: z.string(),
	caracteristicas: z.array(z.string()),
	galeria: z.array(z.string()),
	galeriaChaves: z.array(z.string()),
	publicado: z.boolean(),
	/** O valor do prédio (task 93). */
	valor: z.string().nullable(),
	...informacoesView,
})
export const ListarEmpreendimentosOutputSchema = z.object({
	empreendimentos: z.array(empreendimentoViewSchema),
})
@injectable()
export class ListarEmpreendimentos extends Handler<
	typeof ListarEmpreendimentosInputSchema,
	typeof ListarEmpreendimentosOutputSchema
> {
	readonly name = 'listar_empreendimentos'
	readonly auditoria = 'somente-leitura'
	/** O app lê com o token dele (`exigirContaOuApp`). */
	override readonly publico = true
	readonly inputSchema = ListarEmpreendimentosInputSchema
	readonly outputSchema = ListarEmpreendimentosOutputSchema
	constructor(
		private readonly storage: DocumentoStorage,
		private readonly fotos: FotoStorage,
		private readonly repo: EmpreendimentoRepository,
	) {
		super()
	}
	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		exigirContaOuApp(ctx)
		const rows = await this.repo.list({ publicado: vistoPeloApp(ctx) ? true : undefined }, ctx.tx)
		return {
			empreendimentos: await Promise.all(rows.map(e => viewEmpreendimento(e, this.storage, this.fotos))),
		}
	}
}
export const ObterEmpreendimentoInputSchema = z.object({ id: z.uuid() })
export const ObterEmpreendimentoOutputSchema = z.object({ empreendimento: empreendimentoViewSchema })
@injectable()
export class ObterEmpreendimento extends Handler<
	typeof ObterEmpreendimentoInputSchema,
	typeof ObterEmpreendimentoOutputSchema
> {
	readonly name = 'obter_empreendimento'
	readonly auditoria = 'somente-leitura'
	/** O app lê com o token dele (`exigirContaOuApp`). */
	override readonly publico = true
	readonly inputSchema = ObterEmpreendimentoInputSchema
	readonly outputSchema = ObterEmpreendimentoOutputSchema
	constructor(
		private readonly storage: DocumentoStorage,
		private readonly fotos: FotoStorage,
		private readonly repo: EmpreendimentoRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		exigirContaOuApp(ctx)
		const e = await this.repo.findById(input.id, ctx.tx)
		if (!e || (vistoPeloApp(ctx) && !e.publicado))
			throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_NAO_ENCONTRADO')
		return { empreendimento: await viewEmpreendimento(e, this.storage, this.fotos) }
	}
}

const faixa = z.object({ de: z.number(), ate: z.number() }).nullable()
export const VitrineDeEmpreendimentosInputSchema = z.object({})
export const VitrineDeEmpreendimentosOutputSchema = z.object({
	empreendimentos: z.array(
		z.object({
			id: z.uuid(),
			nome: z.string(),
			bairro: z.string(),
			cidade: z.string(),
			uf: z.string(),
			/** URLs públicas, na ordem da galeria; a primeira é a capa. Foto antiga (privada) fica de fora. */
			fotos: z.array(z.string()),
			/** Das unidades disponíveis; `null` sem unidade disponível. Nunca o valor: a landing mostra parcela. */
			quartos: faixa,
			metragem: faixa,
		}),
	),
})
/**
 * A vitrine da landing (task 74): o catálogo publicado, lido sem conta e sem token — a landing não
 * tem nenhum dos dois. Diferente do `ListarEmpreendimentos`, o filtro não depende de quem chama: é
 * sempre só o publicado, até para a equipe. E só a foto do bucket público, cuja URL não expira nem
 * custa ida ao storage; a antiga, do bucket privado, só volta à vitrine reenviada pelo Hub.
 */
@injectable()
export class VitrineDeEmpreendimentos extends Handler<
	typeof VitrineDeEmpreendimentosInputSchema,
	typeof VitrineDeEmpreendimentosOutputSchema
> {
	readonly name = 'vitrine_de_empreendimentos'
	readonly auditoria = 'somente-leitura'
	override readonly publico = true
	readonly inputSchema = VitrineDeEmpreendimentosInputSchema
	readonly outputSchema = VitrineDeEmpreendimentosOutputSchema
	constructor(
		private readonly fotos: FotoStorage,
		private readonly empreendimentos: EmpreendimentoRepository,
		private readonly unidades: UnidadeRepository,
	) {
		super()
	}
	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const publicados = await this.empreendimentos.list({ publicado: true }, ctx.tx)
		// Uma leitura de unidades para a vitrine inteira: a rota é anônima e sem limite, e uma consulta
		// por empreendimento, em paralelo, tomava o pool do Postgres (review da #178).
		const faixas = await this.unidades.faixasDasDisponiveis(
			publicados.map(e => e.id.value),
			ctx.tx,
		)
		return {
			empreendimentos: publicados.map(e => {
				const faixa = faixas.get(e.id.value)
				return {
					id: e.id.value,
					nome: e.nome,
					bairro: e.endereco.bairro,
					cidade: e.endereco.cidade,
					uf: e.endereco.uf,
					fotos: urlsPublicasDaGaleria(e.galeria, this.fotos),
					quartos: faixa?.quartos ?? null,
					metragem: faixa?.metragem ?? null,
				}
			}),
		}
	}
}

export const CriarUnidadeInputSchema = z.object(unidadeInput)
export const CriarUnidadeOutputSchema = z.object({ unidade: z.object(unidadeView) })
@injectable()
export class CriarUnidade extends Handler<typeof CriarUnidadeInputSchema, typeof CriarUnidadeOutputSchema> {
	readonly name = 'criar_unidade'
	readonly auditoria = 'registra'
	readonly inputSchema = CriarUnidadeInputSchema
	readonly outputSchema = CriarUnidadeOutputSchema
	override readonly papeis = gerente
	constructor(
		private readonly empreendimentos: EmpreendimentoRepository,
		private readonly repo: UnidadeRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const op = async (tx: Transaction): Promise<this['output']> => {
			if (!(await this.empreendimentos.findById(input.empreendimentoId, tx)))
				throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_NAO_ENCONTRADO')
			if (await this.repo.existsByLocation(input.empreendimentoId, input.bloco, input.numero, undefined, tx))
				throw new BaseError<ApplicationErrors>('UNIDADE_DUPLICADA')
			const u = Unidade.criar(input)
			try {
				await this.repo.save(u, tx)
			} catch (e) {
				if (ehViolacaoDeUnicidade(e, CONSTRAINT.UNIDADE_EMPREENDIMENTO_BLOCO_NUMERO_UNICO))
					throw new BaseError<ApplicationErrors>('UNIDADE_DUPLICADA')
				throw e
			}
			await this.auditar(tx, ctx, {
				entidade: 'unidade',
				entidadeId: u.id.value,
				clienteId: null,
				dados: { empreendimentoId: input.empreendimentoId, bloco: input.bloco, numero: input.numero },
			})
			return { unidade: view(u) }
		}
		return ctx.tx ? op(ctx.tx) : this.repo.withTransaction(op)
	}
}

export const EditarUnidadeInputSchema = z.object({ id: z.uuid(), ...unidadeInput })
export const EditarUnidadeOutputSchema = z.object({ unidade: z.object(unidadeView) })
@injectable()
export class EditarUnidade extends Handler<
	typeof EditarUnidadeInputSchema,
	typeof EditarUnidadeOutputSchema
> {
	readonly name = 'editar_unidade'
	readonly auditoria = 'registra'
	readonly inputSchema = EditarUnidadeInputSchema
	readonly outputSchema = EditarUnidadeOutputSchema
	override readonly papeis = gerente
	constructor(
		private readonly repo: UnidadeRepository,
		private readonly empreendimentos: EmpreendimentoRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const op = async (tx: Transaction): Promise<this['output']> => {
			const atual = await this.repo.findById(input.id, tx)
			if (!atual) throw new BaseError<ApplicationErrors>('UNIDADE_NAO_ENCONTRADA')
			if (!(await this.empreendimentos.findById(input.empreendimentoId, tx)))
				throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_NAO_ENCONTRADO')
			if (await this.repo.existsByLocation(input.empreendimentoId, input.bloco, input.numero, input.id, tx))
				throw new BaseError<ApplicationErrors>('UNIDADE_DUPLICADA')
			const u = Unidade.restore({ ...input, estado: atual.estado, motivoBloqueio: atual.motivoBloqueio })
			const alteracoes = alteracoesDaUnidade(atual, u)
			try {
				await this.repo.updateMetadata(u, tx)
			} catch (e) {
				if (ehViolacaoDeUnicidade(e, CONSTRAINT.UNIDADE_EMPREENDIMENTO_BLOCO_NUMERO_UNICO))
					throw new BaseError<ApplicationErrors>('UNIDADE_DUPLICADA')
				throw e
			}
			await this.auditar(tx, ctx, {
				entidade: 'unidade',
				entidadeId: u.id.value,
				clienteId: null,
				dados: {
					empreendimentoId: input.empreendimentoId,
					bloco: input.bloco,
					numero: input.numero,
					estado: u.estado,
					alteracoes,
				},
			})
			return { unidade: view(u) }
		}
		return ctx.tx ? op(ctx.tx) : this.repo.withTransaction(op)
	}
}

const CAMPOS_DA_UNIDADE = [
	'empreendimentoId',
	'bloco',
	'numero',
	'andar',
	'planta',
	'quartos',
	'metragem',
	'valor',
] as const

/**
 * O antes e depois de cada campo que a edição mudou (anexo B, item 41). A edição continua livre em
 * qualquer estado — corrigir o valor de uma unidade vendida é legítimo —, mas o valor anterior fica
 * na auditoria. O valor se compara como dinheiro ("250000" e "250000.00" são o mesmo).
 */
function alteracoesDaUnidade(
	antes: Unidade,
	depois: Unidade,
): Record<string, { de: string | number; para: string | number }> {
	const normal = (campo: (typeof CAMPOS_DA_UNIDADE)[number], u: Unidade): string | number =>
		campo === 'valor'
			? Number(u.valor).toFixed(2)
			: campo === 'empreendimentoId'
				? u.empreendimentoId.value
				: u[campo]
	const alteracoes: Record<string, { de: string | number; para: string | number }> = {}
	for (const campo of CAMPOS_DA_UNIDADE) {
		const de = normal(campo, antes)
		const para = normal(campo, depois)
		if (de !== para) alteracoes[campo] = { de, para }
	}
	return alteracoes
}

export const ListarUnidadesInputSchema = z.object({ empreendimentoId: z.uuid() })
export const ListarUnidadesOutputSchema = z.object({ unidades: z.array(z.object(unidadeView)) })
@injectable()
export class ListarUnidades extends Handler<
	typeof ListarUnidadesInputSchema,
	typeof ListarUnidadesOutputSchema
> {
	readonly name = 'listar_unidades'
	readonly auditoria = 'somente-leitura'
	/** O app lê com o token dele (`exigirContaOuApp`). */
	override readonly publico = true
	readonly inputSchema = ListarUnidadesInputSchema
	readonly outputSchema = ListarUnidadesOutputSchema
	constructor(
		private readonly empreendimentos: EmpreendimentoRepository,
		private readonly repo: UnidadeRepository,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		exigirContaOuApp(ctx)
		const e = await this.empreendimentos.findById(input.empreendimentoId, ctx.tx)
		if (!e || (vistoPeloApp(ctx) && !e.publicado))
			throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_NAO_ENCONTRADO')
		const filtro = {
			empreendimentoId: input.empreendimentoId,
			...(vistoPeloApp(ctx) ? { estado: EstadoUnidade.DISPONIVEL } : {}),
		}
		return { unidades: (await this.repo.list(filtro, ctx.tx)).map(view) }
	}
}

export const BloqueioInputSchema = z.object({ id: z.uuid(), motivo: z.string().optional() })
export const BloqueioOutputSchema = z.object({ unidade: z.object(unidadeView) })
@injectable()
export class BloquearUnidade extends Handler<typeof BloqueioInputSchema, typeof BloqueioOutputSchema> {
	readonly name = 'bloquear_unidade'
	readonly auditoria = 'registra'
	readonly inputSchema = BloqueioInputSchema
	readonly outputSchema = BloqueioOutputSchema
	override readonly papeis = gerente
	constructor(private readonly repo: UnidadeRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.mudar(input, ctx, u => u.bloquear(input.motivo ?? ''), input.motivo ?? null)
	}
	private async mudar(
		input: this['input'],
		ctx: ExecutionContext,
		action: (u: Unidade) => void,
		motivo: string | null,
	): Promise<this['output']> {
		const operation = async (tx: Transaction): Promise<this['output']> => {
			const u = await this.repo.findById(input.id, tx)
			if (!u) throw new BaseError<ApplicationErrors>('UNIDADE_NAO_ENCONTRADA')
			const de = u.estado
			action(u)
			const atualizada = await this.repo.updateState(u.id.value, de, u.estado, motivo, tx)
			if (!atualizada) {
				throw new BaseError<DomainErrors>('TRANSICAO_DE_UNIDADE_INVALIDA', {
					de,
					para: u.estado,
				})
			}
			await this.repo.saveHistorico(
				{
					unidadeId: u.id.value,
					de,
					para: u.estado,
					motivo,
					usuarioId: ctx.usuario?.id ?? '00000000-0000-0000-0000-000000000000',
				},
				tx,
			)
			await this.auditar(tx, ctx, {
				entidade: 'unidade',
				entidadeId: u.id.value,
				clienteId: null,
				dados: { de, para: u.estado, motivo },
			})
			return { unidade: view(u) }
		}
		return ctx.tx ? operation(ctx.tx) : this.repo.withTransaction(operation)
	}
}
@injectable()
export class LiberarUnidade extends Handler<typeof BloqueioInputSchema, typeof BloqueioOutputSchema> {
	readonly name = 'liberar_unidade'
	readonly auditoria = 'registra'
	readonly inputSchema = BloqueioInputSchema
	readonly outputSchema = BloqueioOutputSchema
	override readonly papeis = gerente
	constructor(private readonly repo: UnidadeRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const operation = async (tx: Transaction): Promise<this['output']> => {
			const u = await this.repo.findById(input.id, tx)
			if (!u) throw new BaseError<ApplicationErrors>('UNIDADE_NAO_ENCONTRADA')
			const de = u.estado
			u.liberar()
			const atualizada = await this.repo.updateState(u.id.value, de, u.estado, null, tx)
			if (!atualizada) {
				throw new BaseError<DomainErrors>('TRANSICAO_DE_UNIDADE_INVALIDA', {
					de,
					para: u.estado,
				})
			}
			await this.repo.saveHistorico(
				{
					unidadeId: u.id.value,
					de,
					para: u.estado,
					motivo: null,
					usuarioId: ctx.usuario?.id ?? '00000000-0000-0000-0000-000000000000',
				},
				tx,
			)
			await this.auditar(tx, ctx, {
				entidade: 'unidade',
				entidadeId: u.id.value,
				clienteId: null,
				dados: { de, para: u.estado },
			})
			return { unidade: view(u) }
		}
		return ctx.tx ? operation(ctx.tx) : this.repo.withTransaction(operation)
	}
}

export const ObterHistoricoInputSchema = z.object({ id: z.uuid() })
export const ObterHistoricoOutputSchema = z.object({
	historico: z.array(
		z.object({
			unidadeId: z.uuid(),
			de: z.enum(EstadoUnidade),
			para: z.enum(EstadoUnidade),
			motivo: z.string().nullable(),
			usuarioId: z.uuid(),
			criadoEm: z.date().optional(),
		}),
	),
})
@injectable()
export class ObterHistoricoDaUnidade extends Handler<
	typeof ObterHistoricoInputSchema,
	typeof ObterHistoricoOutputSchema
> {
	readonly name = 'obter_historico_unidade'
	readonly auditoria = 'somente-leitura'
	readonly inputSchema = ObterHistoricoInputSchema
	readonly outputSchema = ObterHistoricoOutputSchema
	override readonly papeis = gerente
	constructor(private readonly unidades: UnidadeRepository) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!(await this.unidades.findById(input.id, ctx.tx)))
			throw new BaseError<ApplicationErrors>('UNIDADE_NAO_ENCONTRADA')
		return { historico: await this.unidades.listHistorico(input.id, ctx.tx) }
	}
}
