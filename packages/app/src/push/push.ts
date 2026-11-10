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
	/** Tira da bandeja do sistema as notificações entregues: no fim da sessão, os avisos eram de quem saiu. */
	limparEntregues(): Promise<void>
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
	caixa: Pick<
		CaixaDeAvisos,
		'receber' | 'esvaziar' | 'descartar' | 'bandejaDeOutraSessao' | 'marcarBandejaDeOutraSessao'
	>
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
	/**
	 * Muda a cada começo e fim de sessão. A leitura da bandeja que estava em voo quando a sessão acabou termina depois,
	 * talvez já na sessão de outra pessoa: ela confere a geração e não importa (terceira revisão do Codex na #340).
	 */
	private geracao = 0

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
		this.geracao++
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
	 *
	 * Depois de um "Sair" ou de uma sessão que caiu, a primeira leitura descarta o que estiver na bandeja, em vez de
	 * importar (Codex na #340): num aparelho dividido, o aviso da cliente que saiu apareceria como novo para quem entrou.
	 * Vale mesmo se a limpeza do fim da sessão falhou, e cobre o aviso que chegou depois dela, sem passar pela caixa (com a
	 * sessão caída, o aparelho ainda está na API em nome de quem saiu). O preço: quem entra de novo perde no sino os avisos
	 * que estavam na bandeja; a notificação do sistema já tinha sido mostrada.
	 */
	async lerBandeja(): Promise<void> {
		if (!this.comSessao) return
		const geracao = this.geracao
		const p = await this.plugin()
		try {
			const avisos = p ? await p.entregues() : []
			// a sessão desta leitura acabou (e talvez outra já tenha começado) enquanto a bandeja respondia
			if (!this.comSessao || geracao !== this.geracao) return
			if (this.d.caixa.bandejaDeOutraSessao()) {
				this.d.caixa.descartar(avisos)
				this.d.caixa.marcarBandejaDeOutraSessao(false)
				await p?.limparEntregues().catch(() => undefined)
			} else if (avisos.length > 0) this.d.caixa.receber(avisos)
		} catch {
			// sem a bandeja, o sino fica com o que chegou com o app aberto (e a marca fica para a próxima leitura)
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
	 * O fim da sessão, pelo "Sair" ou pela sessão que caiu (`sessaoCaiu.ts`): desliga a entrada de avisos até o próximo
	 * `iniciar`, esvazia o sino, marca a bandeja como de outra sessão e tenta limpá-la (o que estava nela fica lembrado
	 * como visto antes). Codex na #340: esvaziar só a caixa deixava o ouvinte e a releitura enchendo de novo na abertura.
	 */
	async encerrar(): Promise<void> {
		this.iniciou = false
		this.comSessao = false
		this.geracao++
		this.d.caixa.esvaziar()
		this.d.caixa.marcarBandejaDeOutraSessao(true)
		const p = await this.plugin()
		if (!p) return
		try {
			this.d.caixa.descartar(await p.entregues())
		} catch {
			// a bandeja que não se lê fica para a primeira leitura da próxima sessão, que a descarta
		}
		await p.limparEntregues().catch(() => undefined)
	}

	/** O "Sair": encerra a sessão do push e tira o aparelho dela da API; o próximo `iniciar` registra de novo. */
	async remover(): Promise<void> {
		const token = this.token
		this.token = null
		// a entrada de avisos desliga já (a parte síncrona do `encerrar`); a API não espera a bandeja
		const fim = this.encerrar()
		if (token) await this.d.api.removerDispositivo(token)
		await fim
	}
}
