import 'reflect-metadata'

process.env.NODE_ENV ??= 'test'
process.env.DATABASE_URL ??= 'postgres://dwaprova:dwaprova@localhost:5437/dwaprova'
process.env.AUTH_JWT_SECRET ??= 'segredo-de-teste-com-tamanho-suficiente-para-hmac'
