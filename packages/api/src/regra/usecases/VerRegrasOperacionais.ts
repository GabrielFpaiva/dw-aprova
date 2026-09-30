import { QUEM_CONFIGURA } from '@regra/papeis'
// biome-ignore lint/style/useImportType: tsyringe-neo precisa da referência em runtime para design:paramtypes
import { RegrasOperacionais } from '@regra/repositories'
import { TETO_DE_ARQUIVO_MB } from '@shared/storage/LimitesDocumento'
import type { ExecutionContext } from '@shared/types/ExecutionContext'
import { Handler } from '@shared/types/Handler'
import { injectable } from 'tsyringe-neo'
import { z } from 'zod'
import { PRAZO_MAXIMO_DIAS, PRAZO_MINIMO_DIAS, type RegraOperacional } from '../entities'

/**
 * O prazo de exigência da `G05`. **Nenhuma regra o usa** — está aqui só para a tela mostrar o
 * valor do pen como fixo, até alguém decidir que ele vira alerta (spec, "Fora de escopo").
 */
const PRAZO_EXIGENCIA_DIAS_DO_PEN = 5

/**
 * Na entrada, só "é número": o intervalo 1–365 é regra da entidade, que recusa com
 * `REGRA_FORA_DO_INTERVALO` dizendo o campo — o que a tela mostra embaixo dele. Se o Zod barrasse
 * antes, sairia um `ENTRADA_INVALIDA` genérico.
 */
export const PrazosSchema = z.object({
	leadSemContatoDias: z.number(),
	processoParadoDias: z.number(),
	clienteSemContatoDias: z.number(),
	acessoAposFimDias: z.number(),
})

/**
 * Tudo o que a G05 grava: os prazos, o tamanho máximo por arquivo e o percentual da comissão. O
 * intervalo é da entidade.
 *
 * O percentual é texto decimal (`"5.50"`), nunca número, como todo dinheiro da API (task 70). É
 * opcional na entrada: a tela de antes da task 70 não o manda, e ausente quer dizer "fica como
 * está". `null` apaga (os contratos seguintes ficam sem comissão).
 */
export const ValoresDaRegraSchema = PrazosSchema.extend({
	limiteDeArquivoMb: z.number(),
	comissaoPercentual: z.string().max(10).nullable().optional(),
})

const prazo = z.number().int().min(PRAZO_MINIMO_DIAS).max(PRAZO_MAXIMO_DIAS)

export const RegrasOperacionaisSchema = z.object({
	/** Editáveis: alguma regra lê cada um. */
	prazos: z.object({
		leadSemContatoDias: prazo,
		processoParadoDias: prazo,
		clienteSemContatoDias: prazo,
		acessoAposFimDias: prazo,
	}),
	/** O tamanho máximo por arquivo, em MB. Editável: o anexo e o bucket leem daqui. */
	limiteDeArquivoMb: z.number().int().min(1).max(TETO_DE_ARQUIVO_MB),
	/** O percentual da comissão sobre o VGV, com duas casas (`"5.00"`); nulo enquanto ninguém o definiu. */
	comissaoPercentual: z.string().nullable(),
	/** O teto técnico do limite (o Storage de produção), para a tela dizer "de 1 a N MB". */
	tetoDeArquivoMb: z.number(),
	/** Bloqueados na tela, com o valor que o sistema usa hoje (spec, "O que cada valor da G05 vira"). */
	fixos: z.object({
		prazoExigenciaDias: z.number(),
	}),
	/** Os interruptores da `G05`, no estado em que o sistema de fato se comporta. */
	distribuicao: z.object({
		correspondenteAutomatico: z.boolean(),
		corretorTrocaCorrespondente: z.boolean(),
		leadSemCodigoNaFila: z.boolean(),
		corretorLiberaLead: z.boolean(),
	}),
	atualizadaEm: z.date().nullable(),
	/** O nome de quem salvou por último; nulo antes do primeiro Salvar. */
	atualizadaPor: z.string().nullable(),
})

export type RegrasOperacionaisLidas = z.infer<typeof RegrasOperacionaisSchema>

export function paraTela(regra: RegraOperacional, atualizadaPorNome: string | null): RegrasOperacionaisLidas {
	return {
		prazos: regra.prazos,
		limiteDeArquivoMb: regra.limiteDeArquivoMb,
		comissaoPercentual: regra.comissaoPercentual,
		tetoDeArquivoMb: TETO_DE_ARQUIVO_MB,
		fixos: { prazoExigenciaDias: PRAZO_EXIGENCIA_DIAS_DO_PEN },
		distribuicao: {
			// `EscolherCorrespondente` sempre distribui para quem tem menos processos.
			correspondenteAutomatico: true,
			// Trocar é redistribuição, do administrador — o pen desenha ligado, o sistema não faz.
			corretorTrocaCorrespondente: false,
			// Como o pen mostra; a distribuição padrão é de outra task.
			leadSemCodigoNaFila: true,
			// `LiberarContinuacao` já deixa o corretor liberar, com motivo e auditoria.
			corretorLiberaLead: true,
		},
		atualizadaEm: regra.atualizadaEm,
		atualizadaPor: regra.atualizadaEm ? atualizadaPorNome : null,
	}
}

export const VerRegrasOperacionaisInputSchema = z.object({})

/** `G05` em leitura. Sem nada salvo, os padrões do pen. */
@injectable()
export class VerRegrasOperacionais extends Handler<
	typeof VerRegrasOperacionaisInputSchema,
	typeof RegrasOperacionaisSchema
> {
	readonly name = 'ver_regras_operacionais'
	readonly auditoria = 'somente-leitura'
	override readonly papeis = QUEM_CONFIGURA
	readonly inputSchema = VerRegrasOperacionaisInputSchema
	readonly outputSchema = RegrasOperacionaisSchema

	constructor(private readonly regras: RegrasOperacionais) {
		super()
	}

	protected async handle(_input: this['input'], ctx: ExecutionContext): Promise<this['output']> {
		const { regra, atualizadaPorNome } = await this.regras.buscar(ctx.tx)
		return paraTela(regra, atualizadaPorNome)
	}
}
