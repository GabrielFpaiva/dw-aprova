import { EstadoCivil, TipoRenda } from '@cliente/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { TipoDocumento } from '@documento/enums'
import { primeiraLevaDoApp } from '@documento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DocumentoRepository } from '@documento/repositories'
import { EstadoJornada, TelaId } from '@jornada/enums'
import type { ApplicationErrors } from '@jornada/errors'
import { telaNoApp } from '@jornada/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import type { AuthErrors } from '@shared/auth'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

/**
 * Sem entrada: de quem é a jornada vem do token, nunca do corpo nem da query.
 *
 * Era `{ clienteId }`, e a rota é pública. Como CPF no Brasil é dado
 * praticamente público, aceitar o id na entrada fazia do CPF de qualquer pessoa a chave da
 * jornada dela. O `clienteId` do token só existe depois do código enviado ao e-mail (task 29).
 */
export const ObterJornadaInputSchema = z.object({})

export const ObterJornadaOutputSchema = z.object({
	/**
	 * Onde o onboarding está. Com a `telaAtual` em Explorar antes da conta (`EM_ANALISE`,
	 * `BLOQUEADO_CORRETOR`), é o que o app mostra como aviso enquanto o cliente vê os imóveis (task 85).
	 */
	estado: z.enum(EstadoJornada),
	/** A próxima tela do cliente. Nunca uma de espera por outra pessoa (task 85). */
	telaAtual: z.enum(TelaId),
	/** A renda é do cliente (spec 2026-09-28): a jornada só guarda o passo. */
	tipoRenda: z.enum(TipoRenda).nullable(),
	/**
	 * O estado civil do cliente (task 106, D-4): a 05B pergunta e a 20.1 pede quando é nulo. O app só mostra o campo
	 * quando a chave vem na resposta, para conviver com a API de antes.
	 */
	estadoCivil: z.enum(EstadoCivil).nullable(),
	documentosEnviados: z.number(),
	documentosExigidos: z.number(),
	/** O comprovante de residência da primeira leva já foi enviado e não voltou (frente 4): o 05E vira "Enviado". */
	comprovanteEnviado: z.boolean(),
	/** Os documentos devolvidos na pré-aprovação que o cliente ainda não reenviou: a 05I mostra cada um. */
	devolvidos: z.array(z.object({ tipo: z.enum(TipoDocumento), motivo: z.string().nullable() })),
	/**
	 * O que falta da renda da entrada, por tipo (contracheque ou, quando a leva pedir, extrato): o app escolhe a 05C ou
	 * a 05D por isto, porque o contador `documentosEnviados` não diz qual tipo chegou (o Gabriel, sobre a #297).
	 */
	faltamDaRenda: z.array(z.object({ tipo: z.enum(TipoDocumento), faltam: z.number() })),
})

@injectable()
export class ObterJornada extends Handler<typeof ObterJornadaInputSchema, typeof ObterJornadaOutputSchema> {
	readonly name = 'obter_jornada'
	readonly auditoria = 'somente-leitura'
	/**
	 * Público no sentido de não exigir conta — o cliente não tem uma. Exige, sim, o token
	 * curto que a identificação emitiu, e quem cobra isso é o `handle`: o `Handler` só sabe
	 * de sessão de funcionário.
	 */
	override readonly publico = true
	readonly inputSchema = ObterJornadaInputSchema
	readonly outputSchema = ObterJornadaOutputSchema

	constructor(
		private readonly jornadaRepository: JornadaRepository,
		private readonly clientes: ClienteRepository,
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly documentos: DocumentoRepository,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		if (!ctx.clienteId) {
			throw new BaseError<AuthErrors>('NAO_AUTENTICADO', { motivo: 'sem token de cliente' })
		}

		const jornada = await this.jornadaRepository.findByClienteId(ctx.clienteId, ctx.tx)

		if (!jornada) {
			throw new BaseError<ApplicationErrors>('JORNADA_NAO_ENCONTRADA')
		}

		const cliente = await this.clientes.findById(jornada.clienteId.value, ctx.tx)
		const renda = cliente?.renda?.tipo ?? null

		// sem nome ou telefone, a tela do contato (task 119, D-2); sem a identidade ligada, a identidade não existe em produção: o
		// cliente vê os imóveis com a faixa "Em breve" (frente 4)
		const telaAtual = telaNoApp(jornada, this.provaDeVida.configurado, {
			nome: cliente?.nome ?? null,
			telefone: cliente?.telefone ?? null,
		})
		// a primeira leva do app: a mesma régua da revisão no Hub (`exigencias`, pela `primeiraLevaDoApp`)
		const leva = primeiraLevaDoApp(
			await this.documentos.findDoCliente(jornada.clienteId.value, ctx.tx),
			renda,
		)

		return {
			estado: jornada.estado,
			telaAtual,
			tipoRenda: renda,
			estadoCivil: cliente?.estadoCivil ?? null,
			documentosEnviados: jornada.documentosEnviados,
			documentosExigidos: jornada.documentosExigidos(renda),
			comprovanteEnviado: leva.comprovanteEnviado,
			devolvidos: leva.devolvidos,
			faltamDaRenda: leva.faltamDaRenda,
		}
	}
}
