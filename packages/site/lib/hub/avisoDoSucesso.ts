/**
 * O aviso de uma ação que deu certo e relê a lista (o "Encerrar" da B02, o encerramento e o desfecho da B05).
 * Com a releitura caída (`recarregarComResultado` falso), a tela ainda mostra a linha de antes, e o sucesso
 * sozinho ("Lead encerrado.") contradizia a lista: o aviso diz que ela não foi atualizada e manda atualizar
 * a página (revisão da PR B, task 101).
 */
export function avisoDoSucesso(texto: string, relida: boolean): string {
	if (relida) return texto
	return `${texto.replace(/\.$/, '')}, mas a lista não foi atualizada. Atualize a página para ver a situação de agora.`
}
