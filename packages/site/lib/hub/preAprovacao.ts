import type { TomSelo } from '@/components/hub/Selo'
import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import { diaMes, iniciais } from './formatar'
import { rotaDosLeads } from './leadsDoGerente'

export interface DocumentoDaPreAprovacao {
	id: string
	tipo: string
	situacao: 'ENVIANDO' | 'AGUARDANDO_REVISAO' | 'APROVADO' | 'DEVOLVIDO' | 'ABANDONADO'
	nomeArquivo: string
	enviadoEm: Date
	motivoDevolucao: string | null
	/** O "Aprovar" do corretor só confere (o Gabriel, sobre a #297): conta para a pré-aprovação, e o correspondente aprova. */
	conferidoPeloCorretorEm: Date | null
}

/** `ObterPreAprovacaoOutputSchema` (`api/src/jornada/usecases/ObterPreAprovacao.ts`), com as datas revividas. */
export interface PreAprovacaoLida {
	clienteId: string
	nome: string | null
	/**
	 * O WhatsApp do cliente (task 119, C-D5). A chave só falta com a API ainda sem publicar (o site sai primeiro): aí o
	 * bloco não diz nada, e `null` é "sem telefone cadastrado".
	 */
	telefone?: string | null
	estado: string
	/** O conjunto vigente da primeira leva e os devolvidos que esperam o reenvio, na vaga deles. */
	documentos: DocumentoDaPreAprovacao[]
	devolvidos: { tipo: string; motivo: string | null }[]
	recusa: { em: Date; motivo: string } | null
	/** Em análise: quando a leva foi mandada (a régua da fila). */
	enviadaEm: Date | null
	podeRevisar: boolean
	podeRecusar: boolean
	podeLiberar: boolean
	/** O cliente do app sem corretor (revisão do plano, J1): ninguém revisa até o Gerente atribuir. */
	semCorretor: boolean
	/** O lead que o "Atribuir corretor" envia (task 63), só quando falta o corretor. */
	leadId: string | null
}

/** O bloco aparece com a pré-aprovação em análise, e na recusa (para o Gerente liberar). */
export function estadoDoBloco(l: PreAprovacaoLida | null): 'EM_ANALISE' | 'RECUSADA' | null {
	if (l?.estado === 'EM_ANALISE') return 'EM_ANALISE'
	if (l?.estado === 'RECUSADA') return 'RECUSADA'
	return null
}

/**
 * As recusas de linha velha (a recusa do Gerente, a conferência da outra aba): a tela relê o bloco antes de dizer, então
 * o texto não manda atualizar; só quando a releitura falhou (review da #312).
 */
const LINHA_VELHA: Record<string, string> = {
	PRE_APROVACAO_NAO_ESTA_EM_ANALISE: 'A pré-aprovação já mudou.',
	DOCUMENTO_FORA_DA_PRE_APROVACAO: 'Esse documento não está mais na pré-aprovação.',
	TRANSICAO_DE_DOCUMENTO_INVALIDA: 'Esse documento já foi revisado.',
	TRANSICAO_INVALIDA: 'A pré-aprovação já mudou.',
	DOCUMENTO_NAO_ENCONTRADO: 'Esse documento não está mais disponível.',
}

const MENSAGENS: Record<string, string> = {
	// o motivo da devolução, da recusa e da liberação vai de 3 a 500 letras (`motivo: z.string().trim().min(3)`)
	ENTRADA_INVALIDA: 'Escreva o motivo com pelo menos 3 letras.',
	MOTIVO_DE_DEVOLUCAO_OBRIGATORIO: 'Escreva o motivo com pelo menos 3 letras.',
}

const codigoDe = (erro: unknown) => (erro instanceof ErroDaApi ? erro.codigo : null)

export function eLinhaVelha(erro: unknown): boolean {
	const codigo = codigoDe(erro)
	return codigo !== null && codigo in LINHA_VELHA
}

/** `relida`: a tela já mostra o bloco de agora; sem ela, a recusa de linha velha manda atualizar. */
export function mensagemDaPreAprovacao(erro: unknown, relida = true): string {
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	const codigo = codigoDe(erro)
	if (codigo && LINHA_VELHA[codigo])
		return relida ? (LINHA_VELHA[codigo] as string) : `${LINHA_VELHA[codigo]} Atualize a página.`
	return (codigo && MENSAGENS[codigo]) || 'Não foi possível agora. Tente de novo.'
}

