import { rotuloDaOrigem } from './cadastroDeLead'
import { mesDoInstante } from './desempenho'
import { type CorretorParaEnviar, type EnvioNaLinha, prazoRestante, type VoceNoEnvio } from './envioDoLead'
import { type ConsultaDaUrl, comFiltros, lerFiltro, lerId, type MudancaDeFiltros } from './filtrosNaUrl'
import { diaMes, esperaDesde, hora } from './formatar'
import { ORIGENS_DA_FILA, type OrigemNaFila } from './leadsDoGerente'
import { custoNaTela, nomeDaCampanha } from './trafego'

/** A esteira de leads da Gerente (task 130.1): o que a tela deriva de `GET /hub/gerente/esteira` e da URL. */

export const COLUNAS_DA_ESTEIRA = ['DUDA', 'TRIAGEM', 'CORRETOR', 'VISITA', 'CREDITO', 'CONTRATO'] as const
export type ColunaDaEsteira = (typeof COLUNAS_DA_ESTEIRA)[number]
/** As colunas de pessoas e a das campanhas (task 130.6), que nem toda leitura traz. */
export type EtapaDaEsteira = 'TRAFEGO' | ColunaDaEsteira

interface PessoaDaEquipe {
	id: string
	nome: string
}

interface ColunaLida {
	agora: number
	noMes: number
	parados: number
	cartoes: {
		id: string
		nome: string
		motivo: string
		desde: string
		parado: boolean
		quando: string | null
		quantidade: number | null
		etapa: string | null
		corretor: PessoaDaEquipe | null
		origem: {
			canal: string | null
			campanha: string | null
			anuncio: string | null
			/** O nome na Meta da campanha ligada (task 130.6); a API de antes não manda. */
			nomeDaCampanha?: string | null
		}
		/** Aí o `id` é o do lead. Em Corretor, só o que está com a distribuição automática. */
		podeEnviar?: boolean
	}[]
}

/** `EsteiraDoGerenteOutputSchema`, na API. As datas ficam em texto: `reviverDatas` não pega `agora`, `desde` nem `quando`. */
export interface EsteiraLida {
	agora: string
	mes: string
	contratosNoMes: number
	meta: number | null
	parados: number
	/** A primeira resposta da Duda no mês, em segundos (task 130.5); a API de antes não manda. */
	dudaRespondeEm?: number | null
	corretores: PessoaDaEquipe[]
	/** As campanhas no ar (task 130.6), em centavos. Nulo sem leitura da Meta ou com filtro; a API de antes não manda. */
	trafego?: {
		investido: number | null
		leads: number
		custoPorLead: number | null
		campanhas: {
			id: string
			nome: string
			imagem: string | null
			investido: number | null
			leads: number
			custoPorLead: number | null
		}[]
	} | null
	/** Quem recebe lead (task 130.2) e a própria Gerente; a API de antes não manda. */
	paraEnviar?: CorretorParaEnviar[]
	voce?: VoceNoEnvio | null
	/** Todo lead que está com a distribuição automática, à vista ou não; a API de antes não manda. */
	comADistribuicao?: { id: string; nome: string; responsavel: PessoaDaEquipe | null; envio: EnvioNaLinha }[]
	/** `DUDA` pode faltar: a API de antes não a manda (task 130.5). */
	colunas: Record<Exclude<ColunaDaEsteira, 'DUDA'>, ColunaLida> & { DUDA?: ColunaLida }
}
export type CartaoLido = EsteiraLida['colunas']['TRIAGEM']['cartoes'][number]

export interface FiltrosDaEsteira {
	mes: string | null
	corretor: string | null
	canal: OrigemNaFila | null
	/** Quantos cartões trazer de cada coluna. */
	quantos: Record<ColunaDaEsteira, number>
}

