'use client'

import { Target } from 'lucide-react'
import { metaDigitada, QUANTIDADE_DA_META } from '@/lib/hub/desempenho'
import { Campo } from '../Campo'
import { Dialogo } from '../Dialogo'

export interface DialogoDeMetaProps {
	/** "Marina Souza" */
	corretor: string
	/** "setembro de 2026" */
	mes: string
	/** O que está no campo; vazio tira a meta. */
	texto: string
	/** A meta gravada hoje, para o Salvar só ligar quando algo mudou. */
	atual: number | null
	salvando?: boolean
	/** A recusa da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudarTexto?: (texto: string) => void
	aoCancelar?: () => void
	aoSalvar?: (quantidade: number | null) => void
}

/**
 * "Definir meta" do painel de desempenho (task 73). Sem nó no pen; a casca é a do `Dialogo`
 * compartilhado. O limite é o da API (`QUANTIDADE_DA_META`); o Salvar só liga quando o número muda,
 * porque a API recusa a meta repetida (`META_SEM_MUDANCA`).
 */
export function DialogoDeMeta(props: DialogoDeMetaProps) {
	const digitada = metaDigitada(props.texto)
	const valida = 'quantidade' in digitada
	const mudou = valida && digitada.quantidade !== props.atual
	return (
		<Dialogo
			topo={251}
			icone={Target}
			tom="navy"
			titulo={`Meta de ${props.corretor}`}
			subtitulo={`Vendas com contrato assinado em ${props.mes}`}
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.salvando
					? 'Salvando…'
					: valida && digitada.quantidade === null
						? 'Tirar a meta'
						: 'Salvar meta',
				icone: Target,
				carregando: props.salvando,
				desabilitado: !mudou,
				dica: valida && !mudou ? 'A meta já está com esse valor' : undefined,
				aoClicar: mudou ? () => props.aoSalvar?.(digitada.quantidade) : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				Quantas negociações este corretor deve levar ao contrato assinado no mês. Deixe vazio para tirar a
				meta. A mudança fica na auditoria.
			</p>
			<Campo
				rotulo="Vendas no mês"
				icone={Target}
				inputMode="numeric"
				placeholder={`De ${QUANTIDADE_DA_META.minimo} a ${QUANTIDADE_DA_META.maximo}`}
				value={props.texto}
				readOnly={props.salvando}
				erro={'erro' in digitada ? digitada.erro : undefined}
				onChange={e => props.aoMudarTexto?.(e.target.value)}
			/>
		</Dialogo>
	)
}
