import { Cliente } from '@cliente/entities'
import type { ApplicationErrors as ErrosDoCliente } from '@cliente/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { Lead } from '@lead/entities'
import type { ApplicationErrors, DomainErrors } from '@lead/errors'
import type { PassagemNaFusao } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository, EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { CPFSchema } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { PedidoDoTitularRepository } from '@titular/repositories'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { garantirNaFilaDoGerente } from './filaDoGerente'

export const VincularLeadAoClienteInputSchema = z
	.object({
		/** O lead da captura, pelo caminho (`/leads/:id/vinculo`). */
		id: z.uuid(),
		/** O CPF que o Gerente (ou o corretor responsável) informou: acha o cliente, ou o cria. */
		cpf: CPFSchema.optional(),
		/** O cliente da sugestão do mesmo WhatsApp (A02): o Gerente confirma que é a mesma pessoa. */
		clienteId: z.uuid().optional(),
	})
	.refine(v => (v.cpf === undefined) !== (v.clienteId === undefined), {
		message: 'Informe o CPF ou o cliente, um dos dois.',
		path: ['cpf'],
	})

export const VincularLeadAoClienteOutputSchema = z.object({
	/** O lead que ficou: o da captura, ou, na fusão, o do cliente. */
	leadId: z.string(),
	clienteId: z.string(),
	/** O CPF não tinha cliente, e ele nasceu aqui. */
	clienteNovo: z.boolean(),
	/** O cliente já tinha lead: o da captura foi fundido nele e deixou de existir. */
	fundido: z.boolean(),
})

/**
 * O Gerente liga o lead da página de captura (sem CPF, task 60) ao cliente do CPF (task 75).
 *
 * **O corretor responsável também** (pedido de 04/11, quando o "Novo lead" passou a aceitar lead sem CPF): só
 * no lead de que é responsável (o dos outros é `LEAD_NAO_ENCONTRADO`), e só com cliente novo ou da carteira
 * dele. O cliente de outro corretor, ou ainda sem corretor, é `CLIENTE_FORA_DA_CARTEIRA`, sem dado nenhum,
 * como no "Novo cliente": sem isso, saber um CPF bastaria para puxar o cliente para si. Quem decide esses é o
 * Gerente.
 * É ação dele, e
 * explícita, na A02: o WhatsApp igual é só uma sugestão (o mesmo número pode ser de outra pessoa da família),
 * e ligar os dados de duas pessoas seria o pior erro possível num sistema que entrega "tudo sobre você" a quem
 * pede (a cópia do titular).
 *
 * Três casos, pelo CPF:
 * - **sem cliente**: o cliente nasce (`origem = HUB`) com o nome e o WhatsApp da captura, e o lead ganha o
 *   cliente;
 * - **cliente sem lead**: o lead da captura passa a ser o dele;
 * - **cliente com lead**: os dois se fundem (`Lead.fundir`) — fica o do cliente (`lead.cliente_id` é único),
 *   com a origem do mais antigo (se o cliente já tem corretor, a que aponta para ele, senão a do lead do
 *   cliente, sem o corretor de origem que não é o dele), o estado mais adiantado e a
 *   triagem mais recente; os envios ao corretor e os
 *   pedidos do titular passam a ele, e o da captura é apagado.
 *
 * **O responsável** (decisão 4): com cliente, mora no `cliente.corretor_id`. O da captura
 * (`lead.responsavel_id`) passa ao cliente sem corretor, com o que está vivo dele (a transferência de um
 * cliente, como o aceite); cliente de outro corretor é `CLIENTE_DE_OUTRO_CORRETOR` — o Gerente decide antes,
 * mandando o lead ao corretor do cliente. Com envio aguardando resposta (no lead da captura ou no do cliente)
 * é `ENVIO_EM_ANDAMENTO`: o aceite gravaria o responsável no lugar que o vínculo muda.
 *
 * **Os pedidos do titular** do lead da captura passam ao cliente: o pedido aponta sempre para onde estão os
 * dados da pessoa (task 75, LGPD).
 *
 * **Travas, na ordem do repositório** (pedido do titular → usuário → cliente → lead → envio): os pedidos do
 * titular do lead da captura, que a correção do contato trava antes do lead (`CorrigirDados`); o responsável
 * da captura com `FOR SHARE` (a saída dele ao mesmo tempo espera ou é esperada, e ele recebe o cliente só
 * ativo; o `cliente.corretor_id` que o vínculo grava toma `KEY SHARE` na linha dele); o cliente com
 * `FOR NO KEY UPDATE` (`travarSemChave`, como o aceite: serializa com o `AbrirLead` e com a negociação que
 * abre, sem fechar ciclo com a visita que o corretor agenda); o lead da captura e o do cliente com
 * `FOR UPDATE`. O lead da captura é lido antes sem trava, para saber quem travar; depois da trava ele é
 * relido, e o responsável que mudou na espera (um aceite, a saída do corretor) é `RESPONSAVEL_MUDOU`.
 * A hora (o prazo do envio) é a de depois das travas.
 */