/** O nome da quantidade na URL e na API; `corretor` já é o filtro. */
const CHAVE_DOS_CARTOES: Record<ColunaDaEsteira, string> = {
	DUDA: 'duda',
	TRIAGEM: 'triagem',
	CORRETOR: 'corretores',
	VISITA: 'visita',
	CREDITO: 'credito',
	CONTRATO: 'contrato',
}
/** Os limites da API: fora deles ela recusa (400). */
const CARTOES_DE_INICIO = 3
const TETO_DE_CARTOES = 1000
export const CARTOES_DO_MAIS = 20

/** O "mais N", como mudança da URL. */
export function abrirMais(coluna: ColunaDaEsteira, { quantos }: FiltrosDaEsteira): MudancaDeFiltros {
	return {
		[CHAVE_DOS_CARTOES[coluna]]: String(Math.min(quantos[coluna] + CARTOES_DO_MAIS, TETO_DE_CARTOES)),
	}
}

/** Trocar o mês ou o filtro volta as colunas ao começo. */
export const COLUNAS_FECHADAS: MudancaDeFiltros = Object.fromEntries(
	COLUNAS_DA_ESTEIRA.map(c => [CHAVE_DOS_CARTOES[c], null]),
)

const NO_MES: Record<ColunaDaEsteira, readonly [string, string]> = {
	DUDA: ['conversa', 'conversas'],
	TRIAGEM: ['lead', 'leads'],
	CORRETOR: ['lead', 'leads'],
	VISITA: ['visita', 'visitas'],
	CREDITO: ['processo', 'processos'],
	CONTRATO: ['assinado', 'assinados'],
}

/** "148 leads no mês". O de Contrato sai sem número, que é o mesmo do título da coluna. */
export function noMesDaColuna(coluna: ColunaDaEsteira, n: number): string {
	const palavra = NO_MES[coluna][n === 1 ? 0 : 1]
	return coluna === 'CONTRATO' ? `${palavra} no mês` : `${n} ${palavra} no mês`
}

export function lerFiltrosDaEsteira(
	consulta: { get(chave: string): string | null },
	agora: Date,
): FiltrosDaEsteira {
	const url = consulta as ConsultaDaUrl
	const mes = consulta.get('mes')
	const quantos = (coluna: ColunaDaEsteira) => {
		const n = Number(consulta.get(CHAVE_DOS_CARTOES[coluna]))
		return Number.isInteger(n) ? Math.min(Math.max(n, CARTOES_DE_INICIO), TETO_DE_CARTOES) : CARTOES_DE_INICIO
	}
	return {
		mes: mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) && mes <= mesDoInstante(agora) ? mes : null,
		corretor: lerId(url, 'corretor'),
		canal: lerFiltro(
			url,
			'canal',
			ORIGENS_DA_FILA.map(o => o.id),
		),
		quantos: Object.fromEntries(COLUNAS_DA_ESTEIRA.map(c => [c, quantos(c)])) as FiltrosDaEsteira['quantos'],
	}
}

/** A etapa à vista no celular (task 130.2). Só da tela: não vai à API, que já manda todas. */
export function lerEtapa(
	consulta: { get(chave: string): string | null },
	comTrafego = false,
): EtapaDaEsteira {
	const naUrl = consulta.get('etapa')
	if (comTrafego && naUrl === 'trafego') return 'TRAFEGO'
	return COLUNAS_DA_ESTEIRA.find(c => c.toLowerCase() === naUrl) ?? 'TRIAGEM'
}

export function mudancaDaEtapa(coluna: EtapaDaEsteira): MudancaDeFiltros {
	return { etapa: coluna === 'TRIAGEM' ? null : coluna.toLowerCase() }
}

/** A leitura na API com o que a URL escolheu. */
export function caminhoDaEsteira(f: FiltrosDaEsteira): string {
	const quantos = COLUNAS_DA_ESTEIRA.map(c => [
		CHAVE_DOS_CARTOES[c],
		f.quantos[c] === CARTOES_DE_INICIO ? null : String(f.quantos[c]),
	])
	return comFiltros('/hub/gerente/esteira', new URLSearchParams(), {
		mes: f.mes,
		corretor: f.corretor,
		canal: f.canal,
		...Object.fromEntries(quantos),
	})
}

