import { chamarApi, ErroDaApi } from './api'
import { diaMes } from './formatar'

const BYTES_POR_MB = 1024 * 1024

/**
 * Os marcos da etapa de assinatura (task 03), como a API os manda na C02 e na B08. Opcional nas
 * leituras: a API de antes da task não manda.
 */
export interface AssinaturaLida {
	aceiteEm: Date | null
	formularioEm: Date | null
	formularioPor: string | null
	entrevistaEm: Date | null
	assinadoEm: Date | null
	/** O corretor registrou o assinado subindo o PDF (task 88). A API de antes não manda. */
	assinadoComArquivo?: boolean
	/** A renda do cliente tem parte informal: a entrevista é marco deste processo. */
	pedeEntrevista: boolean
}

/**
 * O que a linha "Aguardando assinatura" diz depois da data: o que já aconteceu e o que falta. O
 * processo de antes da task (sem aceite gravado) não ganha complemento.
 */
export function complementoDaAssinatura(a: AssinaturaLida | null | undefined): string | undefined {
	if (!a?.aceiteEm) return undefined
	return [
		a.formularioEm ? `formulário liberado em ${diaMes(a.formularioEm)}` : 'formulário a liberar',
		a.pedeEntrevista
			? a.entrevistaEm
				? `entrevista em ${diaMes(a.entrevistaEm)}`
				: 'entrevista a fazer'
			: null,
		a.assinadoEm
			? `assinado recebido em ${diaMes(a.assinadoEm)}${a.assinadoComArquivo ? ', com o PDF' : ''}`
			: null,
	]
		.filter(Boolean)
		.join(' · ')
}

/**
 * O que o arquivo escolhido tem de errado antes de subir, com o código que a API daria: não é PDF, ou
 * passa do limite da G05. O texto vem do mesmo mapa dos erros da API (`mensagemDoErroDoProcesso`).
 */
export function problemaDoFormulario(
	arquivo: File,
	limiteMb: number,
): 'FORMULARIO_INVALIDO' | 'ARQUIVO_ACIMA_DO_LIMITE' | null {
	const ehPdf = arquivo.type === 'application/pdf' || arquivo.name.toLowerCase().endsWith('.pdf')
	if (!ehPdf) return 'FORMULARIO_INVALIDO'
	if (arquivo.size > limiteMb * BYTES_POR_MB) return 'ARQUIVO_ACIMA_DO_LIMITE'
	return null
}

/**
 * Libera o formulário em branco (marco 2): a URL assinada, o navegador sobe o PDF direto ao storage, e
 * a liberação com a chave. A API confere que o arquivo chegou (`FORMULARIO_NAO_ENVIADO`).
 */
export async function liberarFormulario(processoId: string, arquivo: File): Promise<void> {
	const envio = await chamarApi<{ chave: string; url: string }>(
		`/processos-caixa/${processoId}/formulario/envio`,
		{
			metodo: 'POST',
			corpo: { contentType: 'application/pdf', tamanhoBytes: arquivo.size },
		},
	)
	const subida = await fetch(envio.url, {
		method: 'PUT',
		headers: { 'Content-Type': 'application/pdf' },
		body: arquivo,
	})
	if (!subida.ok) throw new ErroDaApi(subida.status, 'FORMULARIO_NAO_ENVIADO')
	await chamarApi(`/processos-caixa/${processoId}/formulario`, {
		metodo: 'POST',
		corpo: { chave: envio.chave },
	})
}

/** O caminho do download do formulário (POST, como o PDF da simulação: deixa evento). */
export const caminhoDoFormulario = (processoId: string) => `/processos-caixa/${processoId}/formulario/arquivo`

/**
 * O assinado pelo corretor (task 88, reunião de 08/10): a URL assinada, o navegador sobe o PDF direto ao
 * storage, e o registro do marco com a chave. A API confere que o arquivo chegou (`FORMULARIO_NAO_ENVIADO`).
 */
export async function enviarAssinado(processoId: string, arquivo: File): Promise<void> {
	const envio = await chamarApi<{ chave: string; url: string }>(
		`/processos-caixa/${processoId}/assinado/envio`,
		{
			metodo: 'POST',
			corpo: { contentType: 'application/pdf', tamanhoBytes: arquivo.size },
		},
	)
	const subida = await fetch(envio.url, {
		method: 'PUT',
		headers: { 'Content-Type': 'application/pdf' },
		body: arquivo,
	})
	if (!subida.ok) throw new ErroDaApi(subida.status, 'FORMULARIO_NAO_ENVIADO')
	await chamarApi(`/processos-caixa/${processoId}/assinado-recebido`, {
		metodo: 'POST',
		corpo: { chave: envio.chave },
	})
}

/** O caminho do download do PDF assinado (POST, como o do formulário: deixa evento). */
export const caminhoDoAssinado = (processoId: string) => `/processos-caixa/${processoId}/assinado/arquivo`
