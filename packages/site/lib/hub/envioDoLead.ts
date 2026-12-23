import { ErroDaApi } from './api'
import { mensagemDaAcao } from './falhas'
import { hora } from './formatar'

/**
 * O envio do lead a um corretor, com aceite em 5 minutos (task 63): o que a A02 do Gerente e a B02 do
 * corretor derivam das leituras. A situação vem da API pelo relógio dela; a tela a confere de novo a cada
 * segundo, para não oferecer ação que a API já recusaria (o "Aceitar" de um envio que expirou, o "Enviar"
 * escondido por um envio que já expirou). O relógio da tela é o do servidor (`agoraPeloServidor`): o do
 * aparelho pode estar minutos adiantado ou atrasado (review da #189). Sobra a latência da ida à API; o 409
 * relê a tela.
 */

/** O `agora` que veio na leitura e o instante monotônico (`performance.now()`) em que a tela a recebeu. */
export interface BaseDoRelogio {
	servidorMs: number
	recebidoEmMs: number
}

/**
 * O agora do servidor: o da leitura mais o que passou desde que ela chegou, medido pelo relógio monotônico
 * da tela (que não salta com o acerto do relógio do aparelho). Sem base (a API de antes não manda o
 * `agora`), o relógio do aparelho.
 */
export function agoraPeloServidor(base: BaseDoRelogio | null, monotonicoMs: number, local: Date): Date {
	if (!base) return local
	return new Date(base.servidorMs + Math.max(0, monotonicoMs - base.recebidoEmMs))
}

export type SituacaoDoEnvioNaFila = 'AGUARDANDO' | 'RECUSADO' | 'EXPIRADO'

export interface EnvioNaLinha {
	situacao: SituacaoDoEnvioNaFila
	/** O nome do corretor para quem foi. */
	corretor: string
	/** `Date` ou o texto ISO do JSON da API. */
	expiraEm: Date | string
	/**
	 * O envio da distribuição automática (21/12): a tentativa e de quantas, para a A02 dizer "Com Bruno · 3 min ·
	 * 2 de 3". Nulo no envio da gerente; ausente na API de antes.
	 */
	distribuicao?: { tentativa: number; de: number } | null
}

const instante = (valor: Date | string) => (valor instanceof Date ? valor : new Date(valor))

/** Aguardando só enquanto o prazo não passa no relógio da tela. */
export function situacaoNaTela(envio: EnvioNaLinha | null, agora: Date): SituacaoDoEnvioNaFila | null {
	if (!envio) return null
	if (envio.situacao === 'AGUARDANDO' && instante(envio.expiraEm).getTime() <= agora.getTime())
		return 'EXPIRADO'
	return envio.situacao
}

/** A linha da coluna do corretor na A02: "Aguardando Rafael · até 14:32". */
export function textoDoEnvio(envio: EnvioNaLinha | null, agora: Date): string | null {
	const situacao = situacaoNaTela(envio, agora)
	if (!envio || !situacao) return null
	if (situacao === 'AGUARDANDO') return `Aguardando ${envio.corretor} · até ${hora(instante(envio.expiraEm))}`
	if (situacao === 'RECUSADO') return `${envio.corretor} recusou`
	return `${envio.corretor} não respondeu a tempo`
}

/**
 * O envio vivo da A02 como aviso (task 76): "Aguardando Rafael Lima" em negrito, e embaixo "Não alterar
 * notificação • 4min", com o que falta do prazo no relógio da tela. Só o que ainda espera o aceite: o recusado
 * e o expirado seguem como texto (`textoDoEnvio`).
 */
export function seloDoEnvio(
	envio: EnvioNaLinha | null,
	agora: Date,
): { rotulo: string; apoio: string; tom: 'warn' } | null {
	if (!envio || situacaoNaTela(envio, agora) !== 'AGUARDANDO') return null
	const falta = prazoRestante(envio.expiraEm, agora).replace('expira em ', '')
	// a distribuição automática (21/12): o lead está "com" o corretor da vez, e a tentativa diz quantas faltam
	if (envio.distribuicao)
		return {
			rotulo: `Com ${envio.corretor}`,
			apoio: `Não alterar notificação • ${falta} · ${envio.distribuicao.tentativa} de ${envio.distribuicao.de}`,
			tom: 'warn',
		}
	return {
		rotulo: `Aguardando ${envio.corretor}`,
		apoio: `Não alterar notificação • ${falta}`,
		tom: 'warn',
	}
}

/**
 * O aviso do "Enviar lead" quando o lead está com um corretor pela distribuição automática (decisão de 22/12, review
 * da #439): enviar tira o lead dele na hora. Nulo no envio da gerente e no que o prazo já encerrou na tela.
 */
