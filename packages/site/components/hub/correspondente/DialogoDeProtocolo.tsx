import { Hash } from 'lucide-react'
import { PROTOCOLO_MAXIMO } from '@/lib/hub/envioAoBanco'
import { Campo } from '../Campo'
import { Dialogo } from '../Dialogo'

export interface DialogoDeProtocoloProps {
	/** "Ana Paula Santos · Reserva do Vale · T2 · 704" */
	subtitulo: string
	protocolo: string
	salvando?: boolean
	/** A recusa da API, acima do rodapé; o diálogo continua aberto. */
	erro?: string
	aoMudar?: (protocolo: string) => void
	aoCancelar?: () => void
	aoSalvar?: () => void
}

/** O protocolo, aparado, como a API confere (`RegistrarProtocoloDoEnvio`): de 1 a 200 caracteres. */
export function problemaDoProtocolo(protocolo: string): string | null {
	const p = protocolo.trim()
	if (!p) return 'Escreva o protocolo que o banco deu ao envio.'
	if (p.length > PROTOCOLO_MAXIMO) return `O protocolo tem no máximo ${PROTOCOLO_MAXIMO} caracteres.`
	return null
}

/**
 * C02 · Registrar protocolo (revisão da #441): o envio que a gerente registrou por fora, ao avançar, fica com a data e
 * sem protocolo; quem tem o processo completa aqui, uma vez. Sem nó no pen: a casca é a do `Dialogo` compartilhado.
 */
export function DialogoDeProtocolo(props: DialogoDeProtocoloProps) {
	const problema = problemaDoProtocolo(props.protocolo)
	return (
		<Dialogo
			topo={107}
			icone={Hash}
			tom="navy"
			titulo="Registrar protocolo"
			subtitulo={props.subtitulo}
			erro={props.erro}
			bloqueado={props.salvando}
			aoCancelar={props.aoCancelar}
			primario={{
				rotulo: props.salvando ? 'Registrando…' : 'Registrar protocolo',
				icone: Hash,
				carregando: props.salvando,
				desabilitado: problema !== null,
				dica: problema ?? undefined,
				aoClicar: problema === null ? props.aoSalvar : undefined,
			}}
		>
			<p className="dwhub-dialogo-texto">
				O envio ao banco foi registrado por fora, sem o protocolo. Depois de registrado, ele não muda por
				aqui.
			</p>
			<Campo
				rotulo="Protocolo"
				icone={Hash}
				placeholder="O número que o banco deu ao envio"
				autoComplete="off"
				readOnly={props.salvando}
				value={props.protocolo}
				onChange={e => props.aoMudar?.(e.target.value)}
			/>
		</Dialogo>
	)
}
