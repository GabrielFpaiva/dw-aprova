// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { ChaveDaDuda, MensagemRepository } from '@atendimento/repositories'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { Responder } from '@atendimento/usecases'
import { erroParaOLog } from '@shared/log/erroParaOLog'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'

/** A espera antes de responder, reiniciada a cada mensagem: junta as mensagens seguidas (o `debounceMs` da Larissa). */
export const ESPERA_ANTES_DE_RESPONDER_MS = 8000
/** Ao subir, quem escreveu nesta janela e ficou sem resposta é atendido (o Render reinicia a cada merge). */
export const JANELA_DE_RETOMADA_MS = 60 * 60_000

/**
 * Quem põe a Duda para responder, dentro do processo da API. Uma fila por conversa (uma rodada por vez, as conversas em
 * paralelo), com a espera curta antes de cada rodada. É o `fila.ts` e o `Executor` da Larissa.
 *
 * shortcut: a fila e a espera vivem em memória, como na Larissa; a mensagem já está no banco antes do 200, e o que se perde
 * num reinício volta pelo `retomar()`. Com mais de uma instância da API, duas poderiam responder a mesma conversa: aí a
 * fila vai para o banco.
 */
@injectable()
export class Atendente {
	protected espera = ESPERA_ANTES_DE_RESPONDER_MS
	private caudas = new Map<string, Promise<void>>()
	private esperas = new Map<string, { timer: ReturnType<typeof setTimeout>; soltar: () => void }>()
	private pendentes = new Set<Promise<unknown>>()

	constructor(
		private readonly responder: Responder,
		private readonly mensagens: MensagemRepository,
		private readonly chave: ChaveDaDuda,
	) {}

	/** Responde a conversa depois da espera; outra mensagem antes do fim dela recomeça a conta. */
	agendar(conversaId: string): void {
		const anterior = this.esperas.get(conversaId)
		if (anterior) {
			clearTimeout(anterior.timer)
			anterior.soltar()
		}
		this.rastrear(
			new Promise<void>(soltar => {
				const timer = setTimeout(() => {
					this.esperas.delete(conversaId)
					this.naFila(conversaId).then(soltar)
				}, this.espera)
				this.esperas.set(conversaId, { timer, soltar })
			}),
		)
	}

	/**
	 * Agenda quem escreveu na última hora e ficou sem resposta. O `Responder` decide se fala. O que chegou com a chave da
	 * gerente desligada fica de fora: religada, a Duda responde só à próxima mensagem (Codex na #448).
	 */
	async retomar(): Promise<number> {
		const religada = (await this.chave.ligadaDesde())?.getTime() ?? 0
		const desde = new Date(Math.max(Date.now() - JANELA_DE_RETOMADA_MS, religada))
		const conversas = await this.mensagens.aguardandoResposta(desde)
		for (const conversaId of conversas) this.agendar(conversaId)
		return conversas.length
	}

	/** Espera tudo o que está agendado ou rodando terminar (para teste e para desligar). */
	async ocioso(): Promise<void> {
		while (this.pendentes.size) await Promise.allSettled([...this.pendentes])
	}

	/** Uma rodada por vez por conversa: a próxima entra na cauda, que nunca rejeita. */
	private naFila(conversaId: string): Promise<void> {
		const cauda = (this.caudas.get(conversaId) ?? Promise.resolve()).then(() => this.rodar(conversaId))
		this.caudas.set(conversaId, cauda)
		void cauda.then(() => {
			if (this.caudas.get(conversaId) === cauda) this.caudas.delete(conversaId)
		})
		return cauda
	}

	private async rodar(conversaId: string): Promise<void> {
		try {
			const { responderDeNovo } = await this.responder.execute({ conversaId })
			if (responderDeNovo) this.agendar(conversaId)
		} catch (erro) {
			const codigo = erro instanceof BaseError ? erro.code : 'ERRO_INESPERADO'
			console.error(`[atendimento] rodada falhou ${codigo}\n${erroParaOLog(erro)}`)
		}
	}

	private rastrear(promessa: Promise<unknown>): void {
		this.pendentes.add(promessa)
		const tirar = () => this.pendentes.delete(promessa)
		promessa.then(tirar, tirar)
	}
}