export function avisoDaDistribuicao(envio: EnvioNaLinha | null | undefined, agora: Date): string | null {
	if (!envio?.distribuicao || situacaoNaTela(envio, agora) !== 'AGUARDANDO') return null
	return `Este lead está com ${envio.corretor} pela distribuição automática. Enviar agora tira o lead dele e encerra a distribuição deste lead.`
}

/**
 * O "Enviar" da A02: sem envio da gerente aguardando, pela API ou porque o prazo já passou na tela. O envio da
 * distribuição não barra (a API manda `podeEnviar`): a gerente tira o lead dela na hora (22/12).
 */
export function podeEnviarAgora(
	linha: { podeEnviar: boolean; envio: EnvioNaLinha | null },
	agora: Date,
): boolean {
	return linha.podeEnviar || situacaoNaTela(linha.envio, agora) !== 'AGUARDANDO'
}

/**
 * A linha do "Enviar lead" aberto, depois de uma releitura da A02; `null` fecha o diálogo. O lead ainda na
 * lista vale por ela: fecha se ela não pode mais enviar. O que sumiu da fila inteira (`aListaEAFila`) fecha.
 * Mas a lista filtrada não é a fila (review da #192): o lead triado por outro Gerente sai de
 * `?triagem=NAO_TRIADO` e continua na fila, pronto para enviar. Aí o diálogo fica, com a última linha vista
 * (`envioComLinhaAtual`), e quem diz se ele ainda pode é a API, no envio: ele leva o responsável que o
 * diálogo mostra, e a recusa de linha velha (`RESPONSAVEL_MUDOU` entre elas) fecha com o motivo.
 */
export function linhaDoEnvioAberto<
	L extends { id: string; podeEnviar?: boolean; envio?: EnvioNaLinha | null },
>(aberto: { leadId: string; linha: L }, lista: readonly L[], aListaEAFila: boolean, agora: Date): L | null {
	const listada = lista.find(l => l.id === aberto.leadId)
	if (!listada) return aListaEAFila ? null : aberto.linha
	return listada.podeEnviar !== undefined &&
		podeEnviarAgora({ podeEnviar: listada.podeEnviar, envio: listada.envio ?? null }, agora)
		? listada
		: null
}

/**
 * O "Enviar lead" aberto com a linha relida, se o lead ainda está na lista (segundo review da #192): a linha
 * guardada é a última vista, e não a de quando o diálogo abriu. Sem ele listado, ou com a mesma linha, o
 * mesmo objeto.
 */
export function envioComLinhaAtual<A extends { leadId: string; linha: { id: string } }>(
	aberto: A,
	lista: readonly A['linha'][],
): A {
	const listada = lista.find(l => l.id === aberto.leadId)
	return listada && listada !== aberto.linha ? { ...aberto, linha: listada } : aberto
}

/** Sem responsável, o lead é enviado; com, é redistribuído (decisão 4: muda o responsável). */
export const rotuloDoEnvio = (responsavelId: string | null) =>
	responsavelId ? 'Redistribuir' : 'Enviar ao corretor'

export interface CorretorParaEnviar {
	id: string
	nome: string
	email: string
	/** O CRECI entra na leitura com a task 64 (`usuario.creci`); até lá não vem. */
	creci?: string | null
}

const semAcento = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/**
 * A busca do "Enviar lead": por nome (sem acento e sem caixa), e-mail ou CRECI, sobre a lista que a A02
 * já trouxe — a equipe cabe na tela, e buscar na API a cada tecla só somaria corridas. O responsável de
 * hoje sai da lista: o envio a ele seria recusado (`JA_E_O_RESPONSAVEL`).
 */
export function corretoresQueCasam<C extends CorretorParaEnviar>(
	lista: readonly C[],
	texto: string,
	responsavelId?: string | null,
): C[] {
	const busca = semAcento(texto)
	return lista.filter(
		c =>
			c.id !== responsavelId &&
			(!busca || [c.nome, c.email, c.creci ?? ''].some(campo => semAcento(campo).includes(busca))),
	)
}

/**
 * As recusas do envio que dizem que a linha da A02 estava velha: a tela relê, fecha o diálogo e deixa o
 * texto sobre a lista relida (a escolha de outro corretor não resolve nenhuma delas). O responsável que
 * mudou com o diálogo aberto (segundo review da #192) também: o título e o subtítulo diziam o de antes, e o
 * novo responsável, que a busca oferecia, dava `JA_E_O_RESPONSAVEL` com o diálogo aberto e contradito.
 */
