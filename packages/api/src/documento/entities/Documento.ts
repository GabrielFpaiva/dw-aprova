import type { OrigemDocumento } from '@documento/enums'
import { SITUACOES_VIVAS, SituacaoDocumento, TipoDocumento } from '@documento/enums'
import type { DomainErrors } from '@documento/errors'
import { AggregateRoot } from '@shared/entities'
import { Id } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'

export interface DocumentoProps {
	id: string
	clienteId: string
	negociacaoId: string | null
	tipo: TipoDocumento
	origem: OrigemDocumento
	situacao: SituacaoDocumento
	nomeArquivo: string
	contentType: string
	tamanhoBytes: number
	tentativa: number
	anexadoPor: string | null
	revisadoPor: string | null
	revisadoEm: Date | null
	motivoDevolucao: string | null
	enviadoEm: Date
	/** A vaga do personalizado e a cópia do nome e da descrição dela; nulos nos tipos da lista (task 89). */
	personalizadoId?: string | null
	nomePersonalizado?: string | null
	descricaoPersonalizada?: string | null
	/**
	 * Quando virou `ABANDONADO`: o `updated_at` da linha, que o `save` grava no relógio da aplicação e
	 * que não muda mais (o estado é final). Nulo fora dele; opcional para quem restaura sem banco.
	 */
	abandonadoEm?: Date | null
	/** Quando o corretor conferiu na pré-aprovação do app (`conferirPeloCorretor`); opcional para quem restaura sem banco. */
	conferidoPeloCorretorEm?: Date | null
}

export interface NovoDocumento {
	clienteId: string
	negociacaoId: string | null
	tipo: TipoDocumento
	origem: OrigemDocumento
	nomeArquivo: string
	contentType: string
	tamanhoBytes: number
	/** Nulo quando veio do app: quem enviou foi o próprio cliente. */
	anexadoPor: string | null
	tentativa: number
	/** A vaga que o `PERSONALIZADO` preenche (task 89). Os tipos da lista não têm. */
	personalizado?: { id: string; nome: string; descricao: string } | null
}

/** A vaga do documento personalizado, como o arquivo a carrega: o nome e a descrição são cópia. */
export interface VagaDoDocumento {
	id: Id
	nome: string
	descricao: string
}

const TRANSICOES: Record<SituacaoDocumento, SituacaoDocumento[]> = {
	[SituacaoDocumento.ENVIANDO]: [SituacaoDocumento.AGUARDANDO_REVISAO, SituacaoDocumento.ABANDONADO],
	[SituacaoDocumento.AGUARDANDO_REVISAO]: [SituacaoDocumento.APROVADO, SituacaoDocumento.DEVOLVIDO],
	[SituacaoDocumento.APROVADO]: [],
	[SituacaoDocumento.DEVOLVIDO]: [],
	[SituacaoDocumento.ABANDONADO]: [],
}

/**
 * O arquivo do cliente.
 *
 * **O dono é o cliente; a negociação é só o relógio.** A tela B09 lista, para um mesmo
 * cliente, documento de negociação anterior com o acesso já expirado — então `negociacaoId`
 * é o vínculo de onde o prazo conta, e é nulo no onboarding, que acontece antes de existir
 * negociação.
 *
 * **Devolvido é terminal.** O reenvio é documento novo, com `tentativa` incrementada; o
 * devolvido fica na tabela porque é ele que sustenta o "2ª · a 1ª foi devolvida em 19/08"
 * da tela C03. A entidade não sabe procurar o anterior — quem conta a tentativa é o usecase,
 * que tem repositório.
 */
export class Documento extends AggregateRoot {
	private constructor(
		id: Id,
		readonly clienteId: Id,
		readonly negociacaoId: Id | null,
		readonly tipo: TipoDocumento,
		readonly origem: OrigemDocumento,
		private situacaoAtual: SituacaoDocumento,
		readonly nomeArquivo: string,
		readonly contentType: string,
		readonly tamanhoBytes: number,
		readonly tentativa: number,
		readonly anexadoPor: Id | null,
		private revisor: Id | null,
		private revisadoData: Date | null,
		private motivo: string | null,
		readonly enviadoEm: Date,
		private abandonoData: Date | null = null,
		readonly personalizado: VagaDoDocumento | null = null,
		private conferencia: Date | null = null,
	) {
		super(id)
	}

