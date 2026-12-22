// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ClienteRepository } from '@cliente/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { CarteiraDoCorretor, UsuarioRepository } from '@equipe/repositories'
import { EnvioDoLead } from '@lead/entities'
import type { ApplicationErrors } from '@lead/errors'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { DistribuicaoRepository, EnvioDoLeadRepository, LeadRepository } from '@lead/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { NegociacaoRepository } from '@negociacao/repositories'
import { Papel } from '@shared/auth'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { assumirOLead } from './assumirOLead'
import { garantirNaFilaDoGerente } from './filaDoGerente'

export const EnviarLeadInputSchema = z.object({
	/** O lead, pelo caminho (`/leads/:id/envios`). */
	id: z.uuid(),
	corretorId: z.uuid(),
	/**
	 * O responsável que a tela mostra quando o Gerente envia (review da #192), `null` para "sem corretor". O
	 * diálogo aberto sobre uma linha que saiu da lista filtrada fica com o responsável de quando abriu; com
	 * este campo a API recusa o envio que partiu de uma tela velha (`RESPONSAVEL_MUDOU`). Opcional: ausente,
	 * não se confere (o site de antes não o manda).
	 */
	responsavelEsperadoId: z.uuid().nullable().optional(),
})

export const EnviarLeadOutputSchema = z.object({
	envioId: z.string(),
	expiraEm: z.date(),
})

/**
 * O Gerente envia um lead da fila dele a um corretor, que tem 5 minutos para aceitar (task 63, decisão 6
 * da supertask de 29/09). Serve o lead sem responsável e a redistribuição: o aceite muda o responsável,
 * nunca o corretor de origem (decisão 4).
 *
 * Travas, na ordem do repositório (usuário → cliente → lead → envio): o destino com `FOR SHARE` — uma
 * desativação ao mesmo tempo não deixa o envio com conta inativa, como na `EscolherCorrespondente` — e o
 * lead com `FOR UPDATE`, que serializa dois Gerentes enviando o mesmo lead: o segundo vê o envio do
 * primeiro e recebe `ENVIO_EM_ANDAMENTO`. "Um envio vivo por lead" depende do relógio e não cabe num
 * índice; é esta trava que garante. O envio vivo da distribuição automática não barra: ela tira o lead da
 * distribuição na hora (decisão de 22/12, review da #439, `retirarDaDistribuicao`).
 *
 * A gerente que vende (task 118, D-2) envia o lead a si mesma: o envio nasce aceito e os efeitos do aceite
 * (`assumirOLead`) acontecem nesta transação, com as travas do `AceitarLead` (o cliente com `travarSemChave`
 * antes do lead). A outra gerente ativa recebe como um corretor, com os 5 minutos, e aceita no modo corretor
 * (pendência `118-envio-a-outra-gerente`).
 */
@injectable()
export class EnviarLead extends Handler<typeof EnviarLeadInputSchema, typeof EnviarLeadOutputSchema> {
	readonly name = 'enviar_lead'
	readonly auditoria = 'registra'
	override readonly papeis = [Papel.GERENTE] as const
	readonly inputSchema = EnviarLeadInputSchema
	readonly outputSchema = EnviarLeadOutputSchema

	constructor(
		private readonly leads: LeadRepository,
		private readonly envios: EnvioDoLeadRepository,
		private readonly usuarios: UsuarioRepository,
		private readonly clientes: ClienteRepository,
		private readonly negociacoes: NegociacaoRepository,
		private readonly carteira: CarteiraDoCorretor,
		private readonly distribuicao: DistribuicaoRepository,
	) {
		super()
	}

