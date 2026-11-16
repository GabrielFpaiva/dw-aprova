import { BriefcaseBusiness, Check, ShieldAlert } from 'lucide-react'
import { Botao } from '../Botao'
import { Cabecalho } from '../Cabecalho'
import { Colunas } from '../Colunas'
import { Nota } from '../Nota'
import { Painel } from '../Painel'
import { TelaHub } from '../TelaHub'

/** Os valores editáveis (prazos em dias e o tamanho por arquivo em MB), com os nomes do `PUT /regras-operacionais`. */
export type CampoDoPrazo =
	| 'leadSemContatoDias'
	| 'processoParadoDias'
	| 'clienteSemContatoDias'
	| 'acessoAposFimDias'
	| 'limiteDeArquivoMb'

export interface RegrasOperacionaisProps {
	iniciais: string
	/** O que está digitado em cada prazo editável (texto, para aceitar o campo vazio). */
	valores: Record<CampoDoPrazo, string>
	/** "Use de 1 a 365 dias." no lugar do detalhe do prazo errado. */
	erros?: Partial<Record<CampoDoPrazo, string>>
	fixos: { prazoExigenciaDias: number }
	distribuicao: {
		correspondenteAutomatico: boolean
		corretorTrocaCorrespondente: boolean
		leadSemCodigoNaFila: boolean
		corretorLiberaLead: boolean
	}
	/** "Alterado por Gabriel Ferreira em 23/09 às 14:10"; ausente antes do primeiro Salvar. */
	alteradoPor?: string
	podeSalvar: boolean
	salvando?: boolean
	/** O resultado do último Salvar: sucesso, conflito ou falha, com o texto pronto. */
	retorno?: { tom: 'green' | 'danger'; texto: string }
	aoMudar?: (campo: CampoDoPrazo, valor: string) => void
	aoSalvar?: () => void
	/**
	 * O percentual da comissão sobre o VGV (task 70), como a pessoa digita ("5,5"); vazio é "sem
	 * percentual". Ausente, o painel não aparece: a API de antes não o tem, e o pen não o desenha.
	 */
	comissao?: { valor: string; erro?: string; aoMudar?: (valor: string) => void }
	/**
	 * O "Atender como corretor" da gerente (task 118, passo 3), que saiu do menu do avatar (task 124). Ausente para quem
	 * não pode atuar como corretor; o pen não desenha o painel. A volta é pelo `AvisoDoModoCorretor`, de toda tela.
	 */
	modoCorretor?: { aoAtender: () => void }
}

/**
 * O que ainda não é regra de ninguém aparece com o valor vigente e esta legenda, bloqueado: um
 * controle que não muda nada seria a tela mentindo (spec `2026-09-23-regras-operacionais-design.md`).
 * O pen desenha a legenda desde a task 104.
 */
const LEGENDA_FIXO = 'fixo por enquanto'

const SUBTITULO = 'Vale para toda a imobiliária. Só o Gerente edita, e cada mudança vai para a auditoria.'

/** G05 · Linha de prazo: título e detalhe à esquerda, caixa de valor 130×48 à direita. */
function Prazo(props: {
	titulo: string
	detalhe: string
	valor: string
	unidade: string
	campo?: CampoDoPrazo
	erro?: string
	desabilitado?: boolean
	aoMudar?: (campo: CampoDoPrazo, valor: string) => void
}) {
	const { campo, aoMudar } = props
	return (
		<div className="dwhub-g05-linha" data-slot="g05-linha">
			<span className="dwhub-linha-acao-copy">
				<strong>{props.titulo}</strong>
				<span>{props.erro ?? (campo ? props.detalhe : `${props.detalhe} · ${LEGENDA_FIXO}`)}</span>
			</span>
			<label
				className="dwhub-g05-valor"
				data-erro={props.erro ? true : undefined}
				data-fixo={campo ? undefined : true}
			>
				<input
					inputMode="numeric"
					aria-label={props.titulo}
					aria-invalid={props.erro ? true : undefined}
					value={props.valor}
					readOnly={!campo}
					disabled={!campo || props.desabilitado}
					onChange={e => campo && aoMudar?.(campo, e.target.value.replace(/\D/g, ''))}
				/>
				<span>{props.unidade}</span>
			</label>
		</div>
	)
}

