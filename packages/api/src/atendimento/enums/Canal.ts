export enum Canal {
	INSTAGRAM = 'INSTAGRAM',
	WHATSAPP = 'WHATSAPP',
	/** O chat do site (spec `2026-12-08-duda-no-site-e-no-app-design.md`). */
	SITE = 'SITE',
	/** O chat do app do cliente. */
	APP = 'APP',
}

/** Os canais em que a resposta volta na mesma requisição, para uma sessão anônima. */
export const CANAIS_DO_CHAT = [Canal.SITE, Canal.APP] as const

export const ehDoChat = (canal: Canal): boolean => canal === Canal.SITE || canal === Canal.APP