	protected async handle(input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		return this.withTransaction(ctx, async tx => {
			const destino = await this.usuarios.findByIdCompartilhado(input.corretorId, tx)
			const paraGerente = destino?.papel === Papel.GERENTE
			const paraSiMesma = paraGerente && input.corretorId === ctx.usuario!.id
			if (!destino?.ativo || (destino.papel !== Papel.CORRETOR && !paraGerente)) {
				throw new BaseError<ApplicationErrors>('CORRETOR_INVALIDO')
			}

			/**
			 * No caso próprio o envio é também o aceite, e trava como ele (`AceitarLead`): o cliente com
			 * `travarSemChave` antes do lead, lido sem trava para travar na ordem e conferido de novo com o lead
			 * travado.
			 */
			const clienteId = paraSiMesma
				? ((await this.leads.findByIdNoEscopo(input.id, tx))?.clienteId?.value ?? null)
				: null
			if (clienteId) await this.clientes.travarSemChave(clienteId, tx)

			const lead = await this.leads.findById(input.id, { tipo: 'TODOS' }, tx)
			if (!lead) throw new BaseError<ApplicationErrors>('LEAD_NAO_ENCONTRADO')
			if (paraSiMesma && (lead.clienteId?.value ?? null) !== clienteId) {
				throw new BaseError<ApplicationErrors>('LEAD_FORA_DA_FILA')
			}
			await garantirNaFilaDoGerente(lead, this.negociacoes, tx)

			/** O responsável: o do cliente (decisão 4) ou, no lead da captura, o do próprio lead. */
			const responsavel = lead.clienteId
				? ((await this.clientes.findById(lead.clienteId.value, tx))?.corretorId?.value ?? null)
				: (lead.responsavelId?.value ?? null)
			/**
			 * Conferido depois das travas e antes de `JA_E_O_RESPONSAVEL`: enviar ao corretor que virou o
			 * responsável enquanto o diálogo estava aberto é a mesma tela velha, e é ela que a recusa diz.
			 * A trava é a do lead: pega o aceite (que a trava) e a troca do responsável da captura, mas não a
			 * transferência de carteira, que muda `cliente.corretor_id` sem travar o lead (terceiro review da
			 * #192). Nessa janela de milissegundos o envio sai; o lead acaba com quem o Gerente escolheu.
			 */
			if (input.responsavelEsperadoId !== undefined && input.responsavelEsperadoId !== responsavel)
				throw new BaseError<ApplicationErrors>('RESPONSAVEL_MUDOU')
			if (responsavel === input.corretorId) throw new BaseError<ApplicationErrors>('JA_E_O_RESPONSAVEL')

			/**
			 * A hora do envio é a de depois das travas (review do Codex na #189): lida antes, o envio que esperou
			 * outro Gerente nascia com parte dos 5 minutos já gastos.
			 */
			const agora = new Date()
			const ultimo = await this.envios.ultimoDoLead(lead.id.value, tx)
			const retirado = ultimo?.aguardando(agora) ? await this.retirarDaDistribuicao(ultimo, agora, tx) : null

			const envio = paraSiMesma
				? EnvioDoLead.assumir({ leadId: lead.id.value, gerenteId: input.corretorId, agora })
				: EnvioDoLead.enviar({
						leadId: lead.id.value,
						corretorId: input.corretorId,
						enviadoPor: ctx.usuario!.id,
						agora,
					})
			await this.envios.insert(envio, tx)
			/**
			 * O envio dela tira o lead da distribuição na hora (decisão de 22/12): a passada seguinte o encerraria como
			 * `MANUAL` de qualquer jeito, e assim nenhuma passada no meio o manda a mais alguém.
			 */
			await this.distribuicao.encerrar(lead.id.value, 'MANUAL', null, agora, tx)
			const assumido = paraSiMesma
				? await assumirOLead(lead, clienteId, input.corretorId, this.carteira, this.leads, tx)
				: null

			await this.auditar(tx, ctx, {
				entidade: 'lead',
				entidadeId: lead.id.value,
				clienteId: lead.clienteId?.value ?? null,
				dados: {
					envioId: envio.id.value,
					corretorId: input.corretorId,
					corretorNome: destino.nome,
					expiraEm: envio.expiraEm.toISOString(),
					...(assumido ? { aceitoNaHora: true, deId: assumido.deId } : {}),
					...(retirado ? { retirado } : {}),
				},
			})

			return { envioId: envio.id.value, expiraEm: envio.expiraEm }
		})
	}

	/**
	 * O envio vivo do lead: o da gerente barra (`ENVIO_EM_ANDAMENTO`, a regra de sempre); o da distribuição, ela tira na
	 * hora (decisão de 22/12, review da #439). O prazo dele acaba agora (`encerrarAntes`): para o corretor o lead some
	 * da lista, o aceite atrasado recebe `ENVIO_RETIRADO`, e a pausa automática não o conta como perdido.
	 *
	 * Com o lead travado o aceite não passa no meio (ele trava o lead antes do envio); a recusa trava o envio, e a
	 * releitura travada vê a resposta dela. Já respondido, não há o que tirar, e o envio segue como o de sempre.
	 */
	private async retirarDaDistribuicao(
		ultimo: EnvioDoLead,
		agora: Date,
		tx: Transaction,
	): Promise<{ envioId: string; corretorId: string } | null> {
		if (!ultimo.automatico) throw new BaseError<ApplicationErrors>('ENVIO_EM_ANDAMENTO')
		const envio = await this.envios.findByIdTravado(ultimo.id.value, tx)
		if (!envio?.aguardando(agora)) return null
		envio.encerrarAntes(agora)
		await this.envios.save(envio, tx)
		return { envioId: envio.id.value, corretorId: envio.corretorId.value }
	}
}