const LINHA_VELHA: ReadonlySet<string> = new Set([
	'ENVIO_EM_ANDAMENTO',
	'LEAD_FORA_DA_FILA',
	'LEAD_NAO_ENCONTRADO',
	'RESPONSAVEL_MUDOU',
	'JA_E_O_RESPONSAVEL',
])

export const envioComLinhaVelha = (erro: unknown): boolean =>
	erro instanceof ErroDaApi && !!erro.codigo && LINHA_VELHA.has(erro.codigo)

const DO_ENVIO: Record<string, string> = {
	ENVIO_EM_ANDAMENTO: 'Este lead já foi enviado a um corretor, que ainda tem tempo para aceitar.',
	LEAD_FORA_DA_FILA: 'Este lead saiu da fila: abriu negociação ou foi encerrado.',
	LEAD_NAO_ENCONTRADO: 'Este lead não está mais na fila.',
	JA_E_O_RESPONSAVEL: 'Este corretor já é o responsável pelo lead.',
	RESPONSAVEL_MUDOU: 'Este lead mudou de corretor enquanto o diálogo estava aberto.',
	CORRETOR_INVALIDO: 'Este corretor não está mais ativo. Escolha outro.',
}

const DA_RESPOSTA: Record<string, string> = {
	ENVIO_EXPIRADO: 'O prazo de 5 minutos deste envio acabou, e o lead saiu da sua lista.',
	ENVIO_RETIRADO:
		'A gerente tirou este lead da distribuição e o enviou a outra pessoa. Ele saiu da sua lista.',
	ENVIO_JA_RESPONDIDO: 'Este envio já foi respondido.',
	ENVIO_NAO_ENCONTRADO: 'Este envio não está mais com você.',
	LEAD_FORA_DA_FILA: 'Este lead saiu da fila do Gerente: abriu negociação ou foi encerrado.',
}

function pelo(mapa: Record<string, string>, generica: string) {
	return (erro: unknown) =>
		mensagemDaAcao(erro, e => (e instanceof ErroDaApi && e.codigo ? (mapa[e.codigo] ?? generica) : generica))
}

const FALHA_DO_ENVIO = 'Não foi possível enviar o lead agora. Tente de novo.'
const doEnvioComum = pelo(DO_ENVIO, FALHA_DO_ENVIO)
const doEnvioASi = pelo({ ...DO_ENVIO, JA_E_O_RESPONSAVEL: 'Este lead já é seu.' }, FALHA_DO_ENVIO)
/** `aSi`: a escolha era a própria gerente (task 118), e o "responsável" da recusa é ela. */
export const mensagemDoEnvio = (erro: unknown, aSi = false) => (aSi ? doEnvioASi(erro) : doEnvioComum(erro))

/** A busca do "Enviar lead" sem resultado; sem "corretor" quando a própria gerente é opção (task 118). */
export const semResultadoDaBusca = (comVoce: boolean) =>
	comVoce ? 'Ninguém com esse nome ou e-mail.' : 'Nenhum corretor ativo com esse nome ou e-mail.'

/** O subtítulo do envio em lote; sem "corretor" quando a própria gerente é opção (task 118). */
export const subtituloDoLote = (quantos: number, comVoce: boolean) =>
	`${quantos} ${quantos === 1 ? 'lead marcado' : 'leads marcados'} · ${comVoce ? 'cada um vai a quem você escolher' : 'cada um vai ao corretor escolhido'}`
/** O aceite e a recusa: toda recusa deles é de envio que mudou, e a B02 relê. */
export const mensagemDaResposta = pelo(
	DA_RESPOSTA,
	'Não foi possível responder ao envio agora. Tente de novo.',
)

/** O texto de uma recusa do aceite, para a tela dizer o mesmo quando vê o fim do prazo antes da API (task 130.7). */
export const textoDoEnvioEncerrado = (codigo: 'ENVIO_EXPIRADO' | 'ENVIO_NAO_ENCONTRADO') =>
	DA_RESPOSTA[codigo] ?? ''

/** A recusa em que o envio acabou para o corretor; o resto (rede, 500) deixa tentar de novo. */
export const respostaEncerraOEnvio = (erro: unknown): boolean =>
	erro instanceof ErroDaApi && !!erro.codigo && erro.codigo in DA_RESPOSTA

export const avisoDoEnvio = (corretor: string) =>
	`Lead enviado a ${corretor}. Ele tem 5 minutos para aceitar.`

/** A gerente logada na leitura da A02 (task 118); a API de antes não manda, e a leitura trata como `null`. */
export interface VoceNoEnvio {
	id: string
	nome: string
	email: string
}

