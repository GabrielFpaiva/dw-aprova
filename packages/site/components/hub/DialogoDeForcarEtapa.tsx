'use client'

import { BadgeCheck, CircleArrowLeft, CircleArrowRight, Hash, ListChecks } from 'lucide-react'
import { caracteresDaCondicao, textoLongo } from '@/lib/hub/analiseDeCredito'
import {
	type AvisadoDoForcar,
	conferirForcar,
	type DigitadoDoForcar,
	type DirecaoDoForcar,
	type EntidadeDoForcar,
	MOTIVO_DO_FORCAR,
	OPCOES_DO_CREDITO_FORCADO,
	opcoesDoDestino,
	pedeEnvioForcado,
	pedeResultadoDoCredito,
	previaDoForcar,
	quemEAvisado,
	type ResultadoDoCreditoForcado,
	rotuloDaEtapaForcada,
} from '@/lib/hub/forcarEtapa'
import { AreaDeTexto } from './AreaDeTexto'
import { Campo } from './Campo'
import { CampoDeEscolha } from './CampoDeEscolha'
import { Dialogo } from './Dialogo'

export interface DialogoDeForcarEtapaProps {
	entidade: EntidadeDoForcar
	/** O id da entidade forçada; só entra na conferência do corpo. */
	id: string
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	direcao: DirecaoDoForcar
	/** A etapa de agora, crua (`EtapaProcesso`, `EtapaNegociacao`, `EstadoLead`). */
	de: string
	/** Os destinos que a API oferece nessa direção (`forcar.avancar` ou `forcar.voltar`). */
	destinos: readonly string[]
	/** A análise de crédito já gravada: sem ela, o destino na análise pede o resultado feito por fora. */
	temCredito?: boolean
	/**
	 * Os destinos que chegam ao envio sem envio registrado (`forcar.pedemEnvio`): o envio fica com a data de agora, e o
	 * diálogo oferece o protocolo, opcional (revisão da #441).
	 */
	pedemEnvio?: readonly string[]
	/** Quem a API avisa (`forcar.avisados`): o texto diz só esses (revisão da #441). */
	avisados: readonly AvisadoDoForcar[]
	digitado: DigitadoDoForcar
	salvando?: boolean
	/** A recusa da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudar?: (digitado: DigitadoDoForcar) => void
	aoCancelar?: () => void
	/** Chamado só com o destino, o motivo de 1 a 500 caracteres e, quando obrigatório, o crédito. */
	aoSalvar?: () => void
}

/**
 * "Avançar para…" e "Voltar para…" da gerente (pedido da Jhulyenne, 21/12). Sem nó no pen (o desenho está
 * pendente, como a régua de fidelidade): a casca é a do `Dialogo` compartilhado, com o destino num
 * `CampoDeEscolha`, a lista do que se pula ou se desfaz, o motivo obrigatório numa `AreaDeTexto` e, no
 * processo sem análise gravada, o resultado do crédito feito por fora.
 */