export type ResultadoDaAcao = { ok: true } | { ok: false; erro: string; fecharDialogo: boolean }

/**
 * Uma ação do bloco (conferir, devolver, recusar, liberar) e a releitura dele. No sucesso, relê antes de devolver (o
 * diálogo fecha com a linha nova na tela). No 409 de linha velha, relê também e fecha o diálogo: o erro fica no bloco
 * relido, e repetir a ação só repetiria o 409 (review da #312). A releitura que falha não prende o diálogo. O resto
 * (o motivo curto, a rede) deixa o diálogo aberto para tentar de novo.
 */
export async function agirNaPreAprovacao(
	acao: () => Promise<unknown>,
	reler: () => Promise<boolean>,
): Promise<ResultadoDaAcao> {
	const relerSemLancar = () => reler().catch(() => false)
	try {
		await acao()
	} catch (erro) {
		if (!eLinhaVelha(erro)) return { ok: false, erro: mensagemDaPreAprovacao(erro), fecharDialogo: false }
		const relida = await relerSemLancar()
		return { ok: false, erro: mensagemDaPreAprovacao(erro, relida), fecharDialogo: true }
	}
	await relerSemLancar()
	return { ok: true }
}

/** A ordem das vagas no bloco, a do desenho (`y2F4k`): o que não está aqui vai ao fim. */
const ORDEM = ['RG_CPF', 'CONTRACHEQUE', 'EXTRATO_BANCARIO', 'COMPROVANTE_RESIDENCIA']

/** Os nomes do pen para os documentos do onboarding (a C01 do correspondente os usa nas pré-análises). */
export const NOME: Record<string, string> = {
	RG_CPF: 'Documento de identidade',
	CONTRACHEQUE: 'Contracheque',
	EXTRATO_BANCARIO: 'Extrato bancário',
	COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
}

/**
 * O nome do pen do documento. Com mais de um contracheque, o `maisRecente` os distingue ("mais recente" e "anterior"):
 * a regra do bloco da pré-aprovação e da C01 do correspondente. Tipo que o pen não conhece: `undefined`.
 */
function nomeDoDocumento(tipo: string, doTipo: number, maisRecente: boolean): string | undefined {
	if (tipo === 'CONTRACHEQUE' && doTipo > 1)
		return maisRecente ? 'Contracheque mais recente' : 'Contracheque anterior'
	return NOME[tipo]
}

/**
 * Os documentos que a C01 do correspondente lista de um cliente: só os aguardando, com o nome do pen (`nome` fica
 * `undefined` no tipo que o pen não conhece, para quem chama escolher). A API manda do envio mais antigo ao mais
 * recente, então o último do tipo é o mais recente.
 */
export function documentosDaPreAnalise<D extends { tipo: string; situacao: string }>(
	documentos: D[],
): { documento: D; nome: string | undefined }[] {
	const aguardando = documentos.filter(d => d.situacao === 'AGUARDANDO_REVISAO')
	return aguardando.map(documento => {
		const doTipo = aguardando.filter(x => x.tipo === documento.tipo)
		return { documento, nome: nomeDoDocumento(documento.tipo, doTipo.length, doTipo.at(-1) === documento) }
	})
}

export interface LinhaDaPreAprovacao {
	id: string
	tipo: string
	nome: string
	detalhe: string
	devolvido: boolean
	selo: { rotulo: string; tom: TomSelo }
	/** Aguardando e sem a conferência do corretor: "Devolver" e "Aprovar" aparecem (com `podeRevisar`). */
	revisavel: boolean
}

/** O motivo no meio da frase: a primeira letra minúscula, menos quando a palavra é sigla ("RG", "CNH"). */
const noMeioDaFrase = (motivo: string) => {
	const t = motivo.trim().replace(/\.$/, '')
	return /^\p{Lu}{2}/u.test(t) ? t : t.charAt(0).toLocaleLowerCase('pt-BR') + t.slice(1)
}

function seloDe(d: DocumentoDaPreAprovacao): { rotulo: string; tom: TomSelo } {
	if (d.situacao === 'DEVOLVIDO') return { rotulo: 'Devolvido', tom: 'warn' }
	if (d.situacao === 'APROVADO') return { rotulo: 'Aprovado', tom: 'green' }
	if (d.conferidoPeloCorretorEm) return { rotulo: 'Conferido', tom: 'green' }
	return { rotulo: 'Aguardando', tom: 'info' }
}