type OpcaoDoEnvio<C extends CorretorParaEnviar = CorretorParaEnviar> = C & { voce?: true }

/**
 * As opções do "Enviar lead": a própria gerente primeiro, como "Você (Nome)", e os corretores depois. A busca
 * e o responsável de hoje valem sobre o nome e o e-mail de verdade; só o rótulo ganha o "Você".
 */
export function corretoresDoEnvio<C extends CorretorParaEnviar>(
	lista: readonly C[],
	voce: VoceNoEnvio | null | undefined,
	texto: string,
	responsavelId?: string | null,
): OpcaoDoEnvio<C | VoceNoEnvio>[] {
	const todos: (C | VoceNoEnvio)[] = voce ? [voce, ...lista.filter(c => c.id !== voce.id)] : [...lista]
	return corretoresQueCasam(todos, texto, responsavelId).map(c =>
		voce && c.id === voce.id ? { ...c, nome: `Você (${voce.nome})`, voce: true as const } : c,
	)
}

/** O "Enviar" da linha e do lote só existe com para quem enviar: um corretor ativo ou a própria gerente. */
export const temParaQuemEnviar = (
	paraEnviar: readonly CorretorParaEnviar[],
	voce: VoceNoEnvio | null | undefined,
): boolean => paraEnviar.length > 0 || !!voce

/** O rodapé do "Enviar lead": o prazo do corretor, ou o lead que passa a ser da gerente na hora. */
export const notaDoEnvio = (aSi: boolean, emLote: boolean) =>
	aSi
		? emLote
			? 'Os leads passam a ser seus na hora.'
			: 'O lead passa a ser seu na hora.'
		: 'O corretor recebe um aviso e tem 5 minutos para aceitar. Sem resposta, o lead volta para a sua fila.'

export const avisoDoEnvioASi = (quantos: number) =>
	quantos === 1 ? 'O lead agora é seu.' : `Os ${quantos} leads agora são seus.`

/** O aviso do envio em lote: os enviados e os que já eram do corretor (ou da própria gerente, `aSi`). */
export function avisoDoLote(enviados: number, jaEram: number, nome: string, aSi: boolean): string {
	const era = jaEram === 1 ? 'era' : 'eram'
	const jaDele =
		jaEram === 0 ? '' : ` ${jaEram} já ${era} ${aSi ? (jaEram === 1 ? 'seu' : 'seus') : `de ${nome}`}.`
	const dos = aSi
		? enviados === 0
			? ''
			: avisoDoEnvioASi(enviados)
		: enviados === 0
			? ''
			: enviados === 1
				? avisoDoEnvio(nome)
				: `${enviados} leads enviados a ${nome}.`
	return (dos + jaDele).trim()
}

/** Os envios que a B02 mostra: os que ainda estão no prazo pelo relógio da tela (o do servidor). */
export function enviadosNoPrazo<E extends { expiraEm: Date | string }>(
	enviados: readonly E[],
	agora: Date,
): E[] {
	return enviados.filter(e => instante(e.expiraEm).getTime() > agora.getTime())
}

/** "expira em 4 min", e "expira em 35 s" no último minuto. */
export function prazoRestante(expiraEm: Date | string, agora: Date): string {
	const ms = instante(expiraEm).getTime() - agora.getTime()
	if (ms <= 0) return 'expirou'
	if (ms <= 60_000) {
		const segundos = Math.ceil(ms / 1000)
		return segundos === 60 ? 'expira em 1 min' : `expira em ${segundos} s`
	}
	return `expira em ${Math.ceil(ms / 60_000)} min`
}

/**
 * O aviso da A02 da gerente que recebeu o envio de outra gerente (task 118): ela aceita na B02, no modo corretor. Só o
 * que ainda vive no relógio da tela conta; o prazo dito é o do primeiro a vencer. Sem o campo (a API de antes), nada.
 */
export function avisoDosEnviosParaVoce(
	prazos: readonly (Date | string)[] | undefined,
	agora: Date,
): { titulo: string; detalhe: string } | null {
	const vivos = (prazos ?? [])
		.map(instante)
		.filter(prazo => prazo.getTime() > agora.getTime())
		.sort((a, b) => a.getTime() - b.getTime())
	const [primeiro] = vivos
	if (!primeiro) return null
	if (vivos.length === 1)
		return { titulo: 'Um lead foi enviado a você', detalhe: `Aceite até ${hora(primeiro)} no modo corretor.` }
	return {
		titulo: `${vivos.length} leads foram enviados a você`,
		detalhe: `O primeiro vence às ${hora(primeiro)}. Aceite no modo corretor.`,
	}
}
