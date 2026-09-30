import { MetaDeVenda } from '@meta/entities'
import type { Mes } from '@meta/objects'
import { injectable } from 'tsyringe-neo'
import { MetaDeVendaRepository } from './MetaDeVendaRepository'

/** Copia pelo `restore`, o mesmo caminho que o Drizzle percorre para virar linha e voltar. */
const copiar = (meta: MetaDeVenda): MetaDeVenda =>
	MetaDeVenda.restore({
		id: meta.id.value,
		corretorId: meta.corretorId.value,
		mes: meta.mes.texto,
		quantidade: meta.quantidade,
		definidaPor: meta.definidaPor.value,
		definidaEm: meta.definidaEm,
	})

@injectable()
export class MockMetaDeVendaRepository extends MetaDeVendaRepository {
	private readonly registros = new Map<string, MetaDeVenda>()

	async doCorretorNoMes(corretorId: string, mes: Mes): Promise<MetaDeVenda | null> {
		const meta = [...this.registros.values()].find(
			m => m.corretorId.value === corretorId && m.mes.texto === mes.texto,
		)
		return meta ? copiar(meta) : null
	}

	async inserir(meta: MetaDeVenda): Promise<boolean> {
		if (await this.doCorretorNoMes(meta.corretorId.value, meta.mes)) return false
		this.registros.set(meta.id.value, copiar(meta))
		return true
	}

	async atualizar(meta: MetaDeVenda): Promise<void> {
		if (this.registros.has(meta.id.value)) this.registros.set(meta.id.value, copiar(meta))
	}

	async remover(meta: MetaDeVenda): Promise<void> {
		this.registros.delete(meta.id.value)
	}
}
