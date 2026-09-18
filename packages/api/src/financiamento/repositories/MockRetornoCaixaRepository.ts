// biome-ignore lint/style/useImportType: token de DI em runtime
import { NegociacaoRepository } from '@negociacao/repositories'
import type { Pagina } from '@shared/objects'
import { BaseError } from '@shared/types/BaseError'
import { injectable } from 'tsyringe-neo'
import { RetornoCaixa } from '../entities'
import { EtapaProcesso, TipoRetorno } from '../enums'
// biome-ignore lint/style/useImportType: token de DI em runtime
import { ProcessoCaixaRepository } from './ProcessoCaixaRepository'
import { RetornoCaixaRepository } from './RetornoCaixaRepository'
@injectable()
export class MockRetornoCaixaRepository extends RetornoCaixaRepository {
	private readonly registros = new Map<string, RetornoCaixa>()
	constructor(
		private readonly processos: ProcessoCaixaRepository,
		private readonly negociacoes: NegociacaoRepository,
	) {
		super()
	}
	async anexar(r: RetornoCaixa) {
		if (this.registros.has(r.id.value)) throw new Error('retorno já anexado')
		this.registros.set(r.id.value, RetornoCaixa.restore(r.toProps()))
	}
	private ordenados() {
		return [...this.registros.values()].sort(
			(a, b) =>
				a.toProps().recebidoEm.getTime() - b.toProps().recebidoEm.getTime() ||
				a.id.value.localeCompare(b.id.value),
		)
	}
	async listarDoProcesso(id: string) {
		return this.ordenados()
			.filter(r => r.toProps().processoId === id)
			.map(r => RetornoCaixa.restore(r.toProps()))
	}
	async marcarResolvido(r: RetornoCaixa) {
		const props = r.toProps()
		const anterior = this.registros.get(r.id.value)
		if (props.tipo !== TipoRetorno.EXIGENCIA || !props.resolvidoEm || !props.resolvidoPor)
			throw new BaseError('RETORNO_NAO_ADMITE_RESOLUCAO')
		if (
			!anterior ||
			anterior.resolvidoEm ||
			anterior.toProps().tipo !== TipoRetorno.EXIGENCIA ||
			anterior.toProps().processoId !== props.processoId
		)
			throw new BaseError('PENDENCIA_JA_RESOLVIDA')
		this.registros.set(
			r.id.value,
			RetornoCaixa.restore({
				...anterior.toProps(),
				resolvidoEm: props.resolvidoEm,
				resolvidoPor: props.resolvidoPor,
			}),
		)
	}
	/** Mesmo recorte do Drizzle: só processo parado em `PENDENCIA`, de negociação viva. */
	async listarExigenciasAbertasDoCorretor(corretorId: string | undefined, pagina: Pagina) {
		const lista: RetornoCaixa[] = []
		for (const r of this.ordenados()) {
			if (r.toProps().tipo !== TipoRetorno.EXIGENCIA || r.resolvidoEm) continue
			const p = await this.processos.findById(r.toProps().processoId)
			if (!p || p.etapa !== EtapaProcesso.PENDENCIA) continue
			const n = await this.negociacoes.findById(p.negociacaoId.value)
			if (!n || !n.estaAtiva || (corretorId && n.corretorId.value !== corretorId)) continue
			lista.push(RetornoCaixa.restore(r.toProps()))
		}
		return lista.slice(pagina.offset, pagina.offset + pagina.limite)
	}
}
