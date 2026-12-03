import { AutorMensagem } from '@atendimento/enums'
import type { DomainErrors } from '@atendimento/errors'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

const TAMANHO_DO_ID_EXTERNO = 255

export interface MensagemProps {
	id: string
	conversaId: string
	autor: AutorMensagem
	texto: string
	/** O `mid` da Meta; único. A mensagem do bot ganha o dela na resposta da Send API. */
	idExterno: string | null
	/** A hora da mensagem (a da Meta, quando vem dela), e não a do banco. */
	em: Date
}

/** Uma mensagem da conversa. Foto e áudio chegam como texto (entrega 3): aqui não há anexo. */
export class Mensagem {
	private constructor(private readonly dados: MensagemProps) {}

	static criar({
		conversaId,
		autor,
		texto,
		idExterno,
		em = new Date(),
	}: Omit<MensagemProps, 'id' | 'idExterno' | 'em'> & { idExterno?: string | null; em?: Date }): Mensagem {
		return Mensagem.restore({
			id: new Id().value,
			conversaId,
			autor,
			texto,
			idExterno: idExterno ?? null,
			em,
		})
	}

	static restore(props: MensagemProps): Mensagem {
		const texto = props.texto.trim()
		const idExterno = props.idExterno?.trim() || null
		if (
			!texto ||
			!Object.values(AutorMensagem).includes(props.autor) ||
			(idExterno?.length ?? 0) > TAMANHO_DO_ID_EXTERNO
		) {
			throw new BaseError<DomainErrors>('MENSAGEM_INVALIDA', { autor: props.autor })
		}
		return new Mensagem({
			...props,
			id: new Id(props.id).value,
			conversaId: new Id(props.conversaId).value,
			texto,
			idExterno,
		})
	}

	get id() {
		return this.dados.id
	}
	get conversaId() {
		return this.dados.conversaId
	}
	get autor() {
		return this.dados.autor
	}
	get texto() {
		return this.dados.texto
	}
	get idExterno() {
		return this.dados.idExterno
	}
	get em() {
		return this.dados.em
	}

	props(): MensagemProps {
		return { ...this.dados }
	}
}