/**
 * As linhas do bloco, na ordem do desenho. Os contracheques vão do mais recente ao anterior, pelo envio. O RG veio da
 * identidade, com o rosto comparado no celular do cliente (spec de 17/11); o resto, pelo app.
 */
export function linhasDaPreAprovacao(l: PreAprovacaoLida): LinhaDaPreAprovacao[] {
	const posicao = (tipo: string) => (ORDEM.includes(tipo) ? ORDEM.indexOf(tipo) : ORDEM.length)
	const ordenados = [...l.documentos].sort(
		(a, b) => posicao(a.tipo) - posicao(b.tipo) || b.enviadoEm.getTime() - a.enviadoEm.getTime(),
	)
	return ordenados.map(d => {
		const doTipo = ordenados.filter(x => x.tipo === d.tipo)
		const nome = nomeDoDocumento(d.tipo, doTipo.length, doTipo[0] === d) ?? d.tipo
		const devolvido = d.situacao === 'DEVOLVIDO'
		const detalhe = devolvido
			? `Devolvido: ${noMeioDaFrase(d.motivoDevolucao ?? 'sem motivo')}. O cliente reenvia pelo app.`
			: d.tipo === 'RG_CPF'
				? `Rosto comparado no celular do cliente em ${diaMes(d.enviadoEm)}`
				: `Enviado pelo app em ${diaMes(d.enviadoEm)}`
		return {
			id: d.id,
			tipo: d.tipo,
			nome,
			detalhe,
			devolvido,
			selo: seloDe(d),
			revisavel: d.situacao === 'AGUARDANDO_REVISAO' && d.conferidoPeloCorretorEm === null,
		}
	})
}

/** Uma linha de `GET /pre-aprovacoes` (`ListarPreAprovacoesOutputSchema`), com a data revivida. */
export interface LinhaDaFilaLida {
	clienteId: string
	nome: string | null
	enviadaEm: Date
	/** Os documentos do conjunto vigente que esperam a conferência do corretor. */
	aguardando: number
	/** O cliente do app sem corretor (J1): só o Gerente vê, e atribui um. */
	semCorretor: boolean
	leadId: string | null
}

export interface LinhaDaFila {
	id: string
	iniciais: string
	titulo: string
	quando: string
	selo: { tom: TomSelo; rotulo: string }
	href: string
}

const SEM_NOME = 'Cliente sem nome'

function seloDaFila(l: LinhaDaFilaLida): { tom: TomSelo; rotulo: string } {
	if (l.semCorretor) return { tom: 'warn', rotulo: 'Atribuir corretor' }
	// tudo conferido e a pré-aprovação ainda em análise: falta o cliente reenviar o devolvido
	if (l.aguardando === 0) return { tom: 'neutro', rotulo: 'Esperando o cliente' }
	return { tom: 'info', rotulo: `${l.aguardando} aguardando` }
}

/** As linhas da fila (`UDoEj`), na ordem da API (a mais antiga primeiro); cada uma leva à ficha do cliente. */
export function linhasDaFila(itens: readonly LinhaDaFilaLida[]): LinhaDaFila[] {
	return itens.map(l => ({
		id: l.clienteId,
		iniciais: iniciais(l.nome ?? SEM_NOME),
		titulo: l.nome ?? SEM_NOME,
		quando: `enviada em ${diaMes(l.enviadaEm)}`,
		selo: seloDaFila(l),
		href: `/dwhub/clientes/${l.clienteId}`,
	}))
}

/** O subtítulo da fila: o corretor revisa (R1); o Gerente só acompanha, recusa e atribui. */
export function subtituloDasPreAprovacoes(n: number, papel: 'CORRETOR' | 'GERENTE'): string {
	const clientes = `${n} ${n === 1 ? 'cliente' : 'clientes'} do app`
	return papel === 'CORRETOR' ? `${clientes} esperando a sua revisão` : `${clientes} em pré-aprovação`
}

/**
 * O "Atribuir corretor" do cliente do app sem corretor que confira (J1; também o da Gerente desativada, task 118):
 * a A02 buscando pelo nome, onde o Gerente envia o lead (task 63). A busca é do nome, e não do id, porque a A02 não
 * abre um lead pela URL. Sem o recorte `SEM_CORRETOR`: o lead do cliente de dono desativado tem responsável, e esse
 * recorte o esconderia.
 */
export function destinoDeAtribuirCorretor(nome: string | null): string {
	return rotaDosLeads({ estado: null, corretor: null, busca: nome ?? '', atribuicao: null })
}
