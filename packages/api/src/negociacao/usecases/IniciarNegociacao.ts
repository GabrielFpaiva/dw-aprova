// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { UsuarioRepository } from '@equipe/repositories'
import { EstadoUnidade } from '@estoque/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { EmpreendimentoRepository, UnidadeRepository } from '@estoque/repositories'
import type { Interesse } from '@interesse/entities'
import { EstadoInteresse } from '@interesse/enums'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { InteresseRepository } from '@interesse/repositories'
import { carregarNoAlcance } from '@interesse/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { JornadaRepository } from '@jornada/repositories'
import { alvoDoInteresse, Negociacao } from '@negociacao/entities'
import type { ApplicationErrors } from '@negociacao/errors'
import { exigirCreditoLiberado, moverUnidade } from '@negociacao/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import type { AuthenticatedUser } from '@shared/auth'
import { Papel } from '@shared/auth/Papel'
import { CONSTRAINT, ehViolacaoDeUnicidade } from '@shared/db/UniqueViolation'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ProvaDeVidaProvider } from '@shared/provaDeVida'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'

export const IniciarNegociacaoInputSchema = z.object({ interesseId: z.uuid() })
export const IniciarNegociacaoOutputSchema = z.object({ id: z.string() })

/**
 * O momento em que o imóvel sai do estoque.
 *
 * Tudo numa transação: mover a unidade, criar a negociação, converter o interesse de origem e
 * encerrar os concorrentes. Se qualquer passo falhar, a unidade não pode ficar bloqueada por uma
 * venda que não existe.
 *
 * **A negociação nasce sem correspondente** (fase 1D da spec `2026-09-23-hub-sem-admin-design.md`,
 * decisão 6). Entre abrir a negociação e os documentos chegarem passam dias, e isso não é trabalho
 * do correspondente ainda: quem o atribui, junto com o processo na Caixa, é a sinalização
 * "documentação anexada" do corretor (`conducao/usecases/SinalizarDocumentacaoAnexada`).
 */
@injectable()
export class IniciarNegociacao extends Handler<
	typeof IniciarNegociacaoInputSchema,
	typeof IniciarNegociacaoOutputSchema
