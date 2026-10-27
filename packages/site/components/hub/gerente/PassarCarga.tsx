'use client'

import { ArrowRightLeft, Info, UserRoundCheck } from 'lucide-react'
import { CampoDeEscolha } from '../CampoDeEscolha'
import { Dialogo } from '../Dialogo'

export interface PassarCargaProps {
	nome: string
	/** "Corretora · 32 clientes na carteira" */
	subtitulo: string
	/** Do correspondente vão os processos abertos; sem ela, é o corretor e a carteira. */
	doCorrespondente?: boolean
	/**
	 * Quem pode receber, sem o próprio (`destinosDaOrigem`): os ativos do mesmo papel, ou os corretores
	 * ativos quando quem sai é a gerente (task 118).
	 */
	destinos: { valor: string; rotulo: string }[]
	/** A lista de destinos ainda carrega (a gerente lê os corretores à parte): o campo diz isso. */
	carregandoDestinos?: boolean
	destinoId: string
	enviando?: boolean
	/** A recusa da API (`mensagemDoErroDaRedistribuicao`). */
	erro?: string
	aoEscolherDestino?: (destinoId: string) => void
	aoVoltar?: () => void
	aoConfirmar?: () => void
}

const TEXTO = {
	CORRETOR: {
		titulo: 'Passar a carteira de',
		texto:
			'A carteira passa inteira para o corretor que você escolher: clientes, negociações, interesses, visitas e leads. Negociação com processo de financiamento continua com o mesmo correspondente.',
		rotulo: 'Quem recebe a carteira',
		ajuda: 'Só corretores ativos aparecem aqui.',
		vazio: 'Escolha um corretor',
		nota: 'continua na equipe, com a carteira vazia. A transferência fica na auditoria.',
		botao: 'Passar a carteira',
	},
	CORRESPONDENTE: {
		titulo: 'Passar os processos de',
		texto:
			'Os processos de financiamento abertos passam todos para o correspondente que você escolher, cada um com o seu histórico. O corretor e o cliente continuam os mesmos.',
		rotulo: 'Quem recebe os processos',
		ajuda: 'Só correspondentes ativos aparecem aqui.',
		vazio: 'Escolha um correspondente',
		nota: 'continua na equipe, sem processos. A transferência fica na auditoria.',
		botao: 'Passar os processos',
	},
} as const

/**
 * D03.7 · Passar a carteira (OdCdp) e D03.8 · Passar os processos (ywAkd), do "Redistribuir" da linha da
 * equipe (task 26, decisão de 12/10). Tudo de uma vez, como na desativação (D03.1), mas a pessoa fica na
 * equipe: a nota é navy, e não o aviso de perda de acesso.
 */
export function PassarCarga(props: PassarCargaProps) {
	const t = props.doCorrespondente ? TEXTO.CORRESPONDENTE : TEXTO.CORRETOR
	return (
		<Dialogo
			topo={235}
			icone={ArrowRightLeft}
			tom="navy"
			titulo={`${t.titulo} ${props.nome}`}
			subtitulo={props.subtitulo}
			erro={props.erro}
			aoCancelar={props.aoVoltar}
			rotuloDoCancelar="Voltar"
			bloqueado={props.enviando}
			primario={{
				carregando: props.enviando,
				rotulo: props.enviando ? 'Passando…' : t.botao,
				icone: ArrowRightLeft,
				desabilitado: !props.destinoId || props.enviando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-texto">{t.texto}</p>
			<CampoDeEscolha
				rotulo={t.rotulo}
				icone={UserRoundCheck}
				ajuda={props.carregandoDestinos ? 'Carregando os corretores…' : t.ajuda}
				vazio={props.carregandoDestinos ? 'Carregando…' : t.vazio}
				opcoes={props.destinos}
				value={props.destinoId}
				onChange={e => props.aoEscolherDestino?.(e.target.value)}
			/>
			<p className="dwhub-nota" data-tom="navy" role="note">
				<Info size={18} />
				<span>
					{props.nome} {t.nota}
				</span>
			</p>
		</Dialogo>
	)
}
