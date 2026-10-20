import { Documento } from '@documento/entities'
import { OrigemDocumento, SituacaoDocumento, type TipoDocumento } from '@documento/enums'
import { chaveDoPareamento, devolucoesEmAberto } from '@documento/objects'
import type { Pagina } from '@shared/objects'
import type { Transaction } from '@shared/types/UnitOfWork'
import { injectable } from 'tsyringe-neo'
import { DocumentoRepository, type RecorteDeDocumentos } from './DocumentoRepository'

/**
 * Copia na escrita e na leitura, pelo caminho do `restore` — o mesmo que o Drizzle percorre
 * para virar linha e voltar. Guardar o objeto vivo faria o mock afirmar uma persistência que
 * o banco não daria: mutação sem `save()` apareceria na leitura seguinte, e o teste passaria
 * por acidente.
 */
const copiar = (documento: Documento): Documento =>
	Documento.restore({
		id: documento.id.value,
		clienteId: documento.clienteId.value,
		negociacaoId: documento.negociacaoId?.value ?? null,
		tipo: documento.tipo,
		origem: documento.origem,
		situacao: documento.situacao,
		nomeArquivo: documento.nomeArquivo,
		contentType: documento.contentType,
		tamanhoBytes: documento.tamanhoBytes,
		tentativa: documento.tentativa,
		anexadoPor: documento.anexadoPor?.value ?? null,
		revisadoPor: documento.revisadoPor?.value ?? null,
		revisadoEm: documento.revisadoEm,
		motivoDevolucao: documento.motivoDevolucao,
		enviadoEm: documento.enviadoEm,
		abandonadoEm: documento.abandonadoEm,
		personalizadoId: documento.personalizado?.id.value ?? null,
		nomePersonalizado: documento.personalizado?.nome ?? null,
		descricaoPersonalizada: documento.personalizado?.descricao ?? null,
		conferidoPeloCorretorEm: documento.conferidoPeloCorretorEm,
	})

/** `null` é o onboarding, e é um valor de igualdade como outro qualquer aqui. */
const mesmaNegociacao = (documento: Documento, negociacaoId: string | null): boolean =>
	(documento.negociacaoId?.value ?? null) === negociacaoId

/** O mesmo recorte de dois ramos do Drizzle: pela negociação, ou, sem ela, pelo cliente. */
const noRecorte = (documento: Documento, recorte: RecorteDeDocumentos): boolean =>
	documento.negociacaoId === null
		? recorte.clienteIdsDoOnboarding.includes(documento.clienteId.value)
		: recorte.negociacaoIds.includes(documento.negociacaoId.value)

@injectable()
export class MockDocumentoRepository extends DocumentoRepository {
	private readonly registros = new Map<string, Documento>()
	/**
	 * O `created_at` de cada documento, no relógio da aplicação, como o Drizzle grava. Estritamente
	 * crescente, para dois `save` no mesmo milissegundo não empatarem e trocarem de ordem.
	 */
	private readonly criadoEm = new Map<string, number>()
	private ultimoCriadoEm = 0

	async findById(id: string): Promise<Documento | null> {
		const guardado = this.registros.get(id)
		return guardado ? copiar(guardado) : null
	}

	/** Vivo é a negação de `DEVOLVIDO` — a mesma pergunta que `estaVivo` responde na entidade. */
	async findVivoDoTipo(
		clienteId: string,
		tipo: TipoDocumento,
		negociacaoId: string | null,
	): Promise<Documento | null> {
		const achado = [...this.registros.values()]
			.reverse()
			.find(
				d =>
					d.clienteId.value === clienteId &&
					d.tipo === tipo &&
					mesmaNegociacao(d, negociacaoId) &&
					d.estaVivo,
			)

		return achado ? copiar(achado) : null
	}

	async findDoCliente(clienteId: string): Promise<Documento[]> {
		return [...this.registros.values()]
			.reverse()
			.filter(d => d.clienteId.value === clienteId)
			.map(copiar)
	}

	async findVivoDaVaga(personalizadoId: string): Promise<Documento | null> {
		const achado = [...this.registros.values()]
			.reverse()
			.find(d => d.personalizado?.id.value === personalizadoId && d.estaVivo)
		return achado ? copiar(achado) : null
	}

	async ultimaTentativaDaVaga(personalizadoId: string): Promise<number> {
		return [...this.registros.values()]
			.filter(d => d.personalizado?.id.value === personalizadoId)
			.reduce((maior, d) => Math.max(maior, d.tentativa), 0)
	}

	async findPorSituacao(
		situacoes: SituacaoDocumento[],
		pagina: Pagina,
		_tx?: Transaction,
		recorte?: RecorteDeDocumentos,
	): Promise<Documento[]> {
		const filtrados = [...this.registros.values()]
			.reverse()
			.filter(d => situacoes.includes(d.situacao) && (recorte === undefined || noRecorte(d, recorte)))

		return filtrados.slice(pagina.offset, pagina.offset + pagina.limite).map(copiar)
	}

	/**
	 * O mesmo pareamento do Drizzle (`devolucoesEmAberto`), com o `criadoEm` que o `save` registrou.
	 */
	async findDevolvidosEmAberto(recorte: RecorteDeDocumentos, pagina: Pagina): Promise<Documento[]> {
		const todos = [...this.registros.values()]
		const abertas = devolucoesEmAberto(
			todos.map(d => ({
				id: d.id.value,
				clienteId: d.clienteId.value,
				tipo: chaveDoPareamento(d.tipo, d.personalizado?.id.value),
				comNegociacao: d.negociacaoId !== null,
				doApp: d.origem === OrigemDocumento.APP && d.negociacaoId === null,
				situacao: d.situacao,
				criadoEm: this.criadoEm.get(d.id.value) ?? 0,
				devolvidoEm: d.situacao === SituacaoDocumento.DEVOLVIDO ? (d.revisadoEm?.getTime() ?? null) : null,
			})),
		)
		const emAberto = todos.filter(
			d => d.situacao === SituacaoDocumento.DEVOLVIDO && noRecorte(d, recorte) && abertas.has(d.id.value),
		)

		return emAberto
			.reverse()
			.slice(pagina.offset, pagina.offset + pagina.limite)
			.map(copiar)
	}

	/** `max(tentativa)` sobre o par, devolvidos inclusive — é o que o reenvio incrementa. */
	async ultimaTentativa(
		clienteId: string,
		tipo: TipoDocumento,
		negociacaoId: string | null,
	): Promise<number> {
		const doPar = [...this.registros.values()].filter(
			d => d.clienteId.value === clienteId && d.tipo === tipo && mesmaNegociacao(d, negociacaoId),
		)

		return doPar.reduce((maior, d) => Math.max(maior, d.tentativa), 0)
	}

	async save(documento: Documento): Promise<void> {
		if (!this.criadoEm.has(documento.id.value)) {
			this.ultimoCriadoEm = Math.max(Date.now(), this.ultimoCriadoEm + 1)
			this.criadoEm.set(documento.id.value, this.ultimoCriadoEm)
		}
		this.registros.set(documento.id.value, copiar(documento))
	}
}