export function DialogoDeForcarEtapa(props: DialogoDeForcarEtapaProps) {
	const { digitado, entidade } = props
	const avancar = props.direcao === 'AVANCAR'
	const temCredito = props.temCredito ?? false
	const tela = { de: props.de, direcao: props.direcao, temCredito, pedemEnvio: props.pedemEnvio ?? [] }
	const conferido = conferirForcar(entidade, props.id, digitado, tela)
	const comEnvio = pedeEnvioForcado(tela, digitado.para)
	const erroNoEnvio = 'erro' in conferido && conferido.campo ? conferido : null
	const quem = quemEAvisado(props.avisados)
	const previa = digitado.para ? previaDoForcar(entidade, props.de, digitado.para) : null
	const credito = pedeResultadoDoCredito(entidade, digitado.para, temCredito)
	const tamanho = caracteresDaCondicao(digitado.motivo.trim())
	const mudar = (parte: Partial<DigitadoDoForcar>) => props.aoMudar?.({ ...digitado, ...parte })
	return (
		<Dialogo
			topo={107}
			icone={avancar ? CircleArrowRight : CircleArrowLeft}
			tom={avancar ? 'navy' : 'warn'}
			titulo={avancar ? 'Avançar para…' : 'Voltar para…'}
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.salvando ? 'Registrando…' : avancar ? 'Avançar etapa' : 'Voltar etapa',
				icone: avancar ? CircleArrowRight : CircleArrowLeft,
				carregando: props.salvando,
				desabilitado: 'erro' in conferido,
				dica: 'erro' in conferido ? conferido.erro : undefined,
				aoClicar: 'corpo' in conferido ? props.aoSalvar : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				{`Hoje em ${rotuloDaEtapaForcada(entidade, props.de)}. ${
					avancar
						? 'As etapas puladas ficam como feitas por fora, registradas por você.'
						: 'A volta desfaz o que as etapas seguintes registraram, sem apagar arquivo nem histórico.'
				}${quem ? ` ${quem} ${props.avisados.length > 1 ? 'são avisados' : 'é avisado'}, com o motivo.` : ''}`}
			</p>
			<CampoDeEscolha
				rotulo="Etapa de destino"
				icone={ListChecks}
				vazio="Escolha a etapa"
				opcoes={opcoesDoDestino(entidade, props.destinos)}
				disabled={props.salvando}
				value={digitado.para}
				onChange={e => mudar({ para: e.target.value, resultadoDoCredito: '' })}
			/>
			{previa && (previa.puladas.length > 0 || previa.efeitos.length > 0) ? (
				<ul className="dwhub-dialogo-texto">
					{previa.puladas.length > 0 ? (
						<li>
							{avancar ? 'Feitas por fora: ' : 'Deixam de valer: '}
							{previa.puladas.join(', ')}.
						</li>
					) : null}
					{previa.efeitos.map(efeito => (
						<li key={efeito}>{efeito}</li>
					))}
				</ul>
			) : null}
			{credito ? (
				<CampoDeEscolha
					rotulo={
						credito === 'obrigatorio'
							? 'Análise de crédito feita por fora'
							: 'Análise de crédito feita por fora (opcional)'
					}
					icone={BadgeCheck}
					vazio={credito === 'obrigatorio' ? 'Escolha o resultado' : 'Sem análise registrada'}
					opcoes={[...OPCOES_DO_CREDITO_FORCADO]}
					disabled={props.salvando}
					value={digitado.resultadoDoCredito}
					onChange={e => mudar({ resultadoDoCredito: e.target.value as ResultadoDoCreditoForcado | '' })}
				/>
			) : null}
			{comEnvio ? (
				<>
					<p className="dwhub-dialogo-texto">
						O envio ao banco fica registrado com a data de agora. Se já tiver o protocolo, escreva; senão, ele
						se completa depois na tela do processo.
					</p>
					<Campo
						rotulo="Protocolo do envio (opcional)"
						icone={Hash}
						placeholder="O número que o banco deu ao envio"
						autoComplete="off"
						readOnly={props.salvando}
						erro={erroNoEnvio?.campo === 'protocolo' ? erroNoEnvio.erro : undefined}
						value={digitado.protocolo}
						onChange={e => mudar({ protocolo: e.target.value })}
					/>
				</>
			) : null}
			<AreaDeTexto
				rotulo="Motivo"
				altura={92}
				placeholder="Ex.: o processo correu por fora do Hub, com o correspondente da construtora"
				value={digitado.motivo}
				readOnly={props.salvando}
				ajuda={`${tamanho} de ${MOTIVO_DO_FORCAR.maximo} caracteres`}
				erro={textoLongo(digitado.motivo.trim(), MOTIVO_DO_FORCAR.maximo) ?? undefined}
				onChange={e => mudar({ motivo: e.target.value })}
			/>
		</Dialogo>
	)
}
