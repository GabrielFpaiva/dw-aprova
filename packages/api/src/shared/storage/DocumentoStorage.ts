import { BaseError } from '@shared/types/BaseError'
import type { StorageErrors } from './StorageErrors'

/**
 * O Supabase Storage recusa chave com caractere fora do ASCII: `março.pdf` volta como
 * `InvalidKey`, enquanto espaço e parênteses passam. Num produto onde o cliente manda
 * `certidão.pdf` e `endereço.pdf` isso ia acontecer no primeiro dia de uso.
 *
 * A conclusão não é higienizar o nome por baixo do pano — reescrever a chave em silêncio faz
 * o que está guardado deixar de ser previsível. É que **a chave do objeto não é o nome do
 * arquivo do usuário**: quem chama gera uma chave própria (o id do documento serve) e guarda
 * o nome original como dado do agregado, que é onde ele pode ter acento à vontade.
 *
 * Por isso a recusa é explícita e vale para as duas implementações. Deixar passar até o
 * Supabase transformaria isto num 400 genérico, longe da decisão que o causou.
 */
const CHAVE_ACEITA = /^[A-Za-z0-9!\-_.*'()/ ]+$/

export function validarChave(path: string): void {
	if (!path || !CHAVE_ACEITA.test(path)) {
		throw new BaseError<StorageErrors>('CHAVE_INVALIDA', { path })
	}
}

export interface SignedUrl {
	readonly url: string
	/** Quando o servidor de arquivos disse que essa URL para de valer, não quando pedimos que parasse. */
	readonly expiresAt: Date
}

/**
 * A porta por onde o documento do cliente entra e sai.
 *
 * O bucket é privado e nenhum arquivo tem URL pública: leitura e escrita saem sempre por URL
 * assinada com prazo. É esse prazo que sustenta o acesso que expira das telas B09 e C03 — o
 * corretor recebe uma URL que morre sozinha, em vez de um link que circula para sempre.
 *
 * O acesso a arquivo mora atrás desta porta, e não espalhado nos usecases, porque o spec
 * assume o risco de o Supabase Storage cobrar transferência: se a leitura repetida do
 * visualizador pesar, dá para pôr um CDN na frente ou voltar ao R2 trocando só a
 * implementação daqui.
 *
 * Quem pode pedir a URL é decisão do usecase, via `papeis` no `Handler`. Esta porta não
 * autoriza ninguém — ela assina para quem já passou pela porta de cima.
 */
export abstract class DocumentoStorage {
	/**
	 * URL para o arquivo ser enviado direto ao storage, sem passar pela API.
	 *
	 * O prazo não é escolhido por nós: o Supabase fixa duas horas para token de upload. O
	 * `expiresAt` devolvido é o que ele carimbou.
	 */
	abstract signedUploadUrl(path: string): Promise<SignedUrl>

	/** URL de leitura com prazo em segundos. */
	abstract signedDownloadUrl(path: string, expiresInSeconds: number): Promise<SignedUrl>

	/**
	 * Traz o arquivo para dentro da API, em vez de assinar uma URL para outro lado buscar.
	 *
	 * É o que `BaixarDocumento` precisa: o carimbo é desenhado no servidor, então os bytes
	 * têm que passar por aqui antes de virar resposta HTTP — uma URL assinada não serve
	 * porque não há como carimbar o que o cliente baixa direto do storage.
	 */
	abstract metadados(path: string): Promise<{ tamanhoBytes: number; contentType: string }>

	abstract baixar(path: string): Promise<{ bytes: Uint8Array; contentType: string }>

	/**
	 * Grava o arquivo **pela API**, sem URL assinada: é o documento que o celular fotografou (task 29, frente 4), que
	 * chega ao servidor e não ao navegador. Não sobrescreve (a chave é o id do documento, nova a cada vez).
	 */
	abstract enviar(path: string, bytes: Uint8Array, contentType: string): Promise<void>

	abstract remove(path: string): Promise<void>
}
