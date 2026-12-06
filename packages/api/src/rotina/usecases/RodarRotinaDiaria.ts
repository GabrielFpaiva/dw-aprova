import { limiteDaGuarda } from '@atendimento/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ApagarMensagensAntigas } from '@atendimento/usecases'
import { diaNoNegocio } from '@followup/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Relogio } from '@hub/objects'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ApagarLeadSemContato } from '@lead/usecases'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Candidatos } from '@rotina/repositories'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { enviarResumoDiario } from '@shared/notificacao/despacho'
import { BaseError } from '@shared/types/BaseError'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ExpirarCopiaDoTitular, VarrerCopiasOrfas } from '@titular/usecases'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { AvisarFollowUpDoDia } from './AvisarFollowUpDoDia'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RecolherAnexoAbandonado } from './RecolherAnexoAbandonado'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SinalizarClienteSemContato } from './SinalizarClienteSemContato'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { SinalizarProcessoParado } from './SinalizarProcessoParado'

const DIA_MS = 24 * 60 * 60 * 1000

/** Os códigos de "outra execução já fez isto": não é falha, é corrida perdida. */
const PULADOS = new Set([
	'JA_SINALIZADO',
	'COPIA_JA_EXPIRADA',
	'MENSAGENS_JA_APAGADAS',
	'LEAD_AINDA_EM_USO',
	'LEAD_NAO_ENCONTRADO',
])
const HORA_MS = 60 * 60 * 1000

/**
 * Depois de quanto tempo um `ENVIANDO` conta como abandonado.
 *
 * Duas horas é a validade que o Supabase dá ao token da URL assinada de upload — passado o prazo,
 * aquele upload não tem como terminar. O número sai da spec do documento (seção 5), não do gosto
 * de quem escreveu.
 */
const HORAS_ATE_ABANDONO = 2

export const RodarRotinaDiariaInputSchema = z.object({})
export const RodarRotinaDiariaOutputSchema = z.object({
	processosParados: z.number(),
	clientesSemContato: z.number(),
	/** Já sinalizados por outra execução simultânea. */
	pulados: z.number(),
	/** Itens que falharam; os outros seguem, e o erro vai para o log. */
	falhas: z.number(),
	/** Uploads que nunca foram confirmados e saíram de `ENVIANDO`. */
	anexosRecolhidos: z.number(),
	/** Cópias dos dados do titular que passaram da guarda e saíram do pedido e do bucket. */
	copiasExpiradas: z.number(),
	/** Arquivos do bucket de cópias que nenhum pedido aponta, com mais de um dia. */
	copiasOrfas: z.number(),
	/** Mensagens da Duda com mais de 12 meses, apagadas de vez (D-9 do atendimento). */
	mensagensApagadas: z.number(),
	/** Conversas da Duda que saíram inteiras, porque a última mensagem passou da guarda (D-32). */
	conversasApagadas: z.number(),
	/** Follow-ups mensais que venceram e foram avisados (task 71). */
	followUpsAvisados: z.number(),
	/** Leads sem cliente sem contato há 12 meses (D-35): os que a guarda tira. Contados sempre. */
	leadsSemContato: z.number(),
	/** Os que saíram de fato: só com `LIMPEZA_DE_LEADS=apagar`. */
	leadsApagados: z.number(),
	/** Quantos destinatários receberam o resumo das 8 h. */
	resumos: z.number(),
})

/**
 * A rotina das 8 h (`pg_cron`, `0 11 * * *` UTC): detecta processos parados e clientes sem
 * contato, sinaliza cada um uma vez por parada, recolhe os uploads abandonados, expira as cópias
 * dos dados do titular (e varre as órfãs do bucket), apaga as mensagens da Duda com mais de 12 meses, avisa os follow-ups mensais do dia (task 71), e depois manda o
 * resumo diário — depois, para o resumo já levar o que acabou de ser detectado.
 *
 * `somente-leitura` porque ela mesma não escreve nada do negócio: cada sinal passa por um usecase
 * que audita, e o resumo é entrega de e-mail, como o despacho. Os e-mails `NA_HORA` dos sinais saem
 * no fim desta execução, pela fila de notificações que ela abre.
 *
 * O despacho não é injetado: sem Resend configurado ele não nasce, e a detecção — que não depende
 * de e-mail — tem de rodar mesmo assim. O resumo, então, fica para a próxima rodada.
 */
