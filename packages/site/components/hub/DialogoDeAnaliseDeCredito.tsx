'use client'

import { BadgeCheck, ListChecks } from 'lucide-react'
import {
	aprova,
	CONDICAO_DO_CREDITO,
	caracteresDaCondicao,
	conferirAnaliseDeCredito,
	OPCOES_DO_CREDITO,
	type ResultadoDoCredito,
} from '@/lib/hub/analiseDeCredito'
import { AreaDeTexto } from './AreaDeTexto'
import { CampoDeEscolha } from './CampoDeEscolha'
import { Dialogo } from './Dialogo'

export interface DialogoDeAnaliseDeCreditoProps {
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	resultado: ResultadoDoCredito | ''
	condicao: string
	salvando?: boolean
	/** A recusa da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoEscolher?: (resultado: ResultadoDoCredito | '') => void
	aoMudarCondicao?: (condicao: string) => void
	aoCancelar?: () => void
	/** Chamado só com o resultado escolhido e, no condicionado, a condição dentro do limite. */
	aoSalvar?: () => void
}

/**
 * "Registrar análise de crédito" da C02 e do financiamento da D05 (task 65). Sem nó no pen; a casca é a
 * do `Dialogo` compartilhado, com um `CampoDeEscolha` para o resultado e, só no condicionado, uma
 * `AreaDeTexto` para a condição — como o `DialogoDeAnotacao`, sem `maxLength` nativo (contaria os
 * espaços das pontas). O texto de cima diz o que cada resultado faz com o processo, porque recusado e
 * condicionado o encerram e não há volta.
 */
export function DialogoDeAnaliseDeCredito(props: DialogoDeAnaliseDeCreditoProps) {
	const conferido = conferirAnaliseDeCredito(props.resultado, props.condicao)
	const condicionado = props.resultado === 'CONDICIONADO'
	const tamanho = caracteresDaCondicao(props.condicao)
	const longo = tamanho > CONDICAO_DO_CREDITO.maximo
	return (
		<Dialogo
			topo={107}
			icone={BadgeCheck}
			tom="navy"
			titulo="Registrar análise de crédito"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.salvando ? 'Registrando…' : 'Registrar análise',
				icone: BadgeCheck,
				carregando: props.salvando,
				desabilitado: 'erro' in conferido,
				dica: 'erro' in conferido ? conferido.erro : undefined,
				aoClicar: 'corpo' in conferido ? props.aoSalvar : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				{props.resultado === ''
					? 'Aprovado segue para a simulação. Recusado ou condicionado encerra o processo; a negociação continua com o corretor.'
					: aprova(props.resultado)
						? 'O processo segue para a simulação, e o corretor é avisado.'
						: 'O processo de financiamento é encerrado, e o corretor é avisado. A negociação continua com ele.'}
			</p>
			<CampoDeEscolha
				rotulo="Resultado"
				icone={ListChecks}
				vazio="Escolha o resultado"
				opcoes={OPCOES_DO_CREDITO}
				disabled={props.salvando}
				value={props.resultado}
				onChange={e => props.aoEscolher?.(e.target.value as ResultadoDoCredito | '')}
			/>
			{condicionado ? (
				<AreaDeTexto
					rotulo="Condição"
					altura={92}
					placeholder="Ex.: entrada mínima de R$ 20 mil"
					value={props.condicao}
					readOnly={props.salvando}
					ajuda={`${tamanho} de ${CONDICAO_DO_CREDITO.maximo} caracteres`}
					erro={longo && 'erro' in conferido ? conferido.erro : undefined}
					onChange={e => props.aoMudarCondicao?.(e.target.value)}
				/>
			) : null}
		</Dialogo>
	)
}
