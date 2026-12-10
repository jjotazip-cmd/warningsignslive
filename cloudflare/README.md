# Warning Signs na Cloudflare

A prévia usa o HTML da raiz, com as mesmas salas, chat e transmissão. O acesso é de convidado, e os grupos criados na prévia ficam no navegador. O site atual e o app Windows continuam usando o endereço da Netlify.

## Publicar

No painel Cloudflare, em Workers & Pages, crie um Worker conectado ao repositório `jjotazip-cmd/warningsignslive`. Selecione `cloudflare-preview` como branch de produção **do Worker de teste**, mantenha a raiz em `/` e use `npx wrangler deploy` como comando de deploy. O Wrangler prepara os arquivos públicos antes de publicar.

O Worker conectado ao GitHub atende em `https://warningsignslive-preview.sticky-vibraphone-a85.workers.dev/`. Cada push na branch `cloudflare-preview` inicia um deploy. Para verificar o deploy, abra o endereço e teste a mesma sala em dois dispositivos em redes diferentes.

## TURN

A prévia nesses testes usa o endpoint público de credenciais TURN que já existe no site da Netlify. Nenhuma chave da conta é copiada. Para conectar o Worker diretamente à Metered, configure `METERED_APP_NAME` e o segredo `METERED_API_KEY` nas variáveis do Worker e faça um novo deploy. O cadastro e a sincronização de conta da Netlify ainda precisam de uma migração própria para a troca definitiva de endereço.

## Usar as contas existentes na Cloudflare

O modo convidado é o padrão. Para permitir login e sincronização com o endereço definitivo, configure a variável `ENABLE_NETLIFY_ACCOUNTS` com valor `1` no Worker e publique novamente. Os usuários precisam entrar outra vez no novo endereço, mas os grupos e perfis continuam associados à mesma conta Netlify. Antes da troca pública, teste login, recuperação dos grupos, salvamento e saída com contas de teste. Mantenha as funções e o armazenamento da Netlify em operação enquanto essa integração estiver ativa.


## Servidor de mídia Cloudflare Realtime SFU

O SFU recebe uma publicação por transmissor e envia o vídeo aos espectadores. Para usar o SFU, crie um app em **Realtime → Serverless SFU**, configure `REALTIME_SFU_APP_ID` e `REALTIME_SFU_APP_SECRET` como bindings do Worker (o segundo deve ser secreto) e defina `ENABLE_REALTIME_SFU=1`. Até essa ativação, a rota de vídeo atual continua disponível. Teste com dois dispositivos em redes distintas antes de considerar a migração de mídia concluída.

A franquia de egress do SFU é compartilhada com Cloudflare Realtime TURN e pode haver cobrança depois do limite. O limite de requisições do Worker reduz abuso da API e não é um limite de consumo de vídeo. Confira a franquia e o faturamento do projeto antes de ativar.
