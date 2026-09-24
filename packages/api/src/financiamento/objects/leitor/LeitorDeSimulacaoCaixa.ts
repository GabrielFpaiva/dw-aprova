import type { PerguntasDaSimulacao, ValoresSimulacao } from '../../entities'

/** Um pedaço de texto da página, como o pdf.js devolve: x e y da linha de base, em pontos, e a largura. */
export interface ItemDeTexto {
	str: string
	x: number
	y: number
	largura: number
}

/** O que a leitura achou, no formato de `ValoresSimulacao`. O que não achou fica de fora. */
export type CamposLidos = Partial<Omit<ValoresSimulacao, 'perguntas'>> & {
	perguntas?: Partial<PerguntasDaSimulacao>
}

export interface LeituraDaSimulacao {
	campos: CamposLidos
	/** As chaves sem valor: `'valorAvaliacao'`, `'proponentes'`, `'perguntas.servidorPublico'`. */
	naoEncontrados: string[]
}

/**
 * Lê o PDF do simulador da Caixa ("SIMULAÇÃO - Simula Operação Imobiliária") e devolve os campos
 * para o correspondente conferir na C04. Não grava nada: quem grava é o `RegistrarSimulacao`, com
 * o que o correspondente conferiu.
 *
 * ⚠️ **O PDF não identifica o cliente.** Ele não tem nome nem CPF — só nascimento e renda dos
 * proponentes — e o nome aparece apenas no nome do arquivo. Nada do que esta leitura devolve diz
 * de quem é a simulação: o cliente é sempre o do processo em que o arquivo subiu. Não "melhore"
 * isto lendo o nome do arquivo.
 */
export abstract class LeitorDeSimulacaoCaixa {
	/** Lança `PDF_NAO_RECONHECIDO` quando não é o PDF do simulador. */
	abstract ler(bytes: Uint8Array): Promise<LeituraDaSimulacao>
}
