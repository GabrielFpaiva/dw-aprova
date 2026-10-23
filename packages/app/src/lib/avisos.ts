/**
 * O sino do Explorar (task 112): a caixa dos avisos de push que chegaram a este aparelho. A API não tem leitura de
 * notificações do cliente (a central da `notificacao` é da equipe), então a caixa é do aparelho: o que o push entregou
 * com o app aberto e o que ficou na bandeja do sistema (`Push.lerBandeja`). Lido ou não, é daqui; o "Sair" esvazia.
 */

/** Um aviso como o plugin de push entrega (nativo ou web), antes de entrar na caixa. */
export type NotificacaoDoPush = {
	titulo?: string
	corpo?: string
	/** O `data` do FCM: o lembrete de visita manda `visitaId` e `tipo`. */
	dados?: Record<string, string>
	/** Quando chegou, se a plataforma diz. O Android não diz da bandeja: o aviso fica sem hora. */
	chegouEm?: number
}

export type Aviso = {
	id: string
	titulo: string
	corpo: string
	/** O `tipo` do `data` do push (`CONFIRMACAO`, `LEMBRETE_24H`...), que escolhe o ícone (`iconeDoAviso`). */
	tipo: string | null
	/** Quando chegou, se a plataforma disse: é a hora que a tela mostra. */
	chegouEm: number | null
	/**
	 * A posição do aviso na caixa (`compararAvisos`): a hora de entrega, ou, sem ela, a hora em que a caixa o achou pela
	 * primeira vez. Gravada no aviso, para o sem hora não mudar de lugar nas leituras seguintes.
	 */
	achadoEm: number
	lido: boolean
}

export const LIMITE_DE_AVISOS = 20
/**
 * Quantos avisos a caixa lembra ter visto, à parte dos 20 que mostra (Codex na #340): com mais de 20 na bandeja, o que
 * saía da lista voltava como novo a cada releitura. Com teto, para não crescer sem fim.
 */
export const LIMITE_DE_VISTOS = 200
const CHAVE_DOS_VISTOS = 'dw.avisos.vistos'
const CHAVE_DA_BANDEJA_ALHEIA = 'dw.avisos.bandejaDeOutraSessao'

/** Para onde o aviso leva, pelo sino ou pela notificação: a Minha compra, porque o app não tem tela de visita (spec da 31). */
export const DESTINO_DO_AVISO = '/minha-compra'
const CHAVE = 'dw.avisos'

type Armazenamento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/**
 * A visita, o tipo e o texto: o mesmo aviso lido duas vezes (chegou com o app aberto e ainda está na bandeja) conta uma
 * vez só, e a mesma visita que muda de horário duas vezes conta duas, porque o texto traz o horário novo.
 */
export function idDoAviso(n: NotificacaoDoPush): string {
	return [n.dados?.visitaId ?? '', n.dados?.tipo ?? '', n.titulo ?? '', n.corpo ?? ''].join('|')
}

/** O guardado sem `tipo` (de antes do ícone) ou sem `achadoEm` (de antes da ordem) vale, com o que faltava preenchido. */
function ehAviso(
	a: unknown,
): a is Omit<Aviso, 'tipo' | 'achadoEm'> & { tipo?: string | null; achadoEm?: number } {
	if (a === null || typeof a !== 'object') return false
	const x = a as Record<string, unknown>
	return (
		typeof x.id === 'string' &&
		typeof x.titulo === 'string' &&
		typeof x.corpo === 'string' &&
		(x.tipo === undefined || x.tipo === null || typeof x.tipo === 'string') &&
		(x.chegouEm === null || typeof x.chegouEm === 'number') &&
		(x.achadoEm === undefined || typeof x.achadoEm === 'number') &&
		typeof x.lido === 'boolean'
	)
}

function lerAvisos(texto: string | null): Aviso[] {
	try {
		const guardado = JSON.parse(texto ?? '[]') as unknown
		if (!Array.isArray(guardado) || !guardado.every(ehAviso)) return []
		return guardado
			.map(a => ({ ...a, tipo: a.tipo ?? null, achadoEm: a.achadoEm ?? a.chegouEm ?? 0 }))
			.sort(compararAvisos)
			.slice(0, LIMITE_DE_AVISOS)
	} catch {
		return []
	}
}

