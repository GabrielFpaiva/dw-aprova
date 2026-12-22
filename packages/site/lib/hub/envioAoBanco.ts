import { ErroDaApi } from './api'
import { textoGeralDaAcao } from './falhas'
import { data, dataDigitada, PRIMEIRO_ANO_DIGITAVEL } from './formatar'

/** O `max(200)` do `protocolo` em `RegistrarEnvioACaixa` (API), contado depois do trim, como lá. */
export const PROTOCOLO_MAXIMO = 200

/**
 * Os bancos do envio (task 33), na ordem do diálogo: o código é o `Banco` da API, e o rótulo, o nome por
 * extenso de lá (`NOME_DO_BANCO`). A Caixa vem primeiro e escolhida: é o caso de quase todos hoje.
 */
export const BANCOS = [
	{ valor: 'CAIXA', rotulo: 'Caixa Econômica Federal' },
	{ valor: 'BANCO_DO_BRASIL', rotulo: 'Banco do Brasil' },
	{ valor: 'BRADESCO', rotulo: 'Bradesco' },
	{ valor: 'ITAU', rotulo: 'Itaú Unibanco' },
	{ valor: 'SANTANDER', rotulo: 'Santander' },
] as const
export const BANCO_PADRAO = 'CAIXA'

/**
 * O banco com que o diálogo abre: a Caixa quando a API no ar grava o banco, `null` quando não grava
 * (review da #245, seção 4 da `revisar-pr`). O site sobe no merge e a API com a 0070 só depois, pelo
 * `approve_hold`. A API de antes descarta o `banco` do corpo (o `z.object` tira a chave desconhecida), e o
 * backfill da 0070 marcaria como Caixa o envio feito a outro banco. O sinal é a chave `banco` na leitura
 * da C02, que a API nova sempre manda (nula antes do envio) e a de antes não manda.
 */
export function bancoInicialDoEnvio(envio: object): string | null {
	return 'banco' in envio ? BANCO_PADRAO : null
}

export type CampoDoEnvio = 'banco' | 'protocolo' | 'data'

export type PedidoDeEnvio =
	| { corpo: { protocolo: string; enviadoEm: string; banco?: string } }
	| { erro: string; campo: CampoDoEnvio }

/** O que o diálogo de envio tem digitado, com o erro da validação no campo que ele aponta. */
export interface EnvioDigitado {
	/** `null`: a API no ar ainda não grava o banco (`bancoInicialDoEnvio`); sem campo e sem chave no corpo. */
	banco: string | null
	protocolo: string
	data: string
	erroNoCampo?: { campo: CampoDoEnvio; texto: string }
}

/**
 * Uma edição no diálogo de envio. O erro da validação só some quando se mexe no campo dele: o do
 * outro campo continua valendo (review da #129).
 */
export function editarEnvio(envio: EnvioDigitado, campo: CampoDoEnvio, valor: string): EnvioDigitado {
	const erroNoCampo = envio.erroNoCampo?.campo === campo ? undefined : envio.erroNoCampo
	return { ...envio, [campo]: valor, erroNoCampo }
}

/** "29/09/2026": o dia civil de Fortaleza, o padrão do campo da data. */
export function hojeDigitado(agora = new Date()): string {
	return data(agora)
}

/** A data enquanto se digita: só dígitos, com as barras no lugar ("29092026" → "29/09/2026"). */
export function mascararData(texto: string): string {
	const d = texto.replace(/\D/g, '').slice(0, 8)
	return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/')
}

/** Os textos da data recusada: o mesmo no campo e na recusa da API, que confere pela mesma regra (task 40). */
const DATA_NO_FUTURO = 'A data do envio não pode ser depois de hoje.'
const ANO_ANTES_DO_PISO = `Confira o ano: o envio ao banco não é de antes de ${PRIMEIRO_ANO_DIGITAVEL}.`

