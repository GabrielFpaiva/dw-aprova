import { Cliente } from '@cliente/entities'
import { TipoRenda } from '@cliente/enums'
import type { ApplicationErrors } from '@cliente/errors'
import { alcanca, escopoDe, MAIOR_RENDA_EM_CENTAVOS, RendaDeclarada } from '@cliente/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
import { ResultadoConsulta } from '@credito/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultarCredito } from '@credito/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EscolherCorretor } from '@equipe/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AplicarResultadoDeCredito, IniciarJornada } from '@jornada/usecases'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ConsultaCreditoProvider } from '@shared/credito'
import { CPFSchema, EmailSchema, TelefoneSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const CadastrarClienteInputSchema = z.object({
	nome: z.string().trim().min(2).max(120),
	cpf: CPFSchema,
	/** Os cinco campos são obrigatórios na tela A14 ("Todos os campos são obrigatórios"). */
	telefone: TelefoneSchema,
	email: EmailSchema,
	/**
	 * A confirmação da tela: quem está na frente do corretor autorizou a consulta de crédito. É a
	 * base legal presencial, e o valor fica gravado com a consulta e na auditoria.
	 *
	 * Opcional no schema porque só é exigida com o bureau configurado (`CONSENTIMENTO_OBRIGATORIO`):
	 * a caixa de confirmação da A14 chega com a task da tela (86e3cugk4), e até lá o site não a manda.
	 * Sem bureau não há consulta, e o cadastro segue como antes, gravando o consentimento quando vier.
	 */
	consentimento: z.literal(true).optional(),
	/**
	 * A renda declarada, opcional (spec 2026-09-28-documentos-em-duas-levas): o corretor pode cadastrar
	 * antes de saber, e declara depois (`DeclararRenda`). A sinalização da primeira leva cobra.
	 */
	renda: z
		.object({
			tipo: z.enum(TipoRenda),
			valorMensalCentavos: z.number().int().positive().max(MAIOR_RENDA_EM_CENTAVOS).optional(),
		})
		.optional(),
})

const rendaDo = (renda: { tipo: TipoRenda; valorMensalCentavos?: number }) =>
	RendaDeclarada.criar({ tipo: renda.tipo, valorMensalCentavos: renda.valorMensalCentavos ?? null })

export const CadastrarClienteOutputSchema = z.object({
	clienteId: z.string(),
	/**
	 * O desfecho que a tela mostra: liberado, bloqueado (com lead) ou pendente (`FALHOU`).
	 * `null` é pendente de bureau: a consulta não está configurada, e o cliente nasce sem jornada.
	 */
	resultado: z.enum(ResultadoConsulta).nullable(),
	leadId: z.string().nullable(),
})

/**
 * O cadastro manual do Hub (tela 17 do mapa, botão `Novo cliente`): nome, CPF, telefone e e-mail.
 * O corretor responsável não é um campo do pedido (spec hub-sem-admin): quando o corretor cadastra,
 * é ele; quando o Dono cadastra (revisão de 28/09), é o `EscolherCorretor`, o de menos clientes em
 * atendimento — a mesma distribuição do cliente do app. Sem corretor ativo, o Dono é recusado.
 *
 * Não é o `IdentificarCliente`. Aquele é a porta do app — público, só CPF, devolve o cliente que já
 * existe sem erro (resposta diferente diria de fora quem é cliente) e emite o token da jornada. Aqui
 * quem cadastra é alguém da equipe: CPF repetido **é** erro, e nenhum token do app sai para o Hub.
 * O erro tem o alcance de quem cadastra (`cpfJaCadastrado`): da carteira dele, `CLIENTE_JA_CADASTRADO`
 * com o id, e a tela abre o cliente (A14.1); de outra, `CLIENTE_FORA_DA_CARTEIRA`, sem dado nenhum.
 *
 * O CPF repetido é decidido pelo `insertOrFind`, na mesma operação que insere: dois cadastros
 * simultâneos do mesmo CPF não passam os dois pela consulta e caem na unicidade do banco.
 *
 * O cadastro consulta o crédito (`ConsultarCredito`, fora da transação), inicia a jornada e aplica o
 * resultado (`AplicarResultadoDeCredito`). Liberado segue para negociação. Bloqueado nasce com lead,
 * na carteira do corretor. Sem resposta, o cliente fica em `CPF_INFORMADO` e a rotina reconsulta. O
 * cliente do Hub passa a ter jornada: o ramo "cliente HUB sem jornada" de `AbrirLead` e
 * `LiberarContinuacao` fica para quem foi cadastrado antes disto.
 *
 * **Sem bureau configurado** (`ConsultaCreditoProvider.configurado`, decisão A do produto): o
 * cadastro é o de antes da consulta existir — mesmas validações, cliente `HUB` sem jornada e sem
 * consulta, `resultado: null`. O corretor segue pelo "Abrir lead" manual. O consentimento só é
 * exigido com o bureau configurado; nos dois modos vai para a auditoria quando vier.
 */
@injectable()
export class CadastrarCliente extends Handler<
	typeof CadastrarClienteInputSchema,
	typeof CadastrarClienteOutputSchema
> {
	readonly name = 'cadastrar_cliente'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.DONO] as const
	readonly inputSchema = CadastrarClienteInputSchema
	readonly outputSchema = CadastrarClienteOutputSchema

	constructor(
		private readonly clientes: ClienteRepository,
		private readonly consultarCredito: ConsultarCredito,
		private readonly iniciarJornada: IniciarJornada,
		private readonly aplicarResultado: AplicarResultadoDeCredito,
		private readonly bureau: ConsultaCreditoProvider,
		private readonly escolherCorretor: EscolherCorretor,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		// Tudo o que recusa o formulário vem antes do bureau: consulta recusada depois ainda é cobrada.
		const existente = await this.clientes.findByCpf(input.cpf)
		if (existente) throw this.cpfJaCadastrado(existente, ctx)
		if (this.bureau.configurado && !input.consentimento) {
			throw new BaseError<ApplicationErrors>('CONSENTIMENTO_OBRIGATORIO')
		}
		/**
		 * O Dono sem corretor ativo também é recusa do formulário, e vem antes do bureau. A escolha
		 * de verdade é refeita na transação (`corretorResponsavel`), que trava o escolhido; esta só
		 * evita cobrar a consulta de um cadastro que não vai acontecer.
		 */
		if (ctx.usuario!.papel === Papel.DONO) {
			const { corretorId } = await this.escolherCorretor.execute({}, ctx)
			if (!corretorId) throw new BaseError<ApplicationErrors>('SEM_CORRETOR_ATIVO')
		}

		if (!this.bureau.configurado) return this.cadastrarSemConsulta(input, ctx)

		/**
		 * A chamada de rede fica fora da transação do cadastro, e a consulta grava a própria linha.
		 * Se o cadastro cair depois (a corrida do CPF), a consulta paga fica reusável pela janela.
		 */
		const consulta = await this.consultarCredito.execute({ cpf: input.cpf, consentimento: true }, ctx)

		return this.withTransaction(ctx, async tx => {
			const corretorId = await this.corretorResponsavel(ctx, tx)
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })
			if (input.renda) novo.declararRenda(rendaDo(input.renda))

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw this.cpfJaCadastrado(gravado, ctx)

			// O Hub vira outra entrada da mesma jornada: mesmo passo do app, na mesma transação.
			await this.iniciarJornada.execute({ clienteId: novo.id.value }, { ...ctx, tx })
			const aplicado = await this.aplicarResultado.execute(
				{ clienteId: novo.id.value, resultado: consulta.resultado },
				{ ...ctx, tx },
			)

			// Sem CPF, nome, telefone nem e-mail: o cliente já está em `cliente_id`.
			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: novo.id.value,
				clienteId: novo.id.value,
				dados: { corretorId, consentimento: input.consentimento === true },
			})
			return { clienteId: novo.id.value, resultado: consulta.resultado, leadId: aplicado.leadId }
		})
	}

	/**
	 * O cadastro de antes da consulta: sem jornada, para o `manualSemJornada` do `AbrirLead` seguir
	 * valendo. Iniciar a jornada aqui deixaria o cliente parado em `CPF_INFORMADO` sem ninguém para
	 * tirá-lo de lá, e o "Abrir lead" recusaria com `JORNADA_NAO_BLOQUEADA`.
	 */
	private cadastrarSemConsulta(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const corretorId = await this.corretorResponsavel(ctx, tx)
			const novo = Cliente.create({ cpf: input.cpf, corretorId, origem: 'HUB' })
			novo.informarDados({ nome: input.nome, telefone: input.telefone, email: input.email })
			if (input.renda) novo.declararRenda(rendaDo(input.renda))

			const gravado = await this.clientes.insertOrFind(novo, tx)
			if (gravado.id.value !== novo.id.value) throw this.cpfJaCadastrado(gravado, ctx)

			await this.auditar(tx, ctx, {
				entidade: 'cliente',
				entidadeId: novo.id.value,
				clienteId: novo.id.value,
				dados: { corretorId, consentimento: input.consentimento === true },
			})
			return { clienteId: novo.id.value, resultado: null, leadId: null }
		})
	}

	/**
	 * O CPF repetido, com o alcance de quem cadastra (fase 1C da spec
	 * `2026-09-23-hub-sem-admin-design.md`, estado A14.1).
	 *
	 * A pergunta é de carteira: o único papel deste usecase é o corretor (`CARTEIRA`), e `alcanca`
	 * responde exatamente isso, com o cliente já na mão. O `findNoEscopo` do repositório existe
	 * para o correspondente, que alcança pela negociação e não cadastra.
	 *
	 * No alcance, o 409 leva o id em `publicDetails` e a tela abre o cliente. Fora dele (cliente de
	 * outro corretor, ou ainda sem corretor), o 409 diz só que o CPF já é cliente. Isso quem cadastra
	 * já sabia antes desta fase; o que não sai é id, nome, corretor ou etapa.
	 */
	private cpfJaCadastrado(existente: Cliente, ctx: ExecutionContext): BaseError<ApplicationErrors> {
		if (alcanca(escopoDe(ctx.usuario as AuthenticatedUser), existente.corretorId?.value ?? null)) {
			return new BaseError<ApplicationErrors>('CLIENTE_JA_CADASTRADO', undefined, {
				clienteId: existente.id.value,
			})
		}
		return new BaseError<ApplicationErrors>('CLIENTE_FORA_DA_CARTEIRA')
	}

	/**
	 * O corretor cadastra na própria carteira. O Dono não tem carteira: o cliente vai para quem o
	 * `EscolherCorretor` sortear, dentro da transação do cadastro, que trava o escolhido contra uma
	 * saída simultânea.
	 */
	private async corretorResponsavel(ctx: ExecutionContext, tx: Transaction): Promise<string> {
		if (ctx.usuario!.papel === Papel.CORRETOR) return ctx.usuario!.id
		const { corretorId } = await this.escolherCorretor.execute({}, { ...ctx, tx })
		if (!corretorId) throw new BaseError<ApplicationErrors>('SEM_CORRETOR_ATIVO')
		return corretorId
	}
}
