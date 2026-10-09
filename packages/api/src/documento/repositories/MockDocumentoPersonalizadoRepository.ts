import { DocumentoPersonalizado } from '@documento/entities'
import { injectable } from 'tsyringe-neo'
import { DocumentoPersonalizadoRepository } from './DocumentoPersonalizadoRepository'

const copiar = (vaga: DocumentoPersonalizado): DocumentoPersonalizado =>
	DocumentoPersonalizado.restore({
		id: vaga.id.value,
		clienteId: vaga.clienteId.value,
		negociacaoId: vaga.negociacaoId.value,
		nome: vaga.nome,
		descricao: vaga.descricao,
		criadoPor: vaga.criadoPor.value,
		criadoEm: vaga.criadoEm,
	})

@injectable()
export class MockDocumentoPersonalizadoRepository extends DocumentoPersonalizadoRepository {
	private readonly registros = new Map<string, DocumentoPersonalizado>()

	async insert(vaga: DocumentoPersonalizado): Promise<void> {
		this.registros.set(vaga.id.value, copiar(vaga))
	}

	async findById(id: string): Promise<DocumentoPersonalizado | null> {
		const guardada = this.registros.get(id)
		return guardada ? copiar(guardada) : null
	}

	async delete(id: string): Promise<void> {
		this.registros.delete(id)
	}

	async findDoCliente(clienteId: string): Promise<DocumentoPersonalizado[]> {
		return [...this.registros.values()].filter(v => v.clienteId.value === clienteId).map(copiar)
	}
}