/**
 * A ordem da caixa, a única: o mais novo primeiro, pela `achadoEm`; empatados (o lote sem hora achado na mesma leitura),
 * pelo id. Não depende da ordem em que os avisos chegaram nem de qual caminho os trouxe.
 */
export function compararAvisos(a: Aviso, b: Aviso): number {
	if (a.achadoEm !== b.achadoEm) return b.achadoEm - a.achadoEm
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/**
 * A regra da caixa (terceira revisão do Codex na #340), por onde passa todo aviso que entra, em primeiro plano ou da
 * bandeja:
 *
 * - a caixa nova é a ordenação de tudo (o que já estava e o que chegou, sem os já vistos) por `compararAvisos`, cortada
 *   em 20. O conjunto inteiro, e não só o lote: o lote velho da bandeja não passa na frente do aviso novo que já estava;
 * - o aviso sem hora (o da bandeja do Android, cuja ordem o Capacitor não dá: `PushNotificationsPlugin` monta a lista
 *   com `getActiveNotifications()`, sem `postTime`) recebe `agora`, a hora da leitura em que foi achado;
 * - vai para os vistos o que está na caixa ou é mais velho que o mais velho que ficou. Como a ordem é total, o que o
 *   corte tira é sempre mais velho que os 20 que ficaram, e não volta; nada mais novo que eles fica de fora.
 *
 * Pura: devolve a caixa (a mesma referência, se nada mudou) e os ids a lembrar como vistos.
 */
export function juntarNaCaixa(
	atual: readonly Aviso[],
	chegando: readonly NotificacaoDoPush[],
	jaVisto: (id: string) => boolean,
	agora: number,
): { caixa: readonly Aviso[]; vistos: string[] } {
	const naCaixa = new Set(atual.map(a => a.id))
	const novos = new Map<string, Aviso>()
	const passaram = new Set<string>()
	for (const n of chegando) {
		const titulo = n.titulo?.trim() ?? ''
		const corpo = n.corpo?.trim() ?? ''
		if (!titulo && !corpo) continue
		const id = idDoAviso(n)
		passaram.add(id)
		if (naCaixa.has(id) || novos.has(id) || jaVisto(id)) continue
		novos.set(id, {
			id,
			titulo,
			corpo,
			tipo: n.dados?.tipo ?? null,
			chegouEm: n.chegouEm ?? null,
			achadoEm: n.chegouEm ?? agora,
			lido: false,
		})
	}
	if (novos.size === 0) return { caixa: atual, vistos: [...passaram] }
	const todos = [...atual, ...novos.values()].sort(compararAvisos)
	const cortada = todos.slice(0, LIMITE_DE_AVISOS)
	// tudo o que chegou ficou de fora: a caixa é a mesma, e a referência também (o `useSyncExternalStore` não re-renderiza)
	const caixa = cortada.length === atual.length && cortada.every((a, i) => a === atual[i]) ? atual : cortada
	const ficou = new Set(caixa.map(a => a.id))
	const maisVelhoQueFicou = caixa[caixa.length - 1] as Aviso
	const vistos = [...passaram].filter(id => {
		if (ficou.has(id)) return true
		const aviso = novos.get(id) ?? atual.find(a => a.id === id)
		// o já visto antes, fora da caixa, segue visto
		return aviso === undefined || compararAvisos(aviso, maisVelhoQueFicou) > 0
	})
	return { caixa, vistos }
}

/**
 * A marca de um aviso na memória do que já foi visto: um hash do id (FNV-1a de 32 bits), para o aparelho não guardar o
 * texto do aviso de quem saiu. Colisão entre 200 avisos é desprezível, e o pior caso é um aviso que não aparece no sino
 * (a notificação do sistema chegou do mesmo jeito).
 */
function marcaDoAviso(id: string): string {
	let h = 0x811c9dc5
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i)
		h = Math.imul(h, 0x01000193)
	}
	return (h >>> 0).toString(36)
}

function lerVistos(armazenamento: Armazenamento | null): string[] {
	try {
		const guardado = JSON.parse(armazenamento?.getItem(CHAVE_DOS_VISTOS) ?? '[]') as unknown
		return Array.isArray(guardado) && guardado.every(v => typeof v === 'string') ? guardado : []
	} catch {
		return []
	}
}

