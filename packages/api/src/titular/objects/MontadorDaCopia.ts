import type { DadosDoTitular } from '@titular/repositories/LeiturasDaCopia'

/** Um arquivo do `.zip`, já carimbado e com o nome que terá lá dentro. */
export interface ArquivoDaCopia {
	nome: string
	bytes: Uint8Array
}

/**
 * Um documento que não entrou no `.zip` — sumido do storage, protegido por senha, corrompido. O PDF
 * diz qual foi e por quê, sem nada do conteúdo; o histórico guarda só a contagem.
 */
export interface ArquivoQueFaltou {
	tipo: string
	nomeArquivo: string
	motivo: string
}

/**
 * Monta os dois arquivos da cópia dos dados: o `dados.pdf`, para ler no celular, e o
 * `documentos.zip`, com os documentos carimbados.
 *
 * O zip é um stream: cada documento entra, é compactado e sai antes do próximo ser lido, e o que
 * sai vai direto ao bucket. Um zip montado em memória com os documentos de um titular derrubaria a
 * instância do Render. Passou de `limite` bytes, o stream falha com `COPIA_GRANDE_DEMAIS`.
 *
 * O zip é montado **antes** do PDF: só depois de passar por todos os documentos se sabe quais
 * não entraram, e o PDF diz isso.
 */
export abstract class MontadorDaCopia {
	abstract pdf(dados: DadosDoTitular, geradoEm: Date, faltaram?: ArquivoQueFaltou[]): Promise<Uint8Array>
	abstract zip(arquivos: AsyncIterable<ArquivoDaCopia>, limite?: number): ReadableStream<Uint8Array>
}

/** Acento e caractere que o sistema de arquivos do titular estranharia viram `-`. */
function semAcento(texto: string): string {
	return texto
		.normalize('NFD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^A-Za-z0-9._-]+/g, '-')
		.replace(/-+/g, '-')
		.replace(/^-|-$/g, '')
}

/**
 * `03-RG_CPF-rg-frente.pdf`: a ordem, o tipo e o nome original. Sai sempre `.pdf`, porque o
 * carimbo transforma imagem em PDF.
 */
export function nomeNoZip(indice: number, tipo: string, nomeArquivo: string): string {
	const base = semAcento(nomeArquivo.replace(/\.[^.]+$/, '')) || 'documento'
	return `${String(indice + 1).padStart(2, '0')}-${tipo}-${base}.pdf`
}
