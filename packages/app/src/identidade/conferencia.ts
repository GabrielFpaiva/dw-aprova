/**
 * As decisões da identidade no celular (task 29, frente 4; spec `2026-11-17-task-29-identidade-no-celular-design.md`).
 * A Human mede; quem decide é isto. **A decisão é do aparelho** (D-2, risco aceito): a API grava o que chega.
 *
 * Os limiares são os de partida do spike (17/11): 0,5 nas três notas. As notas de cada verificação vão para a
 * auditoria (`registrar_identidade`), e é por elas que se ajustam.
 */
export const LIMIARES = { similaridade: 0.5, antispoof: 0.5, liveness: 0.5 } as const

/** A média do brilho do quadro (0 a 1) abaixo da qual a selfie pede luz: no spike, a pouca luz derrubou a similaridade. */
export const CLARIDADE_MINIMA = 0.25

/** Quanto a selfie espera a piscada viva antes de fechar como rosto não confirmado. */
export const PRAZO_DA_SELFIE_MS = 30_000

/** O nome do erro da câmera negada ou ausente, para a tela da câmera bloqueada (04D, `KEkI4`). */
export const CAMERA_NEGADA = 'CameraNegada'

export type Notas = { similaridade: number; antispoof: number; liveness: number }
export type ResultadoDoRosto = 'CONFIRMADO' | 'ROSTO_NAO_CONFIRMADO'

/**
 * Sem rosto, outra foto. Mais de um segue com o maior: a CIN tem a foto fantasma, menor, ao lado da principal, e
 * recusar por isso barraria quem tem o RG novo.
 */
export const decidirDocumento = (rostos: number): 'OK' | 'SEM_ROSTO' => (rostos > 0 ? 'OK' : 'SEM_ROSTO')

export const selfieViva = (s: { piscou: boolean; antispoof: number; liveness: number }): boolean =>
	s.piscou && s.antispoof >= LIMIARES.antispoof && s.liveness >= LIMIARES.liveness

export const decidirRosto = (s: Notas & { piscou: boolean }): ResultadoDoRosto =>
	selfieViva(s) && s.similaridade >= LIMIARES.similaridade ? 'CONFIRMADO' : 'ROSTO_NAO_CONFIRMADO'

export const escuro = (brilho: number): boolean => brilho < CLARIDADE_MINIMA

/** O que vai à API: entre 0 e 1 (o schema recusa fora disso), com três casas. */
export const notas = (n: Notas): Notas => {
	const nota = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 1000) / 1000
	return { similaridade: nota(n.similaridade), antispoof: nota(n.antispoof), liveness: nota(n.liveness) }
}
