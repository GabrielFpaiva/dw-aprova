import { randomUUID } from 'node:crypto'
import type { Carimbador } from '@shared/pdf'
import type { CopiaStorage, DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { CopiaGerada } from '@titular/entities'
import type { ApplicationErrors } from '@titular/errors'
import { type ArquivoDaCopia, codigoDoErro, type MontadorDaCopia, nomeNoZip } from '@titular/objects'
import type { DadosDoTitular, LeiturasDaCopia } from '@titular/repositories'

/** O que gerar a cópia usa, fora do repositório do pedido. */
export interface OficinaDaCopia {
	leituras: LeiturasDaCopia
	montador: MontadorDaCopia
	documentos: DocumentoStorage
	carimbador: Carimbador
	copias: CopiaStorage
}

/** Quantas seções do PDF têm algo — é a contagem que o histórico e a auditoria guardam. */
function secoesComDado(dados: DadosDoTitular): number {
	const listas = [
		dados.jornada,
		dados.lead,
		dados.interesses,
		dados.visitas,
		dados.negociacoes,
		dados.financiamento,
		dados.documentos,
		[...dados.acessosAosDocumentos, ...dados.concessoesDeAcesso],
		dados.registroDeAcoes,
		dados.aparelhos,
		dados.pedidos,
	]
	return 1 + listas.filter(lista => lista.length > 0).length
}

/**
 * Lê, monta e sobe os dois arquivos da cópia, **fora de transação**: baixar e carimbar cada
 * documento é chamada de rede, e prender conexão do Postgres durante isso é o que o
 * `BaixarDocumento` já evita. Quem chama registra no pedido depois, numa transação curta, e
 * descarta o que subiu se ela falhar.
 *
 * O carimbo é o do download, com o pedido no lugar do registro: um arquivo da cópia que vazar
 * aponta para o pedido que o gerou.
 */
export async function montarESubirCopia(
	oficina: OficinaDaCopia,
	pedido: { id: string; clienteId: string },
	agora: Date,
): Promise<CopiaGerada> {
	const dados = await oficina.leituras.dadosDoTitular(pedido.clienteId)
	if (!dados) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.clienteId })

	const geracao = randomUUID()
	const chavePdf = `copia/${pedido.id}/${geracao}.pdf`
	const chaveZip = `copia/${pedido.id}/${geracao}.zip`
	const marca = { nome: 'Cópia do titular', papel: 'Pedido do titular', em: agora, registroId: pedido.id }

	const { arquivos } = dados
	async function* carimbados(): AsyncGenerator<ArquivoDaCopia> {
		for (const [indice, arquivo] of arquivos.entries()) {
			const { bytes, contentType } = await oficina.documentos.baixar(arquivo.chave)
			yield {
				nome: nomeNoZip(indice, arquivo.tipo, arquivo.nomeArquivo),
				bytes: await oficina.carimbador.carimbar(bytes, contentType, marca),
			}
		}
	}

	const pdf = await oficina.montador.pdf(dados, agora)
	const subidoPdf = await oficina.copias.subir(chavePdf, pdf, 'application/pdf')
	try {
		const subidoZip = await oficina.copias.subir(
			chaveZip,
			oficina.montador.zip(carimbados()),
			'application/zip',
		)
		return {
			chavePdf,
			chaveZip,
			secoes: secoesComDado(dados),
			arquivos: dados.arquivos.length,
			bytes: subidoPdf.bytes + subidoZip.bytes,
		}
	} catch (erro) {
		await descartarCopia(oficina.copias, [chavePdf, chaveZip])
		throw erro
	}
}

/**
 * Remove do bucket sem deixar a falha da remoção esconder a causa: o que sobrar a rotina diária
 * varre (objeto em `copia/` sem pedido e com mais de um dia).
 */
export async function descartarCopia(copias: CopiaStorage, chaves: string[]): Promise<void> {
	try {
		await copias.remover(chaves)
	} catch (erro) {
		console.error('titular: cópia não removida do bucket', { chaves, codigo: codigoDoErro(erro) })
	}
}