/**
 * O que o `useEnvioDoLead` lê da esteira: a Triagem, onde ninguém é responsável (o `corretor` do cartão é quem não
 * aceitou), e os leads que estão com a distribuição automática.
 */
export function leadsParaEnviar(
	lida: EsteiraLida,
	{ corretor, canal }: Pick<FiltrosDaEsteira, 'corretor' | 'canal'>,
) {
	const { agora, cartoes } = lida.colunas.TRIAGEM
	const comADistribuicao = lida.comADistribuicao ?? []
	return {
		linhas: [
			...cartoes
				.filter(c => c.podeEnviar && !comADistribuicao.some(l => l.id === c.id))
				.map(c => ({ id: c.id, cliente: c.nome, corretor: null, corretorId: null, podeEnviar: true })),
			...comADistribuicao.map(({ id, nome, responsavel, envio }) => ({
				id,
				cliente: nome,
				corretor: responsavel?.nome ?? null,
				corretorId: responsavel?.id ?? null,
				podeEnviar: true,
				envio,
			})),
		],
		/** Cortada ou filtrada, a coluna não prova que o lead saiu da fila. */
		inteira: cartoes.length >= agora && corretor === null && canal === null,
		paraEnviar: lida.paraEnviar ?? [],
		voce: lida.voce ?? null,
	}
}

/**
 * No celular, `/dwhub/leads` sem nada na URL abre a Lista, e não a esteira (ordem do Gabriel, 28/12, até a esteira
 * ficar boa no celular). Com algo na URL (etapa, filtro, o `?lead=` do aviso) é a esteira que se pediu.
 */
export const celularAbreALista = (consulta: { toString(): string }, noCelular: boolean): boolean =>
	noCelular && consulta.toString() === ''

/** O link de antes da esteira, com filtro da A02: `/dwhub/leads` o manda para a Lista. */
export function ehLinkAntigoDaLista(consulta: { get(chave: string): string | null }): boolean {
	const soDaLista = ['estado', 'busca', 'atribuicao', 'origem', 'ordem', 'pagina']
	// chaves que as duas telas usam: número é da esteira, palavra é da Lista
	const nasDuas = ['triagem', 'credito']
	return (
		soDaLista.some(chave => consulta.get(chave) !== null) ||
		nasDuas.some(chave => !/^\d+$/.test(consulta.get(chave) ?? '0'))
	)
}

const ETAPAS: Record<string, string> = {
	DOCUMENTOS_RECEBIDOS: 'Documentos recebidos',
	ANALISE_CREDITO: 'Crédito aprovado, falta simular',
	SIMULACAO: 'Falta o aceite da simulação',
	AGUARDANDO_ASSINATURA: 'Falta assinar o formulário',
	DOCUMENTACAO_ENVIADA: 'Enviado ao banco',
	// o glossário do Hub não deixa dizer "Caixa" em tela (`glossario.test.ts`)
	EM_ANALISE: 'Em análise no banco',
	INCONFORME: 'Não conforme, falta corrigir',
	CONFORME: 'Conforme, falta assinar',
	CREDITO_NAO_APROVADO: 'Crédito não aprovado',
}

/** "sexta, 18/12", em Fortaleza. */
function diaDaVisita(inicio: Date): string {
	const semana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'America/Fortaleza' })
		.format(inicio)
		.replace('-feira', '')
	return `${semana}, ${diaMes(inicio)}`
}

/** "Sexta, 18/12, às 10h", em Fortaleza. */
function quandoEAVisita(inicio: Date): string {
	const dia = diaDaVisita(inicio)
	const horas = hora(inicio).replace(/^0/, '').replace(':00', 'h').replace(':', 'h')
	return `${dia.charAt(0).toUpperCase()}${dia.slice(1)}, às ${horas}`
}

