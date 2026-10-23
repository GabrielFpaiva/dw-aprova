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
	chegouEm: number | null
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

/** O guardado sem `tipo` (de antes do ícone) vale, com o tipo nulo. */
function ehAviso(a: unknown): a is Omit<Aviso, 'tipo'> & { tipo?: string | null } {
	if (a === null || typeof a !== 'object') return false
	const x = a as Record<string, unknown>
	return (
		typeof x.id === 'string' &&
		typeof x.titulo === 'string' &&
		typeof x.corpo === 'string' &&
		(x.tipo === undefined || x.tipo === null || typeof x.tipo === 'string') &&
		(x.chegouEm === null || typeof x.chegouEm === 'number') &&
		typeof x.lido === 'boolean'
	)
}

function ler(armazenamento: Armazenamento | null): Aviso[] {
	try {
		const guardado = JSON.parse(armazenamento?.getItem(CHAVE) ?? '[]') as unknown
		if (!Array.isArray(guardado) || !guardado.every(ehAviso)) return []
		return guardado.slice(0, LIMITE_DE_AVISOS).map(a => ({ ...a, tipo: a.tipo ?? null }))
	} catch {
		return []
	}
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
) {
	let lista: readonly Aviso[] = ler(armazenamento)
	const ouvintes = new Set<() => void>()
	/**
	 * O que já passou pela caixa, mostrado ou descartado, na ordem em que entrou. Sobrevive ao "Sair": o aviso de quem saiu
	 * que ainda está na bandeja não volta para quem entra (Codex na #340).
	 */
	const vistos = new Set([...lerVistos(armazenamento), ...lista.map(a => marcaDoAviso(a.id))])
	let bandejaAlheiaSemArmazenamento = false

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
			if (nova.length === 0) armazenamento?.removeItem(CHAVE)
			else armazenamento?.setItem(CHAVE, JSON.stringify(nova))
		} catch {
			// sem armazenamento, a caixa vale só nesta abertura
		}
		for (const avisar of ouvintes) avisar()
	}

	return {
		avisos: (): readonly Aviso[] => lista,
		/** O que chegou: o que já está na caixa fica como está (lido ou não, com a hora que tinha). */
		receber(notificacoes: readonly NotificacaoDoPush[]): void {
			const conhecidos = new Set(lista.map(a => a.id))
			const novos: Aviso[] = []
			const passaram: string[] = []
			for (const n of notificacoes) {
				const titulo = n.titulo?.trim() ?? ''
				const corpo = n.corpo?.trim() ?? ''
				if (!titulo && !corpo) continue
				const id = idDoAviso(n)
				if (conhecidos.has(id) || visto(id)) {
					passaram.push(id)
					continue
				}
				conhecidos.add(id)
				novos.push({
					id,
					titulo,
					corpo,
					tipo: n.dados?.tipo ?? null,
					chegouEm: n.chegouEm ?? null,
					lido: false,
				})
			}
			// o mais novo primeiro, antes do corte em 20 (segunda revisão do Codex na #340): a bandeja do navegador vem na
			// ordem de criação, a mais velha antes; o aviso sem hora (o da bandeja do Android) conta como achado agora
			const ordenados = novos
				.map((aviso, posicao) => ({ aviso, posicao }))
				.sort((x, y) => {
					const [a, b] = [ordemDeChegada(x.aviso), ordemDeChegada(y.aviso)]
					return a === b ? x.posicao - y.posicao : b > a ? 1 : -1
				})
				.map(({ aviso }) => aviso)
			const nova = [...ordenados, ...lista].slice(0, LIMITE_DE_AVISOS)
			const ficaram = new Set(nova.map(a => a.id))
			const maisNovoQueFicou = Math.max(...nova.map(a => a.chegouEm ?? Number.NEGATIVE_INFINITY))
			for (const a of ordenados) {
				// o que entrou fica lembrado; o que ficou de fora, só se é mais velho que algum que ficou. O sem hora que ficou
				// de fora não: ele entra na leitura seguinte (uma vez), em vez de se perder
				if (ficaram.has(a.id) || (a.chegouEm !== null && a.chegouEm <= maisNovoQueFicou)) passaram.push(a.id)
			}
			if (passaram.length > 0) lembrar(passaram)
			if (novos.length > 0) trocar(nova)
		},
		/** O que não é desta sessão (a bandeja de quem saiu): fica lembrado como visto, sem aparecer. */
		descartar(notificacoes: readonly NotificacaoDoPush[]): void {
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
			if (lista.some(a => !a.lido)) trocar(lista.map(a => (a.lido ? a : { ...a, lido: true })))
		},
		/** O "Sair": os avisos são de quem estava na sessão. A memória do que já foi visto fica (não tem o texto). */
		esvaziar(): void {
			if (lista.length > 0) trocar([])
			else
				try {
					armazenamento?.removeItem(CHAVE)
				} catch {
					// nada guardado que se possa apagar
				}
		},
		assinar(avisar: () => void): () => void {
			ouvintes.add(avisar)
			return () => ouvintes.delete(avisar)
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

/**
 * A ordem de um aviso na caixa: a hora de entrega, quando a plataforma diz (o `timestamp` da notificação na web, a hora
 * do recebimento com o app aberto). Sem ela, o da bandeja do Android: o Capacitor monta a lista com o
 * `NotificationManager.getActiveNotifications()` (`PushNotificationsPlugin.getDeliveredNotifications`), cuja ordem o
 * Android não documenta, e não repassa o `postTime`. Esse conta como achado agora, o mais novo, na ordem do lote.
 */
function ordemDeChegada(aviso: Aviso): number {
	return aviso.chegouEm ?? Number.POSITIVE_INFINITY
}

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