/**
 * A caixa, guardada no aparelho. Aba anônima ou cota cheia só fazem a caixa esquecer entre uma abertura e outra. A lista
 * só troca de referência quando muda, para o `useSyncExternalStore` não renderizar à toa.
 */
export function criarCaixaDeAvisos(
	armazenamento: Armazenamento | null = typeof localStorage === 'undefined' ? null : localStorage,
	relogio: () => number = Date.now,
	/** Quando outra aba do app muda o guardado (o evento `storage` do navegador); os testes passam um de mentira. */
	ouvirOutrasAbas: (mudou: () => void) => () => void = mudou => {
		if (typeof window === 'undefined') return () => {}
		const ouvir = (e: StorageEvent) => {
			if (e.key === null || e.key === CHAVE) mudou()
		}
		window.addEventListener('storage', ouvir)
		return () => window.removeEventListener('storage', ouvir)
	},
) {
	const lerGuardado = (chave: string): string | null => {
		try {
			return armazenamento?.getItem(chave) ?? null
		} catch {
			return null
		}
	}
	let guardado = lerGuardado(CHAVE)
	let lista: readonly Aviso[] = lerAvisos(guardado)
	const ouvintes = new Set<() => void>()
	/**
	 * O que já passou pela caixa, mostrado ou descartado, na ordem em que entrou. Sobrevive ao "Sair": o aviso de quem saiu
	 * que ainda está na bandeja não volta para quem entra (Codex na #340).
	 */
	const vistos = new Set([...lerVistos(armazenamento), ...lista.map(a => marcaDoAviso(a.id))])
	let bandejaAlheiaSemArmazenamento = false

	/**
	 * Antes de cada escrita, o que outra aba do app guardou (no navegador, duas abas dividem o `localStorage`): sem isso, a
	 * escrita de uma apagava o aviso que a outra acabou de guardar. A lista só troca de referência se o guardado mudou.
	 */
	const atualizar = (): boolean => {
		if (!armazenamento) return false
		const agora = lerGuardado(CHAVE)
		for (const marca of lerVistos(armazenamento)) if (!vistos.has(marca)) vistos.add(marca)
		if (agora === guardado) return false
		guardado = agora
		lista = lerAvisos(agora)
		return true
	}
	// a outra aba escreveu: o sino desta acompanha na hora
	let pararDeOuvir: (() => void) | null = null

	const lembrar = (ids: readonly string[]) => {
		for (const id of ids) {
			const marca = marcaDoAviso(id)
			vistos.delete(marca)
			vistos.add(marca)
		}
		while (vistos.size > LIMITE_DE_VISTOS) vistos.delete(vistos.values().next().value as string)
		try {
			armazenamento?.setItem(CHAVE_DOS_VISTOS, JSON.stringify([...vistos]))
		} catch {
			// sem armazenamento, a memória vale só nesta abertura
		}
	}
	const visto = (id: string) => vistos.has(marcaDoAviso(id))

	const trocar = (nova: readonly Aviso[]) => {
		lista = nova
		try {
			const escrito = nova.length === 0 ? null : JSON.stringify(nova)
			if (escrito === null) armazenamento?.removeItem(CHAVE)
			else armazenamento?.setItem(CHAVE, escrito)
			// só depois da escrita: se ela falha, `guardado` segue sendo o que o armazenamento tem, e `atualizar()` não lê
			// o guardado velho como se fosse de outra aba (Codex na #340)
			guardado = escrito
		} catch {
			// sem armazenamento, a caixa vale só nesta abertura
		}
		for (const avisar of ouvintes) avisar()
	}

	return {
		avisos: (): readonly Aviso[] => lista,
		/**
		 * O que chegou, por `juntarNaCaixa`, sobre a caixa de agora: é síncrono, então o lote que a bandeja demorou a entregar
		 * se junta ao aviso que chegou no meio, e não a um retrato de antes da leitura.
		 */
		receber(notificacoes: readonly NotificacaoDoPush[]): void {
			if (atualizar()) for (const avisar of ouvintes) avisar()
			const { caixa, vistos: lembrados } = juntarNaCaixa(lista, notificacoes, visto, relogio())
			if (lembrados.length > 0) lembrar(lembrados)
			if (caixa !== lista) trocar(caixa)
		},
		/** O que não é desta sessão (a bandeja de quem saiu): fica lembrado como visto, sem aparecer. */
		descartar(notificacoes: readonly NotificacaoDoPush[]): void {
			if (atualizar()) for (const avisar of ouvintes) avisar()
			if (notificacoes.length > 0) lembrar(notificacoes.map(idDoAviso))
		},
		/**
		 * A bandeja do sistema pode ter avisos de outra sessão: o "Sair" ou a sessão que caiu marcam, e a primeira leitura da
		 * sessão seguinte descarta o que estiver lá e desmarca. Guardado no aparelho, para valer depois de fechar o app.
		 */
		bandejaDeOutraSessao(): boolean {
			try {
				return armazenamento
					? armazenamento.getItem(CHAVE_DA_BANDEJA_ALHEIA) === '1'
					: bandejaAlheiaSemArmazenamento
			} catch {
				return bandejaAlheiaSemArmazenamento
			}
		},
		marcarBandejaDeOutraSessao(marcada: boolean): void {
			bandejaAlheiaSemArmazenamento = marcada
			try {
				if (marcada) armazenamento?.setItem(CHAVE_DA_BANDEJA_ALHEIA, '1')
				else armazenamento?.removeItem(CHAVE_DA_BANDEJA_ALHEIA)
			} catch {
				// sem armazenamento, a marca vale só nesta abertura
			}
		},
		marcarTodosComoLidos(): void {
			if (atualizar()) for (const avisar of ouvintes) avisar()
			if (lista.some(a => !a.lido)) trocar(lista.map(a => (a.lido ? a : { ...a, lido: true })))
		},
		/** O "Sair": os avisos são de quem estava na sessão. A memória do que já foi visto fica (não tem o texto). */
		esvaziar(): void {
			if (atualizar()) for (const avisar of ouvintes) avisar()
			if (lista.length > 0) trocar([])
			else
				try {
					armazenamento?.removeItem(CHAVE)
				} catch {
					// nada guardado que se possa apagar
				}
		},
		assinar(avisar: () => void): () => void {
			// o que outra aba guardou enquanto ninguém ouvia (o sino desmontado não escuta o `storage`)
			const mudou = atualizar()
			ouvintes.add(avisar)
			if (mudou) for (const f of ouvintes) f()
			pararDeOuvir ??= ouvirOutrasAbas(() => {
				if (atualizar()) for (const f of ouvintes) f()
			})
			return () => {
				ouvintes.delete(avisar)
				if (ouvintes.size === 0) {
					pararDeOuvir?.()
					pararDeOuvir = null
				}
			}
		},
	}
}

