// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { ProcessoCaixa } from '../entities'
import { type FiltroProcessos, ProcessoCaixaRepository } from './ProcessoCaixaRepository'
@injectable()
export class MockProcessoCaixaRepository extends ProcessoCaixaRepository {
	private readonly registros = new Map<string, ProcessoCaixa>()
	constructor(private readonly negociacoes: NegociacaoRepository) {
		super()
	}
	async findById(id: string) {
		const p = this.registros.get(id)
		return p ? ProcessoCaixa.restore(p.toProps()) : null
	}
	async findVivoDaNegociacao(id: string) {
		const p = [...this.registros.values()].find(p => p.negociacaoId.value === id && p.estaVivo)
		return p ? ProcessoCaixa.restore(p.toProps()) : null
	}
	private ordenados() {
		return [...this.registros.values()].sort(
			(a, b) =>
				b.toProps().criadoEm.getTime() - a.toProps().criadoEm.getTime() ||
				b.id.value.localeCompare(a.id.value),
		)
	}
	async findAtivoDoCliente(id: string) {
		const n = await this.negociacoes.findAtivaDoCliente(id)
		const candidatos = this.ordenados().filter(p => p.negociacaoId.value === n?.id.value)
		const p = candidatos.find(p => p.estaVivo) ?? candidatos[0]
		return p ? ProcessoCaixa.restore(p.toProps()) : null
	}
	async listar(filtro: FiltroProcessos, pagina: Pagina) {
		const lista: ProcessoCaixa[] = []
		for (const p of this.ordenados()) {
			if (filtro.etapa ? p.etapa !== filtro.etapa : !p.estaVivo) continue
			const n = await this.negociacoes.findById(p.negociacaoId.value)
			if (filtro.correspondenteId && n?.correspondenteId?.value !== filtro.correspondenteId) continue
			lista.push(ProcessoCaixa.restore(p.toProps()))
		}
		return lista.slice(pagina.offset, pagina.offset + pagina.limite)
	}
	async salvar(p: ProcessoCaixa) {
		for (const r of this.registros.values()) {
			if (r.id.value === p.id.value) continue
			if (r.estaVivo && p.estaVivo && r.negociacaoId.value === p.negociacaoId.value)
				throw new BaseError('PROCESSO_JA_ABERTO')
			if (p.toProps().protocolo !== null && p.toProps().protocolo === r.toProps().protocolo)
				throw new BaseError('PROTOCOLO_JA_USADO')
		}
		this.registros.set(p.id.value, ProcessoCaixa.restore(p.toProps()))
	}
}