@injectable()
export class RodarRotinaDiaria extends Handler<
	typeof RodarRotinaDiariaInputSchema,
	typeof RodarRotinaDiariaOutputSchema
> {
	readonly name = 'rodar_rotina_diaria'
	readonly auditoria = 'somente-leitura'
	override readonly sistema = true
	readonly inputSchema = RodarRotinaDiariaInputSchema
	readonly outputSchema = RodarRotinaDiariaOutputSchema

	constructor(
		private readonly regras: RegrasOperacionais,
		private readonly candidatos: Candidatos,
		private readonly relogio: Relogio,
		private readonly sinalizarProcesso: SinalizarProcessoParado,
		private readonly sinalizarCliente: SinalizarClienteSemContato,
		private readonly recolherAnexo: RecolherAnexoAbandonado,
		private readonly expirarCopia: ExpirarCopiaDoTitular,
		private readonly varrerCopias: VarrerCopiasOrfas,
		private readonly avisarFollowUp: AvisarFollowUpDoDia,
		private readonly apagarMensagens: ApagarMensagensAntigas,
		private readonly apagarLead: ApagarLeadSemContato,
	) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const agora = this.relogio.agora()
		const prazos = await this.regras.prazos()
		const contagem = {
			processosParados: 0,
			clientesSemContato: 0,
			anexosRecolhidos: 0,
			copiasExpiradas: 0,
			copiasOrfas: 0,
			mensagensApagadas: 0,
			conversasApagadas: 0,
			followUpsAvisados: 0,
			leadsSemContato: 0,
			leadsApagados: 0,
			pulados: 0,
			falhas: 0,
		}
		const diasDesde = (desde: Date) => Math.floor((agora.getTime() - desde.getTime()) / DIA_MS)

		const processos = await this.candidatos.processosParados(
			new Date(agora.getTime() - prazos.processoParadoDias * DIA_MS),
		)
		for (const p of processos) {
			const resultado = await this.tentar(() =>
				this.sinalizarProcesso.execute(
					{ processoId: p.processoId, clienteId: p.clienteId, desde: p.desde, dias: diasDesde(p.desde) },
					ctx,
				),
			)
			if (resultado === 'ok') contagem.processosParados += 1
			else contagem[resultado] += 1
		}

		const clientes = await this.candidatos.clientesSemContato(
			new Date(agora.getTime() - prazos.clienteSemContatoDias * DIA_MS),
		)
		for (const c of clientes) {
			const resultado = await this.tentar(() =>
				this.sinalizarCliente.execute(
					{ clienteId: c.clienteId, desde: c.desde, dias: diasDesde(c.desde) },
					ctx,
				),
			)
			if (resultado === 'ok') contagem.clientesSemContato += 1
			else contagem[resultado] += 1
		}

		const anexos = await this.candidatos.anexosAbandonados(
			new Date(agora.getTime() - HORAS_ATE_ABANDONO * HORA_MS),
		)
		for (const a of anexos) {
			const resultado = await this.tentar(() =>
				this.recolherAnexo.execute(
					{
						documentoId: a.documentoId,
						clienteId: a.clienteId,
						enviadoEm: a.enviadoEm,
						horas: Math.floor((agora.getTime() - a.enviadoEm.getTime()) / HORA_MS),
					},
					ctx,
				),
			)
			if (resultado === 'ok') contagem.anexosRecolhidos += 1
			else contagem[resultado] += 1
		}

		for (const pedidoId of await this.candidatos.copiasVencidas(agora)) {
			const resultado = await this.tentar(() => this.expirarCopia.execute({ pedidoId, agora }, ctx))
			if (resultado === 'ok') contagem.copiasExpiradas += 1
			else contagem[resultado] += 1
		}

		// Depois da expiração, para o que ela não conseguiu apagar já entrar como órfão amanhã.
		const varredura = await this.tentar(async () => {
			const { removidas } = await this.varrerCopias.execute(
				{ limite: new Date(agora.getTime() - DIA_MS) },
				ctx,
			)
			contagem.copiasOrfas = removidas
		})
		if (varredura !== 'ok') contagem[varredura] += 1

		// A guarda das mensagens da Duda (D-9). A leitura também passa pelo `tentar`: falhando, o resumo sai do mesmo jeito.
		const antesDe = limiteDaGuarda(agora)
		let comMensagemAntiga: string[] = []
		const guarda = await this.tentar(async () => {
			comMensagemAntiga = await this.candidatos.conversasComMensagemAntesDe(antesDe)
		})
		if (guarda !== 'ok') contagem[guarda] += 1
		for (const conversaId of comMensagemAntiga) {
			const resultado = await this.tentar(async () => {
				const { apagadas, conversaApagada } = await this.apagarMensagens.execute({ conversaId, antesDe }, ctx)
				contagem.mensagensApagadas += apagadas
				if (conversaApagada) contagem.conversasApagadas += 1
			})
			if (resultado !== 'ok') contagem[resultado] += 1
		}

		// Antes do resumo, como os sinais: quem escolheu o resumo diário recebe o follow-up de hoje nele. A
		// leitura também passa pelo `tentar`: falhando, conta como falha e o resumo sai (review da #191).
		let followUpsDoDia: string[] = []
		const leitura = await this.tentar(async () => {
			followUpsDoDia = await this.candidatos.followUpsDoDia(diaNoNegocio(agora))
		})
		if (leitura !== 'ok') contagem[leitura] += 1
		for (const followUpId of followUpsDoDia) {
			const resultado = await this.tentar(() => this.avisarFollowUp.execute({ followUpId }, ctx))
			if (resultado === 'ok') contagem.followUpsAvisados += 1
			else contagem[resultado] += 1
		}

		/**
		 * D-35: apagar não tem volta, então a rotina nasce só contando. O Gabriel vê o número de produção e liga
		 * `LIMPEZA_DE_LEADS=apagar` no Render; qualquer outro valor só conta. Antes do resumo, como o resto.
		 */
		let leads: string[] = []
		const lidos = await this.tentar(async () => {
			leads = await this.candidatos.leadsSemContato(antesDe, agora)
		})
		if (lidos !== 'ok') contagem[lidos] += 1
		contagem.leadsSemContato = leads.length
		if (process.env.LIMPEZA_DE_LEADS === 'apagar') {
			for (const leadId of leads) {
				const resultado = await this.tentar(() => this.apagarLead.execute({ leadId, antesDe, agora }, ctx))
				if (resultado === 'ok') contagem.leadsApagados += 1
				else contagem[resultado] += 1
			}
		} else if (leads.length > 0) {
			console.info(
				`rotina diária: ${leads.length} lead(s) sem cliente sem contato há 12 meses, só contados (LIMPEZA_DE_LEADS=apagar apaga)`,
			)
		}

		const resumos = await enviarResumoDiario()
		return { ...contagem, resumos }
	}

	/**
	 * Um item que falha não impede os outros. Os códigos de `PULADOS` são pulados —
	 * outra execução fez antes —, o resto vai ao log.
	 */
	private async tentar(sinalizar: () => Promise<unknown>): Promise<'ok' | 'pulados' | 'falhas'> {
		try {
			await sinalizar()
			return 'ok'
		} catch (erro) {
			if (erro instanceof BaseError && PULADOS.has(erro.code)) return 'pulados'
			console.error('rotina diária: falha ao sinalizar', { erro: erroParaOLog(erro) })
			return 'falhas'
		}
	}
}
