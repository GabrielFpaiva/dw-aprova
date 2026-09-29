import { Handshake, User } from 'lucide-react'
import { DialogoDeEscolha, type DialogoDeEscolhaProps } from '../DialogoDeEscolha'

export type NegociacaoPeloEstoqueProps = Omit<
	DialogoDeEscolhaProps,
	'icone' | 'titulo' | 'subtitulo' | 'campo' | 'semOpcoes' | 'primario'
>

/**
 * O "Iniciar negociação" do verde da navbar da B10. A negociação é sempre de um cliente: escolhe o
 * cliente com unidade escolhida e abre a B07, que confirma o interesse dele. O pen não desenha este
 * diálogo; ele usa a casca dos outros (supertask de 29/09, A6).
 */
export function DialogoNegociacaoPeloEstoque(props: NegociacaoPeloEstoqueProps) {
	return (
		<DialogoDeEscolha
			{...props}
			icone={Handshake}
			titulo="Iniciar negociação"
			subtitulo="Escolha o cliente. Só aparecem os que já escolheram a unidade; na próxima tela, você confirma qual"
			campo={{ rotulo: 'Cliente', icone: User, vazio: 'Escolha o cliente' }}
			semOpcoes='Nenhum cliente seu escolheu unidade ainda. Para iniciar a negociação antes da escolha, use "Iniciar negociação" no detalhe do cliente.'
			primario={{ rotulo: 'Continuar', icone: Handshake }}
		/>
	)
}
