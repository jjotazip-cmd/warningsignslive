# Prévia do Warning Signs na Cloudflare

A prévia usa o HTML da raiz, com as mesmas salas, chat e transmissão. O acesso é de convidado, e os grupos criados na prévia ficam no navegador. O site atual e o app Windows continuam usando o endereço da Netlify.

## Publicar

No painel Cloudflare, em Workers & Pages, crie um Worker conectado ao repositório `jjotazip-cmd/warningsignslive`. Selecione `cloudflare-preview` como branch de produção **do Worker de teste**, mantenha a raiz em `/` e use `npx wrangler deploy` como comando de deploy. O Wrangler prepara os arquivos públicos antes de publicar.

Depois do deploy, abra o endereço `workers.dev` mostrado no painel e teste a mesma sala em dois dispositivos em redes diferentes.

## TURN

A prévia nesses testes usa o endpoint público de credenciais TURN que já existe no site da Netlify. Nenhuma chave da conta é copiada. Para conectar o Worker diretamente à Metered, configure `METERED_APP_NAME` e o segredo `METERED_API_KEY` nas variáveis do Worker e faça um novo deploy. O cadastro e a sincronização de conta da Netlify ainda precisam de uma migração própria para a troca definitiva de endereço.
