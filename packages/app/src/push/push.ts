import type { CaixaDeAvisos, NotificacaoDoPush } from '../lib/avisos'
import type { Lembrete } from './lembrete'

/** A plataforma que o `POST /dispositivos` grava. Mesmo enum da API (`plataforma_dispositivo`). */
export type Plataforma = 'ANDROID' | 'IOS' | 'WEB'

/**
 * O que o app usa do push, sem o tipo do plugin vazar para cá: o `@capacitor/push-notifications` no nativo
 * (`pluginNativo.ts`) e o Firebase Messaging no navegador (`pluginWeb.ts`).
 */
export interface PluginDePush {
	readonly plataforma: Plataforma
	permissao(): Promise<'concedida' | 'negada' | 'perguntar'>
	pedirPermissao(): Promise<boolean>
	registrar(): Promise<void>
	aoReceberToken(f: (token: string) => void): void
	aoTocar(f: () => void): void
	/** O aviso que chega com o app aberto: vai para o sino do Explorar (task 112). */
	aoReceber(f: (n: NotificacaoDoPush) => void): void
	/** O que ainda está na bandeja do sistema: o que chegou com o app fechado e ninguém tocou (task 112). */
	entregues(): Promise<NotificacaoDoPush[]>
}

/**
 * O push só liga com a flag de build `VITE_PUSH=true` **e** num lugar que recebe push: a plataforma nativa
 * (decisão 5 da 31) ou um navegador com service worker, `PushManager` e `Notification` (task 30). Sem o
 * `google-services.json`, o registro derruba o app no Android: a flag é o que impede isso. No iPhone, o Safari
 * só tem `PushManager` com o app adicionado à tela de início; fora dela, desligado, e o e-mail cobre.
 */
export const pushLigado = (
	env: { VITE_PUSH?: string },
	ambiente: { nativo: boolean; webSuporta: boolean },
): boolean => env.VITE_PUSH === 'true' && (ambiente.nativo || ambiente.webSuporta)

type Dependencias = {
	/** `VITE_PUSH=true` e plataforma nativa (decisão 5). Sem isso, nada do plugin carrega. */
	ligado: boolean
	plugin: () => Promise<PluginDePush>
	api: {
		registrarDispositivo(token: string, plataforma: Plataforma): Promise<unknown>
		removerDispositivo(token: string): Promise<unknown>
	}
	lembrete: Pick<Lembrete, 'perguntado' | 'marcar'>
	/** A caixa do sino do Explorar (task 112): recebe os avisos desta sessão, e o "Sair" a esvazia. */
	caixa: Pick<CaixaDeAvisos, 'receber' | 'esvaziar'>
	agora?: () => number
}

/**
 * O push de visita (task 31, decisões 4 e 5). O token fica em memória (plano R5): o plugin o entrega de novo a cada
 * registro, e o "Sair" remove o desta execução. Toda falha do plugin (sem Firebase, sem permissão) é engolida aqui:
 * aviso é enfeite, e o app segue sem ele (Review Focus 5).
 */
export class Push {
	aoTocarNaNotificacao: () => void = () => {}
	private token: string | null = null
	private carregado: Promise<PluginDePush | null> | null = null
	/** Por sessão, e não por execução: o "Sair" volta a zero, e quem entra de novo registra de novo (I6). */
	private iniciou = false
	/**
	 * Se há sessão para registrar: o token chega pelo `registration` depois do `register()`, e o que chega depois do
	 * "Sair" não associa o aparelho ao cliente que saiu (review da #304).
	 */
	private comSessao = false

	constructor(private readonly d: Dependencias) {}

	private plugin(): Promise<PluginDePush | null> {
		this.carregado ??= this.d.ligado
			? this.d
					.plugin()
					.then(p => {
						p.aoReceberToken(token => {
							if (!this.comSessao) return
							this.token = token
							void this.d.api.registrarDispositivo(token, p.plataforma).catch(() => undefined)
						})
						p.aoTocar(() => this.aoTocarNaNotificacao())
						// o aviso que chega depois do "Sair" não é de quem está no aparelho agora
						p.aoReceber(n => {
							if (this.comSessao) this.d.caixa.receber([{ ...n, chegouEm: (this.d.agora ?? Date.now)() }])
						})
						return p
					})
					.catch(() => null)
			: Promise.resolve(null)
		return this.carregado
	}

	/** No começo de cada sessão: com a permissão já dada, registra. Sem ela, não pergunta sozinho. */
	async iniciar(): Promise<void> {
		if (this.iniciou) return
		this.iniciou = true
		this.comSessao = true
		const p = await this.plugin()
		try {
			if (p && (await p.permissao()) === 'concedida') await p.registrar()
		} catch {
			// sem Firebase o registro falha: o app segue sem aviso
		}
		await this.lerBandeja()
	}

	/**
	 * Os avisos que ficaram na bandeja do sistema entram no sino: no começo da sessão e quando o app volta ao primeiro
	 * plano (`main.tsx`). A bandeja que não se lê só deixa o sino sem eles.
	 */
	async lerBandeja(): Promise<void> {
		if (!this.comSessao) return
		const p = await this.plugin()
		try {
			const avisos = p ? await p.entregues() : []
			if (this.comSessao && avisos.length > 0) this.d.caixa.receber(avisos)
		} catch {
			// sem a bandeja, o sino fica com o que chegou com o app aberto
		}
	}

	/** A pré-pergunta da 17: uma vez, e só quando o sistema ainda vai perguntar. */
	async deveOferecer(): Promise<boolean> {
		if (this.d.lembrete.perguntado()) return false
		const p = await this.plugin()
		try {
			return p !== null && (await p.permissao()) === 'perguntar'
		} catch {
			return false
		}
	}

	async aceitar(): Promise<void> {
		this.d.lembrete.marcar()
		this.comSessao = true
		const p = await this.plugin()
		try {
			if (p && (await p.pedirPermissao())) await p.registrar()
		} catch {
			// a permissão negada ou o plugin sem Firebase: nada a fazer
		}
	}

	recusar(): void {
		this.d.lembrete.marcar()
	}

	/**
	 * O "Sair": tira o aparelho desta sessão da API, esvazia o sino (os avisos eram de quem saiu) e deixa o próximo
	 * `iniciar` registrar de novo.
	 */
	async remover(): Promise<void> {
		this.d.caixa.esvaziar()
		const token = this.token
		this.token = null
		this.iniciou = false
		this.comSessao = false
		if (token) await this.d.api.removerDispositivo(token)
	}
}
