'use client'

import { PenLine } from 'lucide-react'
import {
	caracteresDaAnotacao,
	conferirAnotacao,
	normalizarAnotacao,
	TEXTO_DA_ANOTACAO,
} from '@/lib/hub/anotacao'
import { AreaDeTexto } from './AreaDeTexto'
import { Dialogo } from './Dialogo'

export interface DialogoDeAnotacaoProps {
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	texto: string
	salvando?: boolean
	/** A recusa da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudarTexto?: (texto: string) => void
	aoCancelar?: () => void
	/** Chamado só com o texto já normalizado e dentro do limite. */
	aoSalvar?: (texto: string) => void
}

/**
 * "Adicionar etapa" da B08 e da C02 (task 67): uma anotação curta na linha do tempo da negociação. Sem
 * nó no pen; a casca é a do `Dialogo` compartilhado e o campo é a `AreaDeTexto`, como o `DialogoDeMotivo`.
 *
 * O limite é o da API (`TEXTO_DA_ANOTACAO`), contado depois de normalizar: sem `maxLength` nativo, que
 * contaria os espaços das pontas e cortaria o fim calado. Salvando, a caixa fica só de leitura (e não
 * `disabled`, que tiraria o foco do diálogo), para a recusa aparecer ao lado do texto enviado.
 */
export function DialogoDeAnotacao(props: DialogoDeAnotacaoProps) {
	const conferido = conferirAnotacao(props.texto)
	const tamanho = caracteresDaAnotacao(normalizarAnotacao(props.texto))
	const longo = tamanho > TEXTO_DA_ANOTACAO.maximo
	const curto = tamanho < TEXTO_DA_ANOTACAO.minimo
	return (
		<Dialogo
			topo={251}
			icone={PenLine}
			tom="navy"
			titulo="Adicionar etapa"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.salvando ? 'Salvando…' : 'Adicionar à linha do tempo',
				icone: PenLine,
				carregando: props.salvando,
				desabilitado: 'erro' in conferido,
				dica: curto ? 'Escreva a etapa para continuar' : undefined,
				aoClicar: 'texto' in conferido ? () => props.aoSalvar?.(conferido.texto) : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				Aparece na linha do tempo com o seu nome e a data. Não muda nem pula as etapas oficiais.
			</p>
			<AreaDeTexto
				rotulo="Etapa"
				altura={72}
				placeholder="Ex.: cliente vai juntar o 13º para a entrada"
				value={props.texto}
				readOnly={props.salvando}
				ajuda={`${tamanho} de ${TEXTO_DA_ANOTACAO.maximo} caracteres`}
				erro={longo && 'erro' in conferido ? conferido.erro : undefined}
				onChange={e => props.aoMudarTexto?.(e.target.value)}
			/>
		</Dialogo>
	)
}