> {
	readonly name = 'iniciar_negociacao'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.CORRETOR, Papel.GERENTE] as const
	readonly inputSchema = IniciarNegociacaoInputSchema
	readonly outputSchema = IniciarNegociacaoOutputSchema

	constructor(
		private readonly negociacoes: NegociacaoRepository,
		private readonly interesses: InteresseRepository,
		private readonly unidades: UnidadeRepository,
		private readonly jornadas: JornadaRepository,
		private readonly clientes: ClienteRepository,
		private readonly empreendimentos: EmpreendimentoRepository,
		private readonly provaDeVida: ProvaDeVidaProvider,
		private readonly usuarios: UsuarioRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const usuario = ctx.usuario as AuthenticatedUser

		return this.withTransaction(ctx, async transaction => {
			/**
			 * Sem trava aqui, de propósito: quem serializa duas negociações é a unidade (o
			 * compare-and-set do estoque) e os índices únicos da negociação. Travar o interesse antes
			 * deixava os dois lados da corrida segurando o próprio interesse e esperando o do outro,
			 * que o `encerrarConcorrentes` encerra: deadlock. O interesse é travado e conferido de novo
			 * depois que a negociação é desta transação (review da #133).
			 */
			const visto = await carregarNoAlcance(this.interesses, input.interesseId, usuario, transaction, {
				travar: false,
			})

			/**
			 * Iniciar antes de o cliente escolher tiraria a unidade do estoque por um interesse
			 * que ninguém confirmou — e a fila do corretor esvaziaria sozinha.
			 */
			if (visto.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
				throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ESTA_PRONTO', {
					estado: visto.estado,
				})
			}

			/**
			 * Quem vai em `corretor_id`, travado antes do cliente (`FOR SHARE`, revisão da task 118): o trigger da carteira
			 * trava essa linha no INSERT da negociação, e a saída de carteira trava o usuário e depois reescreve os clientes
			 * dele. A trava de crédito logo abaixo pega o cliente; travar o usuário só no INSERT fechava o círculo (40P01).
			 * O corretor é quem chama (o alcance da carteira é o interesse dele); a gerente grava o corretor do cliente,
			 * lido sem trava, ou ela. Se uma transferência mudar o dono entre esta leitura e a trava do cliente, o trigger
			 * trava o novo depois, como antes desta correção.
			 */
			const gerente = usuario.papel === Papel.GERENTE
			const dono = gerente
				? (await this.clientes.findById(visto.clienteId.value, transaction))?.corretorId?.value
				: undefined
			await this.usuarios.findByIdCompartilhado(dono ?? usuario.id, transaction)

			await exigirCreditoLiberado(
				this.clientes,
				this.jornadas,
				visto.clienteId.value,
				transaction,
				this.provaDeVida.configurado,
			)

			/**
			 * A gerente que inicia para cliente sem corretor fica com ele (task 118, D-4), e quem decide é o cliente
			 * relido aqui, com a linha travada: o aceite de um envio ao corretor trava a mesma linha (`AceitarLead`), e
			 * quem chega depois lê o dono que o outro gravou. A trava de crédito acima já segura a linha (`FOR UPDATE`);
			 * esta, `FOR NO KEY UPDATE` como a do aceite, não pede nada a mais. Linha de um cliente só, sem tocar
			 * interesse: não entra no círculo da unidade (#133).
			 */
			if (gerente) await this.clientes.travarSemChave(visto.clienteId.value, transaction)
			const relido = gerente ? await this.clientes.findById(visto.clienteId.value, transaction) : null

			/**
			 * O alcance de novo, com o cliente travado: a leitura de cima é de antes de esperar a trava, e o
			 * aceite de um envio (task 63) que confirmou nesse meio passou o interesse a outro corretor. Seguir
			 * com o valor de antes abria a negociação em nome de quem já não é o responsável (review da #189).
			 */
			const lido = await carregarNoAlcance(this.interesses, input.interesseId, usuario, transaction, {
				travar: false,
			})

			/**
			 * Só o interesse de antes da task 93 tem unidade, e só ele mexe no estoque. O novo aponta o
			 * empreendimento com a preferência de andar: nada sai do estoque, e vários clientes negociam o
			 * mesmo prédio ao mesmo tempo (reunião de 08/10).
			 */
			if (lido.unidadeId) {
				const unidadeId = lido.unidadeId.value
				const unidade = await this.unidades.findAVenda(unidadeId, transaction)
				if (!unidade || unidade.estado !== EstadoUnidade.DISPONIVEL) {
					throw new BaseError<ApplicationErrors>('UNIDADE_INDISPONIVEL', { unidadeId })
				}

				await moverUnidade(
					this.unidades,
					unidade,
					u => u.entrarEmNegociacao(),
					{ usuarioId: usuario.id, motivo: 'negociação iniciada' },
					transaction,
				)
			} else {
				/**
				 * Sem unidade, quem diz se está à venda é o prédio: o Gerente pode tê-lo tirado de venda depois do
				 * interesse, e a B07 já o mostra "Fora de venda" (review da #223). A unidade confere isso no `findAVenda`.
				 */
				const empreendimentoId = lido.empreendimentoId?.value as string
				const predio = await this.empreendimentos.findById(empreendimentoId, transaction)
				if (!predio?.publicado) {
					throw new BaseError<ApplicationErrors>('EMPREENDIMENTO_INDISPONIVEL', { empreendimentoId })
				}
			}

			const negociacao = Negociacao.criar({
				...alvoDoInteresse(lido),
				clienteId: lido.clienteId.value,
				// O corretor do interesse, não de quem chama: é ele quem precisa continuar vendo a negociação. A gerente inicia em nome do corretor do cliente relido (#343); sem ele, no dela, que assume o cliente abaixo.
				corretorId: gerente
					? (relido?.corretorId?.value ?? usuario.id)
					: (lido.corretorId?.value ?? usuario.id),
				interesseId: lido.id.value,
				correspondenteId: null,
			})

			/**
			 * As consultas acima não decidem corrida: dois corretores leem "disponível" antes
			 * de qualquer um gravar. Quem arbitra são os índices únicos parciais, e a derrota
			 * de cada um tem a sua própria resposta de negócio — não um 500.
			 */
			try {
				await this.negociacoes.save(negociacao, transaction)
			} catch (erro) {
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_UNIDADE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('UNIDADE_JA_EM_NEGOCIACAO')
				}
				if (ehViolacaoDeUnicidade(erro, CONSTRAINT.NEGOCIACAO_CLIENTE_ATIVA_UNICA)) {
					throw new BaseError<ApplicationErrors>('CLIENTE_JA_NEGOCIA')
				}
				throw erro
			}

			/**
			 * Depois de a negociação ser desta transação (quem perdeu a unidade não chega aqui, #133) e antes de reler o
			 * interesse travado: o `atribuirCorretorSeVazio` leva junto os interesses vivos e as visitas agendadas sem
			 * dono, e a entidade de origem lida antes seria gravada de volta com o corretor nulo.
			 */
			const assumiu =
				gerente &&
				!relido?.corretorId &&
				(await this.clientes.atribuirCorretorSeVazio(negociacao.clienteId.value, usuario.id, transaction))

			/** A etapa conferida acima, agora com a linha travada: outra aba pode ter mudado no meio. */
			const interesse = await this.interesses.findByIdTravado(lido.id.value, transaction)
			if (interesse?.estado !== EstadoInteresse.UNIDADE_ESCOLHIDA) {
				throw new BaseError<ApplicationErrors>('INTERESSE_NAO_ESTA_PRONTO', {
					estado: interesse?.estado ?? null,
				})
			}
			interesse.converter()
			await this.interesses.save(interesse, transaction)

			await this.encerrarConcorrentes(interesse, transaction)

			await this.auditar(transaction, ctx, {
				entidade: 'negociacao',
				entidadeId: negociacao.id.value,
				clienteId: negociacao.clienteId.value,
				dados: { ...negociacao.alvo, ...(assumiu ? { clienteAssumido: true as const } : {}) },
			})

			return { id: negociacao.id.value }
		})
	}

	/**
	 * Os dois lados, decididos em 10/09: os outros interesses do mesmo cliente, porque ele
	 * escolheu esta unidade, e os interesses de outros clientes nesta unidade, porque ela
	 * saiu do estoque. O `Map` desduplica quem aparece nas duas listas. Sem unidade (task 93),
	 * nada saiu do estoque: os interesses de outros clientes no mesmo prédio continuam.
	 */
	private async encerrarConcorrentes(origem: Interesse, tx: Transaction): Promise<void> {
		const doCliente = await this.interesses.findVivosDoCliente(origem.clienteId.value, tx)
		const daUnidade = origem.unidadeId
			? await this.interesses.findVivosDaUnidade(origem.unidadeId.value, tx)
			: []

		const concorrentes = new Map<string, Interesse>()
		for (const outro of [...doCliente, ...daUnidade]) {
			if (outro.id.value !== origem.id.value) concorrentes.set(outro.id.value, outro)
		}

		for (const outro of concorrentes.values()) {
			outro.encerrar()
			await this.interesses.save(outro, tx)
		}
	}
}
