// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import { limiteDeArquivoVigenteMb } from '@regra/repositories'
import { type AuthErrors, Papel } from '@shared/auth'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import type { ApplicationErrors } from '../errors'
import { conferirFormulario } from '../objects/conferirFormulario'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from '../repositories'
import { carregarProcesso, carregarProcessoDoCliente } from './carregarProcesso'
import { EtapaOutput, IdInput } from './schemas'

/** `chave` é a que o `IniciarAssinado` deu, com o PDF assinado já no storage. */
const Input = IdInput.extend({ chave: z.string().optional() })
const Output = EtapaOutput

/**
 * Marco 4 da task 03: o formulário assinado chegou. É o que destrava o envio à Caixa
 * (`ProcessoCaixa.registrarEnvio`).
 *
 * O correspondente só registra: data e quem, sem anexo (perguntado em 23/09: "só registra que chegou").
 * Desde a task 88 (reunião de 08/10) o corretor também registra, **subindo o PDF assinado** (a `chave`,
 * obrigatória para ele), e o correspondente baixa o arquivo para mandar ao banco (`BaixarAssinado`). O
 * marco é um só: quem registra primeiro fecha, e o outro recebe `MARCO_JA_REGISTRADO`.
 */
@injectable()
export class RegistrarAssinadoRecebido extends Handler<typeof Input, typeof Output> {
	readonly name = 'registrar_assinado_recebido'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRESPONDENTE, Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = Input
	readonly outputSchema = Output
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly storage: DocumentoStorage,
	) {
		super()
	}
	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const chave = input.chave ?? null
		if (ctx.usuario?.papel === Papel.CORRETOR && !chave)
			throw new BaseError<ApplicationErrors>('ASSINADO_SEM_ARQUIVO', { id: input.id })
		// O arquivo é do corretor: o correspondente só registra (review da #219). A gerente que registra no lugar
		// deles (pedido da Jhulyenne, 21/12) sobe o PDF se o tiver: o feito por fora pode vir sem arquivo.
		if (chave && ctx.usuario?.papel !== Papel.CORRETOR && ctx.usuario?.papel !== Papel.GERENTE)
			throw new BaseError<AuthErrors>('NAO_AUTORIZADO', { papel: ctx.usuario?.papel, usecase: this.name })
		if (chave) {
			// O alcance antes do storage: fora dele, o erro é o mesmo de processo inexistente.
			const alcancado = await carregarProcesso(this.processos, this.negociacoes, input.id, ctx, true)
			// Chamada de rede, fora da transação — a mesma nota do `LiberarFormulario`. O tamanho real passa
			// pelo limite da G05: o declarado no `IniciarAssinado` é só o do navegador.
			await conferirFormulario(this.storage, alcancado.id.value, chave, await limiteDeArquivoVigenteMb())
		}
		return this.withTransaction(ctx, async tx => {
			const { processo: p, clienteId } = await carregarProcessoDoCliente(
				this.processos,
				this.negociacoes,
				input.id,
				{ ...ctx, tx },
				true,
			)
			p.registrarAssinadoRecebido(ctx.usuario!.id, chave)
			await this.processos.salvar(p, tx)
			// A chave não entra no evento: só se veio com arquivo.
			await this.auditar(tx, ctx, {
				entidade: 'processo_caixa',
				entidadeId: p.id.value,
				clienteId,
				dados: { etapa: p.etapa, comArquivo: chave !== null },
			})
			return { etapa: p.etapa }
		})
	}
}
