import { Info, KeyRound } from 'lucide-react'
import { Dialogo } from '../Dialogo'
import { Nota } from '../Nota'

export interface DialogoDeEntregaProps {
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	registrando?: boolean
	/** O texto do erro da API (`mensagemDoErro`): o diálogo fica aberto com ele. */
	erro?: string
	aoCancelar?: () => void
	aoConfirmar?: () => void
}

/**
 * B08 · Confirmar entrega do imóvel (task 12 do backlog). Com o contrato assinado, o corretor
 * confirma que entregou as chaves: `PATCH /negociacoes/:id/etapa` leva a negociação a
 * `IMOVEL_ENTREGUE`, vende a unidade e encerra. Não tem volta, e a nota diz isso antes do clique.
 *
 * Sem nó no pen ainda: a casca é o `Dialogo` compartilhado, na altura dos outros diálogos da B08 (251).
 */
export function DialogoDeEntrega(props: DialogoDeEntregaProps) {
	return (
		<Dialogo
			topo={251}
			icone={KeyRound}
			tom="green"
			titulo="Confirmar entrega do imóvel"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.registrando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.registrando ? 'Registrando…' : 'Confirmar entrega',
				icone: KeyRound,
				// em andamento é `carregando` (aria-busy, clique ignorado), não `disabled`: o foco fica no botão
				carregando: props.registrando,
				aoClicar: props.aoConfirmar,
			}}
		>
			<p className="dwhub-dialogo-texto">
				Confirme só depois de entregar as chaves ao cliente. A negociação termina aqui e a unidade passa a
				vendida.
			</p>
			<Nota tom="info" icone={Info}>
				A entrega não pode ser desfeita pelo Hub. Se registrou por engano, avise o Gerente.
			</Nota>
		</Dialogo>
	)
}