/**
 * O corpo de `POST /processos-caixa/:id/envio` (C02 · Registrar envio), validado antes de chamar a API.
 *
 * A API recusa pela mesma regra, o dia de Fortaleza (`ENVIADO_EM_NO_FUTURO`, `ENVIADO_EM_INVALIDO`, task
 * 40); a tela confere antes para dizer o erro no campo, sem a ida à API. Como no
 * `recebimento.ts`, `dataDigitada` devolve o meio-dia de Fortaleza, que de manhã ainda é futuro: hoje
 * vai com o instante do registro, e outro dia com o meio-dia dele, longe da virada em qualquer fuso.
 */
export function corpoDoEnvio(
	protocolo: string,
	quando: string,
	banco: string | null,
	agora = new Date(),
): PedidoDeEnvio {
	// o banco vem primeiro, como no diálogo; a API recusaria fora da lista (task 33)
	if (banco !== null && !BANCOS.some(b => b.valor === banco))
		return { erro: 'Escolha o banco para onde a documentação foi.', campo: 'banco' }
	const p = protocolo.trim()
	if (!p) return { erro: 'Escreva o protocolo que o banco deu ao envio.', campo: 'protocolo' }
	if (p.length > PROTOCOLO_MAXIMO)
		return { erro: `O protocolo tem no máximo ${PROTOCOLO_MAXIMO} caracteres.`, campo: 'protocolo' }
	// `dataDigitada` recusa o ano antes de 2000 (que `Date.UTC` leria como 19xx, segunda review da #129);
	// aqui o ano digitado é conferido antes, para dizer o que está errado em vez de "data inválida".
	const ano = Number(/\/(\d{4})$/.exec(quando.trim())?.[1])
	if (ano < PRIMEIRO_ANO_DIGITAVEL) return { erro: ANO_ANTES_DO_PISO, campo: 'data' }
	const dia = dataDigitada(quando)
	if (!dia) return { erro: 'Data inválida. Use dd/mm/aaaa.', campo: 'data' }
	const hoje = dataDigitada(hojeDigitado(agora)) as Date
	if (dia.getTime() > hoje.getTime()) return { erro: DATA_NO_FUTURO, campo: 'data' }
	const enviadoEm = dia.getTime() === hoje.getTime() ? agora : dia
	const corpo = { protocolo: p, enviadoEm: enviadoEm.toISOString() }
	return { corpo: banco === null ? corpo : { ...corpo, banco } }
}

const MUDOU =
	'O processo mudou de etapa enquanto isso. A tela já foi atualizada: confira antes de tentar de novo.'