/** A linha de situação do cartão. O vencido sempre diz o atraso: a cor não é o único sinal. */
export function textoDoCartao(c: CartaoLido, agora: Date): string {
	const desde = new Date(c.desde)
	const espera = esperaDesde(desde, agora)
	const emCredito = (texto: string) => (c.parado ? `${texto}, parado ${espera}` : texto)
	const emContato = (texto: string) => (c.parado ? `Sem novidade ${espera}` : texto)
	const semAceite = (texto: string) => (c.parado ? `Espera ${espera}` : `${c.corretor?.nome} ${texto}`)

	switch (c.motivo) {
		case 'CHEGOU':
			return `${c.parado ? 'Espera' : 'Chegou'} ${espera}`
		case 'ENVIO_RECUSADO':
			return semAceite('recusou')
		case 'ENVIO_EXPIRADO':
			return semAceite('não respondeu')
		case 'ESPERA_ACEITE': {
			const falta = c.quando ? prazoRestante(c.quando, agora) : 'expirou'
			return falta === 'expirou' ? 'Espera o aceite' : `Espera o aceite, ${falta.replace('expira em ', '')}`
		}
		case 'FALAR':
			return c.parado ? `Sem contato ${espera}` : 'Falar com a pessoa'
		case 'COMBINAR_VISITA':
			return emContato('Combinar a visita')
		case 'REMARCAR_VISITA':
			return emContato('Remarcar a visita')
		case 'NEGOCIACAO_CANCELADA':
			return emContato('Negociação cancelada')
		case 'VISITA_MARCADA':
			return c.quando ? quandoEAVisita(new Date(c.quando)) : 'Em andamento'
		case 'VISITA_SEM_RESULTADO':
			if (!c.quando) return c.parado ? `Sem retorno ${espera}` : 'Falta o resultado da visita'
			return `${quandoEAVisita(new Date(c.quando))}. ${c.parado ? `Sem retorno ${espera}` : 'Falta o resultado'}`
		case 'VISITOU':
			if (!c.quando) return emContato('Visitou, falta negociar')
			return `Visitou ${diaDaVisita(new Date(c.quando))}. ${emContato('Falta negociar')}`
		case 'FALTAM_DOCUMENTOS':
			return emCredito(c.quantidade === 1 ? 'Falta 1 documento' : `Faltam ${c.quantidade} documentos`)
		case 'PROCESSO':
			return emCredito(c.etapa ? (ETAPAS[c.etapa] ?? 'Em andamento') : 'Falta abrir o processo')
		case 'RETOMOU':
			return emCredito('Retomou, falta nova análise')
		case 'PEDIU_PESSOA':
			return 'Pediu uma pessoa'
		case 'FALTA_O_WHATSAPP':
			return 'Falta o WhatsApp'
		case 'CONVERSANDO':
			return 'Conversando'
		case 'ASSINOU':
			return `Assinou em ${diaMes(desde)}`
		default:
			return 'Em andamento'
	}
}

/** A coluna Tráfego, escrita. */
export interface TrafegoDaEsteira {
	investido: string
	custoPorLead: string
	campanhas: { id: string; nome: string; imagem: string | null; gasto: string; custo: string }[]
}

export function trafegoDaEsteira(lido: EsteiraLida['trafego']): TrafegoDaEsteira | null {
	if (!lido) return null
	return {
		investido: custoNaTela(lido.investido, lido.investido, '—'),
		custoPorLead: custoNaTela(lido.investido, lido.custoPorLead, 'sem lead'),
		campanhas: lido.campanhas.map(c => ({
			id: c.id,
			nome: nomeDaCampanha(c.nome),
			imagem: c.imagem,
			gasto: `${custoNaTela(c.investido, c.investido, '—')}, ${c.leads} ${c.leads === 1 ? 'lead' : 'leads'}`,
			custo:
				c.custoPorLead === null ? 'sem lead' : `${custoNaTela(c.investido, c.custoPorLead, '')} por lead`,
		})),
	}
}

