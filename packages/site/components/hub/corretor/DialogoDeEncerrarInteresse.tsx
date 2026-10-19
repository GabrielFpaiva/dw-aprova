'use client'

import { CircleX } from 'lucide-react'
import { Dialogo } from '../Dialogo'

export interface DialogoDeEncerrarInteresseProps {
	cliente: string
	unidade: string
	enviando?: boolean
	/** A recusa da API que deixa tentar de novo (a de rede); as outras fecham o diálogo. */
	erro?: string
	aoVoltar?: () => void
	aoConfirmar?: () => void
	/** Onde o foco cai ao fechar se o botão da linha que abriu saiu da página (`Dialogo`). */
	focoDeRetorno?: () => HTMLElement | null
}

/**
 * A confirmação do "Encerrar interesse" da B05 do corretor. O interesse sai da fila como Não selecionado e
 * não volta, então a pergunta vem antes. Sem nó no pen: a casca é a do `Dialogo` compartilhado, como o
 * `DialogoDeCancelarPedido`, com "Voltar" no lugar do "Cancelar".
 */
export function DialogoDeEncerrarInteresse(props: DialogoDeEncerrarInteresseProps) {
	return (
		<Dialogo
			topo={199}
			icone={CircleX}
			tom="danger"
			titulo="Encerrar interesse"
			subtitulo={`${props.cliente} · ${props.unidade}`}
			erro={props.erro}
			aoCancelar={props.aoVoltar}
			rotuloDoCancelar="Voltar"
			bloqueado={props.enviando}
			focoDeRetorno={props.focoDeRetorno}
			primario={{
				rotulo: props.enviando ? 'Encerrando…' : 'Encerrar interesse',
				icone: CircleX,
				carregando: props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-explicacao">
				O interesse sai da fila como Não selecionado e não volta. Se o cliente quiser de novo, registre um
				interesse novo na página dele.
			</p>
		</Dialogo>
	)
}