/** Os erros das ações da C02 (envio, avançar e reenviar) que têm o que dizer além do genérico. */
const MENSAGEM: Record<string, string> = {
	PROTOCOLO_JA_USADO:
		'Esse protocolo já está registrado em outro processo. Confira o número que o banco deu.',
	TRANSICAO_DE_PROCESSO_INVALIDA: MUDOU,
	CORRECAO_EM_ABERTO:
		'A correção pedida ao corretor ainda está em aberto: o processo só volta para análise quando ele resolver.',
	NEGOCIACAO_ENCERRADA: 'A negociação deste processo foi encerrada: não há mais o que registrar nele.',
	PROCESSO_NAO_ENCONTRADO: 'Este processo não está mais com você. Volte para a lista de financiamentos.',
	ENTRADA_INVALIDA: 'Confira o banco, o protocolo e a data do envio e tente de novo.',
	// a data que o campo deixou passar (o dia virou com o diálogo aberto) e a API recusou (task 40)
	ENVIADO_EM_NO_FUTURO: DATA_NO_FUTURO,
	ENVIADO_EM_INVALIDO: ANO_ANTES_DO_PISO,
	// A etapa de assinatura (task 03)
	ASSINADO_NAO_RECEBIDO:
		'O envio ao banco espera o formulário assinado: registre o assinado recebido antes. A tela já foi atualizada.',
	SEGUNDA_LEVA_INCOMPLETA:
		'Falta a segunda leva de documentos do cliente. O corretor anexa na tela do cliente, e aí o envio sai.',
	// As levas declaradas, anexadas e aprovadas (task 105)
	ESTADO_CIVIL_NAO_DECLARADO:
		'O estado civil do cliente não foi declarado. O corretor declara em Documentos do cliente, e ele define a certidão da segunda leva.',
	DOCUMENTACAO_INCOMPLETA: 'Falta documento da primeira leva. O corretor anexa na tela do cliente.',
	DOCUMENTOS_NAO_APROVADOS: 'Aprove os documentos das duas levas antes do envio. Veja a aba Documentos.',
	RENDA_NAO_DECLARADA: 'A renda do cliente não foi declarada. O corretor declara em Documentos do cliente.',
	FORMULARIO_NAO_LIBERADO: 'Libere o formulário antes de registrar o assinado. A tela já foi atualizada.',
	MARCO_JA_REGISTRADO: 'Isso já foi registrado neste processo. A tela já foi atualizada.',
	// O protocolo do envio feito por fora (revisão da #441)
	PROCESSO_SEM_ENVIO: 'O envio ao banco não está registrado neste processo. A tela já foi atualizada.',
	CORRESPONDENTE_MUDOU:
		'Outra pessoa atribuiu um correspondente a este processo enquanto a tela estava aberta. A tela já foi atualizada.',
	PROTOCOLO_INVALIDO: 'Confira o protocolo: de 1 a 200 caracteres.',
	FORMULARIO_INVALIDO: 'O arquivo do formulário não é um PDF válido. Escolha outro.',
	FORMULARIO_NAO_ENVIADO: 'O formulário não chegou ao Hub. Tente de novo.',
	ARQUIVO_ACIMA_DO_LIMITE: 'O formulário passa do limite de tamanho de arquivo. Escolha um PDF menor.',
	// O print da análise de crédito (task 96)
	PRINT_INEXISTENTE: 'O print desta análise não está mais disponível.',
	/**
	 * O PDF assinado que o corretor subiu (task 88) sumiu, ou o assinado foi registrado sem arquivo. A
	 * releitura não traz o arquivo de volta (review da #219): o caminho é pedir ao corretor.
	 */
	ASSINADO_INEXISTENTE: 'O PDF do formulário assinado não está mais no Hub. Peça o arquivo ao corretor.',
}

/**
 * Os erros do envio que nenhuma nova tentativa resolve: a negociação acabou ou o processo não é mais
 * de quem está na tela. A releitura não tira a ação (encerrada) ou nem troca a leitura (o SWR guarda a
 * anterior quando ela falha), então o diálogo fecha por eles, e não pelas `acoes` (review da #129).
 */
const ENCERRA_O_ENVIO = new Set([
	'NEGOCIACAO_ENCERRADA',
	'PROCESSO_NAO_ENCONTRADO',
	// Task 03: o que falta não se resolve no diálogo — a segunda leva é do corretor, o assinado é outra ação.
	'SEGUNDA_LEVA_INCOMPLETA',
	'ASSINADO_NAO_RECEBIDO',
	// Task 105: o estado civil e o documento são do corretor; a aprovação é na aba Documentos.
	'ESTADO_CIVIL_NAO_DECLARADO',
	'DOCUMENTACAO_INCOMPLETA',
	'DOCUMENTOS_NAO_APROVADOS',
	'RENDA_NAO_DECLARADA',
])

export function encerraOEnvio(erro: unknown): boolean {
	return erro instanceof ErroDaApi && !!erro.codigo && ENCERRA_O_ENVIO.has(erro.codigo)
}

/** O texto de um erro de ação da C02; o que não tem texto próprio fica com a `generica` de quem chamou. */
export function mensagemDoErroDoProcesso(erro: unknown, generica: string): string {
	// 401, 403 e a falha depois do commit antes do mapa: quem chama direto não passa pelo `useAcao` (task 48)
	const geral = textoGeralDaAcao(erro)
	if (geral) return geral
	return erro instanceof ErroDaApi && erro.codigo ? (MENSAGEM[erro.codigo] ?? generica) : generica
}
