'use client'

import { BadgeCheck, ImageUp, ListChecks, X } from 'lucide-react'
import { useRef } from 'react'
import {
	aprova,
	CONDICAO_DO_CREDITO,
	caracteresDaCondicao,
	conferirAnaliseDeCredito,
	DESCRICAO_DA_ANALISE,
	OPCOES_DO_CREDITO,
	type ResultadoDoCredito,
	TIPOS_DO_PRINT,
} from '@/lib/hub/analiseDeCredito'
import { AreaDeTexto } from './AreaDeTexto'
import { Botao } from './Botao'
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
	/**
	 * O print e a descrição (task 96), em qualquer resultado e opcionais. Só quando a API os aceita
	 * (`ANEXOS_DA_ANALISE` nas ações): com a de antes, os campos não aparecem.
	 */
	comAnexos?: boolean
	descricao?: string
	aoMudarDescricao?: (descricao: string) => void
	print?: File | null
	/** O arquivo escolhido no seletor do navegador; `null` remove o escolhido. */
	aoEscolherPrint?: (arquivo: File | null) => void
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
 *
 * Com `comAnexos` (task 96), a descrição e o print, em qualquer resultado e opcionais. O print é
 * escolhido aqui e só sobe no "Registrar análise" (`enviarAnaliseDeCredito`).
 */
export function DialogoDeAnaliseDeCredito(props: DialogoDeAnaliseDeCreditoProps) {
	const descricao = props.comAnexos ? (props.descricao ?? '') : ''
	const conferido = conferirAnaliseDeCredito(props.resultado, props.condicao, descricao)
	const condicionado = props.resultado === 'CONDICIONADO'
	const tamanho = caracteresDaCondicao(props.condicao)
	const longo = tamanho > CONDICAO_DO_CREDITO.maximo
	const tamanhoDaDescricao = caracteresDaCondicao(descricao)
	const seletorDoPrint = useRef<HTMLInputElement>(null)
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
			{props.comAnexos ? (
				<>
					<AreaDeTexto
						rotulo="Descrição (opcional)"
						altura={92}
						placeholder="Ex.: consulta feita no sistema do banco em 08/10"
						value={descricao}
						readOnly={props.salvando}
						ajuda={`${tamanhoDaDescricao} de ${DESCRICAO_DA_ANALISE.maximo} caracteres`}
						erro={
							tamanhoDaDescricao > DESCRICAO_DA_ANALISE.maximo && 'erro' in conferido
								? conferido.erro
								: undefined
						}
						onChange={e => props.aoMudarDescricao?.(e.target.value)}
					/>
					<div className="dwhub-print-da-analise">
						{props.print ? <p className="dwhub-print-da-analise-nome">{props.print.name}</p> : null}
						<Botao
							variante="secundario"
							icone={ImageUp}
							desabilitado={props.salvando}
							aoClicar={() => seletorDoPrint.current?.click()}
						>
							{props.print ? 'Trocar print' : 'Anexar print (opcional)'}
						</Botao>
						{props.print ? (
							<Botao
								variante="secundario"
								icone={X}
								desabilitado={props.salvando}
								aoClicar={() => props.aoEscolherPrint?.(null)}
							>
								Remover
							</Botao>
						) : null}
						<input
							ref={seletorDoPrint}
							type="file"
							accept={TIPOS_DO_PRINT.join(',')}
							hidden
							aria-hidden="true"
							tabIndex={-1}
							onChange={e => {
								const arquivo = e.currentTarget.files?.[0]
								// o mesmo arquivo de novo também dispara: o valor sai a cada escolha
								e.currentTarget.value = ''
								if (arquivo) props.aoEscolherPrint?.(arquivo)
							}}
						/>
					</div>
				</>
			) : null}
		</Dialogo>
	)
}