/**
 * G05 · A linha do percentual da comissão (task 70): o mesmo desenho da linha de prazo, com vírgula
 * decimal. Fora do pen, que ainda não desenha a comissão. Exportada para o teste do campo.
 */
export function CampoDaComissao(props: {
	valor: string
	erro?: string
	desabilitado?: boolean
	aoMudar?: (valor: string) => void
}) {
	return (
		<div className="dwhub-g05-linha" data-slot="g05-linha">
			<span className="dwhub-linha-acao-copy">
				<strong>Comissão sobre o VGV</strong>
				<span>
					{props.erro ??
						'Um percentual para todos. Cada contrato grava o que vale na assinatura; vazio, sai sem comissão'}
				</span>
			</span>
			<label className="dwhub-g05-valor" data-erro={props.erro ? true : undefined}>
				<input
					inputMode="decimal"
					aria-label="Comissão sobre o VGV"
					aria-invalid={props.erro ? true : undefined}
					value={props.valor}
					disabled={props.desabilitado}
					// O ponto é casa decimal, como a vírgula: tirá-lo fazia "2.5" virar 25% (review da #188).
					onChange={e => props.aoMudar?.(e.target.value.replace(/\./g, ',').replace(/[^\d,]/g, ''))}
				/>
				<span>%</span>
			</label>
		</div>
	)
}

/** G05 · Linha de interruptor, sempre bloqueada nesta versão: nenhum deles é escolha ainda. */
function InterruptorFixo({ titulo, detalhe, ligado }: { titulo: string; detalhe: string; ligado: boolean }) {
	return (
		<div className="dwhub-g05-linha" data-interruptor>
			<span className="dwhub-linha-acao-copy">
				<strong>{titulo}</strong>
				<span>{`${detalhe} · ${LEGENDA_FIXO}`}</span>
			</span>
			<input
				type="checkbox"
				role="switch"
				className="dwhub-interruptor"
				data-slot="interruptor"
				data-tamanho="g05"
				aria-checked={ligado}
				checked={ligado}
				disabled
				readOnly
				aria-label={titulo}
			/>
		</div>
	)
}

