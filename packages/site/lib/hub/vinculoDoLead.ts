import { ErroDaApi } from './api'
import { erroDoCpf, somenteDigitos } from './cadastroDeCliente'
import { type EnvioNaLinha, podeEnviarAgora } from './envioDoLead'
import { mensagemDaAcao } from './falhas'

/**
 * O "Vincular ao cliente" da A02 (task 75): o Gerente liga o lead da página de captura, que chegou sem CPF,
 * ao cliente do CPF — ou ao cliente com o mesmo WhatsApp que a leitura sugere.
 */

/** O caminho da escrita (`VincularLeadAoCliente`, na API). */
export const caminhoDoVinculo = (leadId: string) => `/leads/${leadId}/vinculo`

/**
 * A ação na linha: só no lead da captura com o `podeVincular` da API (sem ele, a API de antes, que não tem
 * a rota) e sem envio aguardando — pela API, ou porque o prazo já passou no relógio da tela, como o "Enviar".
 */
export function podeVincularAgora(
	linha: { clienteId: string | null; podeVincular?: boolean; envio?: EnvioNaLinha | null },
	agora: Date,
): boolean {
	if (linha.clienteId !== null || linha.podeVincular === undefined) return false
	return podeEnviarAgora({ podeEnviar: linha.podeVincular, envio: linha.envio ?? null }, agora)
}

/**
 * O "Informar CPF" da B02 (pedido de 04/11): o corretor completa o lead sem cliente de que é responsável. A
 * fila do corretor só traz os dele; fora fica o encerrado, que a API recusaria (`LEAD_FORA_DA_FILA`).
 */
export const podeInformarCpf = (linha: { clienteId: string | null; estado: string }) =>
	linha.clienteId === null && linha.estado !== 'SEM_POSSIBILIDADE'

/**
 * A linha do "Vincular ao cliente" aberto, depois de uma releitura da A02; `null` fecha o diálogo. É a regra do
 * envio (`linhaDoEnvioAberto`, review da #192), trazida pelo review da #194: o lead ainda listado vale pela
 * linha relida (fecha se ela não pode mais vincular); o que sumiu da fila inteira (`aListaEAFila`) fecha; mas
 * a lista filtrada não é a fila — o lead triado por outro Gerente sai de `?triagem=NAO_TRIADO` e continua
 * vinculável. Aí o diálogo fica com a última linha vista, e quem decide é a API, no vínculo.
 */
export function linhaDoVinculoAberto<
	L extends { id: string; clienteId: string | null; podeVincular?: boolean; envio?: EnvioNaLinha | null },
>(aberto: { leadId: string; linha: L }, lista: readonly L[], aListaEAFila: boolean, agora: Date): L | null {
	const listada = lista.find(l => l.id === aberto.leadId)
	if (!listada) return aListaEAFila ? null : aberto.linha
	return podeVincularAgora(listada, agora) ? listada : null
}

/** O corpo: o cliente da sugestão, ou o CPF digitado (só os dígitos, como a API grava). */
export function corpoDoVinculo(escolha: { clienteId: string } | { cpf: string }) {
	return 'clienteId' in escolha ? { clienteId: escolha.clienteId } : { cpf: somenteDigitos(escolha.cpf) }
}

/** O CPF com a mesma régua do cadastro (e da API): 11 dígitos que conferem. */
export const erroDoCpfDoVinculo = (cpf: string) => erroDoCpf(cpf)?.mensagem

/**
 * As recusas de linha velha: o lead mudou desde a leitura (já vinculado, saiu da fila, ganhou envio, mudou de
 * responsável). A tela relê, fecha o diálogo e diz sobre a lista.
 */
const LINHA_VELHA: ReadonlySet<string> = new Set([
	'LEAD_JA_VINCULADO',
	'LEAD_FORA_DA_FILA',
	'LEAD_NAO_ENCONTRADO',
	'ENVIO_EM_ANDAMENTO',
	'RESPONSAVEL_MUDOU',
])

export const vinculoComLinhaVelha = (erro: unknown): boolean =>
	erro instanceof ErroDaApi && !!erro.codigo && LINHA_VELHA.has(erro.codigo)

const DO_VINCULO: Record<string, string> = {
	LEAD_JA_VINCULADO: 'Este lead já foi vinculado a um cliente.',
	LEAD_FORA_DA_FILA: 'Este lead saiu da fila: foi encerrado.',
	LEAD_NAO_ENCONTRADO: 'Este lead não está mais na fila.',
	ENVIO_EM_ANDAMENTO:
		'Este lead (ou o do cliente) foi enviado a um corretor, que ainda tem tempo para aceitar. Vincule depois da resposta.',
	RESPONSAVEL_MUDOU: 'O corretor responsável por este lead mudou. Confira a fila e vincule de novo.',
	CLIENTE_DE_OUTRO_CORRETOR:
		'Este cliente já é atendido por outro corretor. Envie o lead ao corretor do cliente antes de vincular.',
	CLIENTE_NAO_ENCONTRADO: 'Este cliente não está mais no cadastro. Informe o CPF.',
	// só o corretor recebe (04/11): o cliente de outro, ou sem corretor, é decisão do Gerente
	CLIENTE_FORA_DA_CARTEIRA: 'Este CPF é de um cliente fora da sua carteira. Fale com o Gerente.',
	ENTRADA_INVALIDA: 'Confira o CPF.',
}

export const mensagemDoVinculo = (erro: unknown) =>
	mensagemDaAcao(erro, e =>
		e instanceof ErroDaApi && e.codigo
			? (DO_VINCULO[e.codigo] ?? 'Não foi possível vincular agora. Tente de novo.')
			: 'Não foi possível vincular agora. Tente de novo.',
	)

/** O aviso verde, pelo que a API fez. */
export function avisoDoVinculo(resultado: { clienteNovo: boolean; fundido: boolean }): string {
	if (resultado.clienteNovo)
		return 'Lead vinculado. O cliente foi cadastrado com o nome e o WhatsApp da captura.'
	if (resultado.fundido) return 'Lead vinculado. Ele foi unido ao lead que o cliente já tinha.'
	return 'Lead vinculado ao cliente.'
}