/** De onde a pessoa veio: a campanha ligada, o anúncio (a Duda grava `id · título`), a campanha escrita ou o canal. */
export function origemDoCartao({
	anuncio,
	campanha,
	canal,
	nomeDaCampanha: ligada,
}: CartaoLido['origem']): string {
	if (ligada) return nomeDaCampanha(ligada)
	const titulo = anuncio?.replace(/^\d+\s*(·\s*|$)/, '')
	return titulo || campanha || rotuloDaOrigem(canal) || 'Origem não informada'
}

/** `danger` só do vencido; `warn` espera alguém; `green` deu certo. */
export type TomDoCartao = 'danger' | 'warn' | 'green'

/** O cartão como a tela o desenha. */
export interface CartaoNaTela {
	id: string
	nome: string
	situacao: string
	tom?: TomDoCartao
	/** De onde veio; na coluna Duda, quando a pessoa escreveu ou pediu alguém. */
	origem: string
	/** Escolhe o ícone. */
	tipoDaOrigem: 'CONVERSA' | 'ANUNCIO' | 'INDICACAO' | 'PLANTAO_LOJA' | 'OUTRA'
	/** O nome inteiro; a tela mostra as iniciais. */
	corretor: string | null
	/** O "Enviar ao corretor", que só a Triagem e Corretor mostram. */
	podeEnviar: boolean
	/** As respostas que a pessoa já deu à Duda, de `RESPOSTAS_DA_DUDA`. */
	respostas?: number
}

/** Renda, FGTS, carteira, restrição, nome e WhatsApp. */
export const RESPOSTAS_DA_DUDA = 6
const MOTIVOS_DA_DUDA = ['PEDIU_PESSOA', 'FALTA_O_WHATSAPP', 'CONVERSANDO']

/** O `corretor` destes é quem não aceitou, e não o dono: o nome fica só na frase. */
const SEM_DONO = ['ENVIO_RECUSADO', 'ENVIO_EXPIRADO']
const ETAPAS_QUE_ESPERAM = ['SIMULACAO', 'AGUARDANDO_ASSINATURA', 'INCONFORME']

function tomDoCartao({ parado, motivo, etapa }: CartaoLido): TomDoCartao | undefined {
	if (parado) return 'danger'
	if (motivo === 'ASSINOU') return 'green'
	if (motivo === 'ESPERA_ACEITE' || motivo === 'PEDIU_PESSOA' || motivo === 'FALTAM_DOCUMENTOS') return 'warn'
	if (motivo !== 'PROCESSO' || !etapa) return undefined
	if (etapa === 'CONFORME') return 'green'
	return ETAPAS_QUE_ESPERAM.includes(etapa) ? 'warn' : undefined
}

export function cartaoNaTela(c: CartaoLido, agora: Date): CartaoNaTela {
	if (MOTIVOS_DA_DUDA.includes(c.motivo)) {
		const espera = esperaDesde(new Date(c.desde), agora)
		return {
			id: c.id,
			nome: c.nome,
			situacao: textoDoCartao(c, agora),
			tom: tomDoCartao(c),
			origem: espera === 'agora' && c.motivo !== 'PEDIU_PESSOA' ? 'respondendo agora' : espera,
			tipoDaOrigem: 'CONVERSA',
			corretor: null,
			podeEnviar: false,
			respostas: c.quantidade ?? 0,
		}
	}
	const { canal } = c.origem
	const origem = origemDoCartao(c.origem)
	const doCanal = origem === origemDoCartao({ canal, campanha: null, anuncio: null })
	return {
		id: c.id,
		nome: c.nome,
		situacao: textoDoCartao(c, agora),
		tom: tomDoCartao(c),
		origem,
		tipoDaOrigem: !doCanal ? 'ANUNCIO' : canal === 'INDICACAO' || canal === 'PLANTAO_LOJA' ? canal : 'OUTRA',
		corretor: SEM_DONO.includes(c.motivo) ? null : (c.corretor?.nome ?? null),
		podeEnviar: c.podeEnviar ?? false,
	}
}
