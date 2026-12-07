import { randomUUID } from 'node:crypto'
import type { Carimbador } from '@shared/pdf'
import type { CopiaStorage, DocumentoStorage } from '@shared/storage'
import { BaseError } from '@shared/types/BaseError'
import type { CopiaGerada, TitularDoPedido } from '@titular/entities'
import type { ApplicationErrors } from '@titular/errors'
import {
	type ArquivoDaCopia,
	type ArquivoQueFaltou,
	codigoDoErro,
	type MontadorDaCopia,
	nomeNoZip,
} from '@titular/objects'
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
export function secoesComDado(dados: DadosDoTitular): number {
	const listas = [
		dados.jornada,
		dados.lead,
		dados.conversas,
		dados.interesses,
		dados.visitas,
		dados.negociacoes,
		dados.consultasDeCredito,
		dados.financiamento,
		dados.followUps,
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
	pedido: { id: string; titular: TitularDoPedido },
	agora: Date,
): Promise<CopiaGerada> {
	const dados = await oficina.leituras.dadosDoTitular(pedido.titular)
	if (!dados) throw new BaseError<ApplicationErrors>('CLIENTE_NAO_ENCONTRADO', { id: pedido.titular.id })

	const geracao = randomUUID()
	const chavePdf = `copia/${pedido.id}/${geracao}.pdf`
	const chaveZip = `copia/${pedido.id}/${geracao}.zip`
	const marca = {
		acao: 'DOWNLOAD' as const,
		nome: 'Cópia do titular',
		papel: 'Pedido do titular',
		em: agora,
		registroId: pedido.id,
	}

	/**
	 * Um documento que não sai — sumido do storage, PDF protegido por senha, imagem corrompida — não
	 * derruba a cópia inteira: fica fora do zip e o PDF diz qual e por quê. Derrubam a geração o
	 * teto do zip (`COPIA_GRANDE_DEMAIS`, que vem do stream) e o storage fora do ar.
	 */
	const { arquivos } = dados
	const faltaram: ArquivoQueFaltou[] = []
	let incluidos = 0
	async function* carimbados(): AsyncGenerator<ArquivoDaCopia> {
		for (const arquivo of arquivos) {
			const faltou = (motivo: string) =>
				faltaram.push({ tipo: arquivo.tipo, nomeArquivo: arquivo.nomeArquivo, motivo })
			let original: { bytes: Uint8Array; contentType: string }
			try {
				original = await oficina.documentos.baixar(arquivo.chave)
			} catch (erro) {
				/**
				 * Só a ausência do arquivo é deste documento. O storage fora do ar é de todos: seguir
				 * em frente geraria uma cópia sem documentos que o titular receberia como completa.
				 * Aborta — nada é gravado, e quem atende tenta de novo (review do Codex no #67).
				 */
				if (codigoDoErro(erro) !== 'ARQUIVO_NAO_ENCONTRADO') throw erro
				faltou('o arquivo não foi encontrado no armazenamento.')
				continue
			}
			let carimbado: Uint8Array
			try {
				carimbado = await oficina.carimbador.carimbar(original.bytes, original.contentType, marca)
			} catch {
				faltou('o arquivo está protegido por senha ou corrompido, e não pôde ser carimbado.')
				continue
			}
			yield { nome: nomeNoZip(incluidos, arquivo.tipo, arquivo.nomeArquivo), bytes: carimbado }
			incluidos += 1
		}
	}

	// O zip primeiro: o PDF só sabe quais documentos faltaram depois de passar por todos.
	const subidoZip = await oficina.copias.subir(
		chaveZip,
		oficina.montador.zip(carimbados()),
		'application/zip',
	)
	try {
		const pdf = await oficina.montador.pdf(dados, agora, faltaram)
		const subidoPdf = await oficina.copias.subir(chavePdf, pdf, 'application/pdf')
		return {
			chavePdf,
			chaveZip,
			secoes: secoesComDado(dados),
			arquivos: incluidos,
			faltaram: faltaram.length,
			bytes: subidoPdf.bytes + subidoZip.bytes,
		}
	} catch (erro) {
		await descartarCopia(oficina.copias, [chavePdf, chaveZip])
		throw erro
	}
}

/**
 * Remove do bucket sem deixar a falha da remoção esconder a causa. A remoção durável é da rotina:
 * a chave que nenhum pedido aponta mais vira órfã, e a varredura diária (`VarrerCopiasOrfas`) a
 * apaga quando passa de um dia. Devolve se a remoção imediata deu certo — quem precisa avisar o
 * operador (o "Gerar de novo", cujos links antigos continuariam valendo) usa isso.
 */
export async function descartarCopia(copias: CopiaStorage, chaves: string[]): Promise<boolean> {
	try {
		await copias.remover(chaves)
		return true
	} catch (erro) {
		console.error('titular: cópia não removida do bucket', { chaves, codigo: codigoDoErro(erro) })
		return false
	}
}
