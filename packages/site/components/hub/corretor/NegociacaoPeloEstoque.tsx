import { Handshake, User } from 'lucide-react'
import { DialogoDeEscolha, type DialogoDeEscolhaProps } from '../DialogoDeEscolha'

export type NegociacaoPeloEstoqueProps = Omit<
	DialogoDeEscolhaProps,
	'icone' | 'titulo' | 'subtitulo' | 'campo' | 'semOpcoes' | 'primario'
>

/**
 * O "Iniciar negociação" do verde da navbar da B10. A negociação é sempre de um cliente: escolhe o
 * cliente e abre a B07, que escolhe a unidade entre os interesses dele. O pen não desenha este
 * diálogo; ele usa a casca dos outros (supertask de 29/09, A6).
 */
export function DialogoNegociacaoPeloEstoque(props: NegociacaoPeloEstoqueProps) {
	return (
		<DialogoDeEscolha
			{...props}
			icone={Handshake}
			titulo="Iniciar negociação"
			subtitulo="Escolha o cliente. Na próxima tela, você escolhe a unidade entre os interesses dele"
			campo={{ rotulo: 'Cliente', icone: User, vazio: 'Escolha o cliente' }}
			semOpcoes="Nenhum cliente seu tem interesse em aberto sem negociação. Registre o interesse pelo detalhe do cliente antes."
			primario={{ rotulo: 'Continuar', icone: Handshake }}
		/>
	)
}