	static criar(props: NovoDocumento): Documento {
		const vaga = props.personalizado ?? null
		if ((props.tipo === TipoDocumento.PERSONALIZADO) !== (vaga !== null)) {
			throw new BaseError<DomainErrors>('VAGA_PERSONALIZADA_INCOERENTE', { tipo: props.tipo })
		}
		return new Documento(
			new Id(),
			new Id(props.clienteId),
			props.negociacaoId ? new Id(props.negociacaoId) : null,
			props.tipo,
			props.origem,
			SituacaoDocumento.ENVIANDO,
			props.nomeArquivo,
			props.contentType,
			props.tamanhoBytes,
			props.tentativa,
			props.anexadoPor ? new Id(props.anexadoPor) : null,
			null,
			null,
			null,
			new Date(),
			null,
			vaga ? { id: new Id(vaga.id), nome: vaga.nome, descricao: vaga.descricao } : null,
		)
	}

	/** Ressuscita do banco revalidando o que `criar` e as transições garantem. */
	static restore(props: DocumentoProps): Documento {
		const corromper = (motivo: string, valor: unknown): never => {
			throw new BaseError<DomainErrors>('DOCUMENTO_CORROMPIDO', { id: props.id, motivo, valor })
		}

		if (!Object.values(SituacaoDocumento).includes(props.situacao)) {
			corromper('situação desconhecida', props.situacao)
		}

		const devolvido = props.situacao === SituacaoDocumento.DEVOLVIDO
		const temMotivo = props.motivoDevolucao !== null && props.motivoDevolucao.trim() !== ''
		if (devolvido && !temMotivo) {
			corromper('documento devolvido exige motivo', props.motivoDevolucao)
		}
		if (!devolvido && props.motivoDevolucao !== null) {
			corromper(`${props.situacao} não admite motivo de devolução`, props.motivoDevolucao)
		}

		const revisado = devolvido || props.situacao === SituacaoDocumento.APROVADO
		if (revisado && (props.revisadoPor === null || props.revisadoEm === null)) {
			corromper(`${props.situacao} exige revisor e data`, props.revisadoPor)
		}
		if (!revisado && (props.revisadoPor !== null || props.revisadoEm !== null)) {
			corromper(`${props.situacao} não admite revisor e data`, props.revisadoPor)
		}

		if (!Number.isInteger(props.tentativa) || props.tentativa < 1) {
			corromper('tentativa fora de 1..n', props.tentativa)
		}

		const conferidoEm = props.conferidoPeloCorretorEm ?? null
		if (
			conferidoEm !== null &&
			(props.situacao === SituacaoDocumento.ENVIANDO || props.situacao === SituacaoDocumento.ABANDONADO)
		) {
			corromper(`${props.situacao} não admite conferência do corretor`, conferidoEm)
		}

		const personalizadoId = props.personalizadoId ?? null
		const nomePersonalizado = props.nomePersonalizado ?? null
		const descricaoPersonalizada = props.descricaoPersonalizada ?? null
		const temVaga = personalizadoId !== null && nomePersonalizado !== null && descricaoPersonalizada !== null
		if ((props.tipo === TipoDocumento.PERSONALIZADO) !== temVaga) {
			corromper('personalizado exige a vaga com nome e descrição, e só ele', personalizadoId)
		}

		return new Documento(
			new Id(props.id),
			new Id(props.clienteId),
			props.negociacaoId !== null ? new Id(props.negociacaoId) : null,
			props.tipo,
			props.origem,
			props.situacao,
			props.nomeArquivo,
			props.contentType,
			props.tamanhoBytes,
			props.tentativa,
			props.anexadoPor !== null ? new Id(props.anexadoPor) : null,
			props.revisadoPor !== null ? new Id(props.revisadoPor) : null,
			props.revisadoEm,
			props.motivoDevolucao,
			props.enviadoEm,
			props.situacao === SituacaoDocumento.ABANDONADO ? (props.abandonadoEm ?? null) : null,
			temVaga
				? {
						id: new Id(personalizadoId as string),
						nome: nomePersonalizado as string,
						descricao: descricaoPersonalizada as string,
					}
				: null,
			conferidoEm,
		)
	}