export type CaixaDeAvisos = ReturnType<typeof criarCaixaDeAvisos>

export const naoLidos = (avisos: readonly Aviso[]): number => avisos.filter(a => !a.lido).length

/** O nome do sino para o leitor de tela: com novas, é o número que importa. */
export function rotuloDoSino(novas: number): string {
	if (novas === 0) return 'Notificações'
	return novas === 1 ? '1 notificação nova' : `${novas} notificações novas`
}

/** O número no sino cabe em dois caracteres. */
export const numeroDoSino = (novas: number): string => (novas > 9 ? '9+' : String(novas))

/** O sino balança quando chega aviso novo, e não quando o número desce (a caixa foi lida). */
export const deveBalancar = (anterior: number, atual: number): boolean => atual > anterior

const doisDigitos = (n: number) => String(n).padStart(2, '0')

/** "agora", "há 5 min", "há 2 horas", "ontem" ou o dia. Sem a hora (o aviso da bandeja do Android), nada. */
export function quandoChegou(chegouEm: number | null, agora: number): string | null {
	if (chegouEm === null) return null
	const minutos = Math.floor((agora - chegouEm) / 60_000)
	if (minutos < 1) return 'agora'
	if (minutos < 60) return `há ${minutos} min`
	const horas = Math.floor(minutos / 60)
	if (horas < 24) return horas === 1 ? 'há 1 hora' : `há ${horas} horas`
	const dia = new Date(chegouEm)
	const ontem = new Date(agora)
	ontem.setDate(ontem.getDate() - 1)
	if (dia.toDateString() === ontem.toDateString()) return 'ontem'
	return `${doisDigitos(dia.getDate())}/${doisDigitos(dia.getMonth() + 1)}`
}
