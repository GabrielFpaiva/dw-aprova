/**
 * A marca que vai no rodapé de cada página do arquivo baixado, ou do PDF aberto no Hub (task 34).
 *
 * Não carrega CPF: a tabela `usuario` não tem esse dado — CPF pertence a `cliente`, não a
 * quem baixa. `registroId` é o id da linha em `evento_documento` que registrou este
 * download, e é ele que resolve a ambiguidade que sobraria de só ter nome e papel: um
 * arquivo vazado carrega um ponteiro para o registro que diz quem baixou, quando, e para
 * que finalidade — mais rastro do que três dígitos de um CPF mascarado dariam, sem
 * acrescentar dado pessoal novo ao sistema.
 */
export interface Marca {
	/**
	 * O verbo do rodapé (task 34): `ABERTURA` é o PDF lido no Hub ("Aberto por"), `DOWNLOAD` é o arquivo
	 * que sai para fora ("Baixado por"). O `registroId` aponta para o evento da mesma ação.
	 */
	readonly acao: 'ABERTURA' | 'DOWNLOAD'
	readonly nome: string
	readonly papel: string
	readonly em: Date
	readonly registroId: string
}

/**
 * Porta para carimbar o arquivo que sai do ambiente controlado.
 *
 * É porta, e não uma função solta, porque a implementação de verdade renderiza PDF de
 * verdade — algo que um teste de usecase não tem por que fazer só para verificar que o
 * caso de uso pediu o carimbo certo. `MockCarimbador` cobre esse teste; `PdfLibCarimbador`
 * é quem efetivamente desenha o rodapé.
 *
 * Sempre devolve `application/pdf`: mesmo uma imagem de entrada sai como PDF de uma página,
 * porque o rodapé — texto sobreposto com posição e fonte fixas — não se aplica a um PNG ou
 * JPEG do jeito que se aplica a uma página de PDF.
 */
export abstract class Carimbador {
	abstract carimbar(bytes: Uint8Array, contentType: string, marca: Marca): Promise<Uint8Array>
}