@injectable()
export class VincularLeadAoCliente extends Handler<
	typeof VincularLeadAoClienteInputSchema,
	typeof VincularLeadAoClienteOutputSchema
> {
	readonly name = 'vincular_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE, Papel.CORRETOR] as const
	readonly inputSchema = VincularLeadAoClienteInputSchema
	readonly outputSchema = VincularLeadAoClienteOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly envios: EnvioDoLeadRepository,
		private readonly clientes: ClienteRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly carteira: CarteiraDoCorretor,
		private readonly negociacoes: NegociacaoRepository,
		private readonly pedidos: PedidoDoTitularRepository,
		private readonly distribuicao: DistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			/**
			 * Os pedidos do titular do lead antes de tudo: a correção do contato do lead (`CorrigirDados`) trava o
			 * pedido e depois o lead; travar o lead primeiro fecharia o círculo.
			 */
			await this.pedidos.travarDoLead(input.id, tx)
			/** Sem trava: só para saber quem travar, na ordem. É relido travado mais abaixo. */
			const visto = await this.leads.findByIdNoEscopo(input.id, tx)
			const corretor = ctx.usuario?.papel === Papel.CORRETOR ? ctx.usuario.id : null
			// o corretor só vê o lead de que é responsável; o dos outros não existe para ele
			if (!visto || (corretor && visto.responsavelId?.value !== corretor)) {
				throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			}
			if (visto.clienteId) throw new BaseError<DomainErrors>('LEAD_JA_VINCULADO')
			const responsavelId = visto.responsavelId?.value ?? null

			if (responsavelId) {
				const responsavel = await this.usuarios.findByIdCompartilhado(responsavelId, tx)
				if (
					!responsavel?.ativo ||
					(responsavel.papel !== Papel.CORRETOR && responsavel.papel !== Papel.GERENTE)
				) {
					throw new BaseError<ApplicationErrors>('RESPONSAVEL_MUDOU')
				}
			}

			const { cliente, novo } = await this.clienteDoVinculo(input, visto, responsavelId, tx)
			await this.clientes.travarSemChave(cliente.id.value, tx)

			const daCaptura = await this.leads.findById(input.id, { tipo: 'TODOS' }, tx)
			if (!daCaptura) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			if (daCaptura.clienteId) throw new BaseError<DomainErrors>('LEAD_JA_VINCULADO')
			if ((daCaptura.responsavelId?.value ?? null) !== responsavelId) {
				throw new BaseError<ApplicationErrors>('RESPONSAVEL_MUDOU')
			}
			await garantirNaFilaDoGerente(daCaptura, this.negociacoes, tx)
			const doCliente = novo ? null : await this.leads.findByClienteIdForUpdate(cliente.id.value, tx)

			/** O prazo do envio conferido com a hora de depois das travas (review do Codex na #189). */
			const agora = new Date()
			for (const lead of [daCaptura, doCliente]) {
				if (lead && (await this.envios.ultimoDoLead(lead.id.value, tx))?.aguardando(agora)) {
					throw new BaseError<ApplicationErrors>('ENVIO_EM_ANDAMENTO')
				}
			}

			/** O corretor do cliente relido depois da trava: o do `findByCpf` pode ser de antes da espera. */
			const corretorDoClienteId = novo
				? null
				: ((await this.clientes.findById(cliente.id.value, tx))?.corretorId?.value ?? null)
			if (corretor && !novo && corretorDoClienteId !== corretor) {
				throw new BaseError<ErrosDoCliente>('CLIENTE_FORA_DA_CARTEIRA')
			}
			if (corretorDoClienteId && responsavelId && corretorDoClienteId !== responsavelId) {
				throw new BaseError<ApplicationErrors>('CLIENTE_DE_OUTRO_CORRETOR')
			}
			if (!novo && !corretorDoClienteId && responsavelId) {
				await this.carteira.transferirCliente(cliente.id.value, responsavelId, tx)
			}

			const pedidosDoTitular = await this.pedidos.passarDoLeadAoCliente(
				daCaptura.id.value,
				cliente.id.value,
				tx,
			)

			let ficou: Lead
			let envios = 0
			let naDistribuicao: PassagemNaFusao = null
			if (doCliente) {
				/**
				 * A origem do mais antigo, salvo com o cliente que já tem corretor: ele segue com esse corretor, e o
				 * follow-up (que volta ao corretor de origem) também — decisão do Pablo, 30/09 (review da #194). Aí
				 * a fusão compara o corretor de origem de cada um com o do cliente, como o caminho sem fusão
				 * (review da #197).
				 */
				const origemDaCaptura =
					corretorDoClienteId === null && (await this.maisAntigo(daCaptura, doCliente, tx))
				const fusao = Lead.fundir(doCliente, daCaptura, { origemDaCaptura, corretorDoClienteId })
				envios = await this.envios.passarAoLead(daCaptura.id.value, doCliente.id.value, tx)
				/**
				 * Antes de o lead da captura sumir (a passagem dele iria junto, em cascata, sem envio nem aviso). Quem fica
				 * com o lead é o corretor do cliente, ou o responsável da captura, que passa a ser o do cliente.
				 */
				naDistribuicao = await this.distribuicao.passarAoLead(
					daCaptura.id.value,
					doCliente.id.value,
					corretorDoClienteId ?? responsavelId,
					tx,
				)
				await this.leads.fundir(
					fusao.lead,
					daCaptura.id.value,
					{ esperaDoDescartado: fusao.estadoDaCaptura },
					tx,
				)
				ficou = fusao.lead
			} else {
				daCaptura.vincularAoCliente(cliente.id.value, { corretorDoClienteId })
				await this.leads.vincular(daCaptura, tx)
				ficou = daCaptura
			}

			// Sem CPF, nome nem telefone: o cliente está em `cliente_id`, e o lead da captura, pelo id.
			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: ficou.id.value,
				clienteId: cliente.id.value,
				dados: {
					leadDaCapturaId: daCaptura.id.value,
					clienteNovo: novo,
					fundido: doCliente !== null,
					responsavelId,
					corretorDoClienteId,
					pedidosDoTitular: pedidosDoTitular.length,
					envios,
					...(naDistribuicao === 'PASSOU' ? { distribuicao: true as const } : {}),
					...(naDistribuicao === 'ACABOU' ? { distribuicaoEncerrada: true as const } : {}),
				},
			})

			return {
				leadId: ficou.id.value,
				clienteId: cliente.id.value,
				clienteNovo: novo,
				fundido: doCliente !== null,
			}
		})
	}

	/**
	 * O cliente do vínculo: o da sugestão (pelo id), o do CPF, ou um novo com o contato da captura. O novo
	 * entra pelo `insertOrFind`: o mesmo CPF chegando ao mesmo tempo pelo app acha o que ficou, e o vínculo
	 * segue com ele (e, se ele já trouxe lead, funde).
	 */
	private async clienteDoVinculo(
		input: this['input'],
		capturado: Lead,
		responsavelId: string | null,
		tx: Transaction,
	): Promise<{ cliente: Cliente; novo: boolean }> {
		if (input.clienteId) {
			const cliente = await this.clientes.findById(input.clienteId, tx)
			if (!cliente) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO')
			return { cliente, novo: false }
		}
		const cpf = input.cpf as string
		const existente = await this.clientes.findByCpf(cpf, tx)
		if (existente) return { cliente: existente, novo: false }

		const criado = Cliente.create({ cpf, corretorId: responsavelId, origem: 'HUB' })
		criado.informarDados({ nome: capturado.nome ?? undefined, telefone: capturado.telefone ?? undefined })
		const gravado = await this.clientes.insertOrFind(criado, tx)
		return { cliente: gravado, novo: gravado.id.value === criado.id.value }
	}

	/** O mais antigo dos dois leads: a origem dele fica (decisão 4, "gravada uma vez") no cliente sem corretor. */
	private async maisAntigo(daCaptura: Lead, doCliente: Lead, tx: Transaction): Promise<boolean> {
		const captura = await this.leads.criadoEm(daCaptura.id.value, tx)
		const cliente = await this.leads.criadoEm(doCliente.id.value, tx)
		if (!captura || !cliente) return true
		return captura.getTime() <= cliente.getTime()
	}
}
