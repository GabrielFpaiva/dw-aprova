'use client'

import { FileX } from 'lucide-react'
import { Dialogo } from './Dialogo'

export interface DialogoDeCancelarPedidoProps {
	/** O nome do documento pedido: "Declaração do empregador". */
	nome: string
	enviando?: boolean
	/** A recusa da API que deixa tentar de novo (a de rede); as outras fecham o diálogo. */
	erro?: string
	aoVoltar?: () => void
	aoConfirmar?: () => void
}

/**
 * A confirmação do "Cancelar pedido" (task 97), da B09 do corretor, da D05 do Gerente e da C02 do
 * correspondente. O pedido some de vez (a API apaga a vaga), então a pergunta vem antes. Sem nó no pen:
 * a casca é a do `Dialogo` compartilhado, com "Voltar" no lugar do "Cancelar" para não ler "Cancelar"
 * nos dois botões.
 */
export function DialogoDeCancelarPedido(props: DialogoDeCancelarPedidoProps) {
	return (
		<Dialogo
			topo={199}
			icone={FileX}
			tom="danger"
			titulo="Cancelar pedido"
			subtitulo={props.nome}
			erro={props.erro}
			aoCancelar={props.aoVoltar}
			rotuloDoCancelar="Voltar"
			bloqueado={props.enviando}
			primario={{
				rotulo: props.enviando ? 'Cancelando…' : 'Cancelar pedido',
				icone: FileX,
				carregando: props.enviando,
				desabilitado: props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				O pedido some das pendências do cliente e da fila do corretor. Não dá para desfazer: para pedir de
				novo, abra outro pedido.
			</p>
		</Dialogo>
	)
}