	/** A chave do objeto no storage. Ver a nota em `shared/storage/DocumentoStorage.ts`. */
	get chave(): string {
		return `documento/${this.id.value}`
	}

	get situacao(): SituacaoDocumento {
		return this.situacaoAtual
	}

	get revisadoPor(): Id | null {
		return this.revisor
	}

	get revisadoEm(): Date | null {
		return this.revisadoData
	}

	get motivoDevolucao(): string | null {
		return this.motivo
	}

	/** Ocupa a vaga do tipo. É a mesma condição do índice único parcial. */
	get estaVivo(): boolean {
		return SITUACOES_VIVAS.has(this.situacaoAtual)
	}

	confirmarEnvio(): void {
		this.transicionar(SituacaoDocumento.AGUARDANDO_REVISAO)
	}

	/**
	 * A varredura recolhe um `ENVIANDO` que passou do prazo do token de upload.
	 *
	 * Sem revisor e sem motivo, ao contrário de `devolver`: ninguém olhou este arquivo. A
	 * transição é a única saída de `ENVIANDO` além da confirmação, e `ABANDONADO` é terminal —
	 * reenviar é documento novo, como no devolvido.
	 */
	abandonar(): void {
		this.transicionar(SituacaoDocumento.ABANDONADO)
		this.abandonoData = new Date()
	}

	/**
	 * Quando o envio foi abandonado, no relógio da aplicação — o mesmo de `enviadoEm` e de
	 * `revisadoEm`, com que o pareamento das vagas compara (`vagasDoHistorico`). Nulo fora do abandono,
	 * ou em linha que não o trouxe.
	 */
	get abandonadoEm(): Date | null {
		return this.abandonoData
	}

	/** Quando o corretor conferiu na pré-aprovação do app; nulo sem conferência. */
	get conferidoPeloCorretorEm(): Date | null {
		return this.conferencia
	}

	/**
	 * O corretor confere o documento da pré-aprovação do app (task 29, frente 4; o Gabriel, sobre a #297, em 20/10). Não
	 * é a aprovação: conta para liberar a pré-aprovação, e o documento segue `AGUARDANDO_REVISAO` até o correspondente
	 * aprovar ou devolver. Só o que aguarda revisão se confere; a segunda conferência não muda a hora da primeira.
	 */
	conferirPeloCorretor(agora: Date): void {
		if (this.situacaoAtual !== SituacaoDocumento.AGUARDANDO_REVISAO) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_DOCUMENTO_INVALIDA', {
				de: this.situacaoAtual,
				para: 'CONFERIDO_PELO_CORRETOR',
			})
		}
		this.conferencia ??= agora
	}

	aprovar(revisorId: string): void {
		this.transicionar(SituacaoDocumento.APROVADO)
		this.revisor = new Id(revisorId)
		this.revisadoData = new Date()
	}

	devolver(revisorId: string, motivo: string): void {
		if (motivo.trim() === '') {
			throw new BaseError<DomainErrors>('MOTIVO_DE_DEVOLUCAO_OBRIGATORIO', { documentoId: this.id.value })
		}

		this.transicionar(SituacaoDocumento.DEVOLVIDO)
		this.revisor = new Id(revisorId)
		this.revisadoData = new Date()
		this.motivo = motivo
	}

	private transicionar(destino: SituacaoDocumento): void {
		if (!TRANSICOES[this.situacaoAtual].includes(destino)) {
			throw new BaseError<DomainErrors>('TRANSICAO_DE_DOCUMENTO_INVALIDA', {
				de: this.situacaoAtual,
				para: destino,
			})
		}
		this.situacaoAtual = destino
	}
}