/** G05 · Configurações gerais e regras operacionais (RbIGx). */
export function RegrasOperacionais(props: RegrasOperacionaisProps) {
	return (
		<TelaHub
			navbar={{
				// O pen destaca "Visão geral": as regras não são área do menu, como a C06.
				ativa: 'visao-geral',
				iniciais: props.iniciais,
			}}
		>
			<Cabecalho
				titulo="Regras operacionais"
				subtitulo={props.alteradoPor ? `${SUBTITULO} ${props.alteradoPor}.` : SUBTITULO}
			>
				<Botao
					variante="primario"
					icone={Check}
					aoClicar={props.aoSalvar}
					desabilitado={!props.podeSalvar || props.salvando}
				>
					{props.salvando ? 'Salvando…' : 'Salvar regras'}
				</Botao>
			</Cabecalho>
			{props.retorno ? (
				<Nota tom={props.retorno.tom} icone={props.retorno.tom === 'green' ? Check : ShieldAlert}>
					{props.retorno.texto}
				</Nota>
			) : null}
			<Colunas
				larguraLateral={420}
				lateral={
					<>
						<Painel titulo="Distribuição" subtitulo="Como leads e processos são repartidos">
							<InterruptorFixo
								titulo="Correspondente automático"
								detalhe="Vai para quem tem menos processos ativos; empate é aleatório"
								ligado={props.distribuicao.correspondenteAutomatico}
							/>
							<InterruptorFixo
								titulo="Corretor pode trocar correspondente"
								detalhe="Só o Gerente redistribui"
								ligado={props.distribuicao.corretorTrocaCorrespondente}
							/>
							<InterruptorFixo
								titulo="Lead sem código vai para a fila"
								detalhe="Sem código de corretor no link, entra na distribuição padrão"
								ligado={props.distribuicao.leadSemCodigoNaFila}
							/>
							<InterruptorFixo
								titulo="Corretor libera lead bloqueado"
								detalhe="Sem aprovação, com motivo obrigatório e auditoria"
								ligado={props.distribuicao.corretorLiberaLead}
							/>
						</Painel>
						<p className="dwhub-aviso" data-g05 role="note">
							<ShieldAlert size={20} />
							<span>
								Mudar prazo não mexe no que já está em andamento: vale para o que acontecer daqui pra frente.
							</span>
						</p>
						{props.modoCorretor ? (
							<Painel titulo="Modo corretor" subtitulo="Atenda os seus leads nas telas do corretor">
								<div className="dwhub-painel-formulario">
									<Botao
										variante="secundario"
										icone={BriefcaseBusiness}
										aoClicar={props.modoCorretor.aoAtender}
									>
										Atender como corretor
									</Botao>
								</div>
							</Painel>
						) : null}
					</>
				}
			>
				<Painel titulo="Prazos que disparam alerta" subtitulo="Quando o sistema considera que algo travou">
					<Prazo
						titulo="Lead sem contato"
						detalhe="Depois disso ele aparece na fila de recuperação"
						unidade="dias"
						campo="leadSemContatoDias"
						valor={props.valores.leadSemContatoDias}
						erro={props.erros?.leadSemContatoDias}
						desabilitado={props.salvando}
						aoMudar={props.aoMudar}
					/>
					<Prazo
						titulo="Processo parado em análise"
						detalhe="Sem conformidade registrada desde o último evento"
						unidade="dias"
						campo="processoParadoDias"
						valor={props.valores.processoParadoDias}
						erro={props.erros?.processoParadoDias}
						desabilitado={props.salvando}
						aoMudar={props.aoMudar}
					/>
					<Prazo
						titulo="Cliente sem contato"
						detalhe="Sem registro de contato do corretor"
						unidade="dias"
						campo="clienteSemContatoDias"
						valor={props.valores.clienteSemContatoDias}
						erro={props.erros?.clienteSemContatoDias}
						desabilitado={props.salvando}
						aoMudar={props.aoMudar}
					/>
					<Prazo
						titulo="Prazo para corrigir o que não está em conformidade"
						detalhe="Contado a partir da última resposta do banco"
						unidade="dias"
						valor={String(props.fixos.prazoExigenciaDias)}
					/>
				</Painel>
				<Painel titulo="Documentos" subtitulo="Quem alcança o quê, e por quanto tempo">
					<Prazo
						titulo="Acesso do corretor após o fim"
						detalhe="Contado do encerramento da negociação"
						unidade="dias"
						campo="acessoAposFimDias"
						valor={props.valores.acessoAposFimDias}
						erro={props.erros?.acessoAposFimDias}
						desabilitado={props.salvando}
						aoMudar={props.aoMudar}
					/>
					<Prazo
						titulo="Tamanho máximo por arquivo"
						detalhe="PDF, JPG ou PNG"
						unidade="MB"
						campo="limiteDeArquivoMb"
						valor={props.valores.limiteDeArquivoMb}
						erro={props.erros?.limiteDeArquivoMb}
						desabilitado={props.salvando}
						aoMudar={props.aoMudar}
					/>
				</Painel>
				{props.comissao ? (
					<Painel titulo="Comissão" subtitulo="Calculada sobre o VGV, o valor do imóvel no contrato">
						<CampoDaComissao
							valor={props.comissao.valor}
							erro={props.comissao.erro}
							desabilitado={props.salvando}
							aoMudar={props.comissao.aoMudar}
						/>
					</Painel>
				) : null}
			</Colunas>
		</TelaHub>
	)
}
