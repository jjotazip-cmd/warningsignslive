# Warning Signs na Cloudflare

A prévia usa o HTML da raiz, com as mesmas salas, chat e transmissão. O acesso é de convidado, e os grupos criados na prévia ficam no navegador. O site atual e o app Windows continuam usando o endereço da Netlify.

## Publicar

No painel Cloudflare, em Workers & Pages, crie um Worker conectado ao repositório `jjotazip-cmd/warningsignslive`. Selecione `cloudflare-preview` como branch de produção **do Worker de teste**, mantenha a raiz em `/` e use `npx wrangler deploy` como comando de deploy. O Wrangler prepara os arquivos públicos antes de publicar.

O Worker conectado ao GitHub atende em `https://warningsignslive-preview.sticky-vibraphone-a85.workers.dev/`. Cada push na branch `cloudflare-preview` inicia um deploy. Para verificar o deploy, abra o endereço e teste a mesma sala em dois dispositivos em redes diferentes.

## TURN

A prévia nesses testes usa o endpoint público de credenciais TURN que já existe no site da Netlify. Nenhuma chave da conta é copiada. Para conectar o Worker diretamente à Metered, configure `METERED_APP_NAME` e o segredo `METERED_API_KEY` nas variáveis do Worker e faça um novo deploy. O cadastro e a sincronização de conta da Netlify ainda precisam de uma migração própria para a troca definitiva de endereço.

## Usar as contas existentes na Cloudflare

O modo convidado é o padrão. Para permitir login e sincronização com o endereço definitivo, configure a variável `ENABLE_NETLIFY_ACCOUNTS` com valor `1` no Worker e publique novamente. Os usuários precisam entrar outra vez no novo endereço, mas os grupos e perfis continuam associados à mesma conta Netlify. Antes da troca pública, teste login, recuperação dos grupos, salvamento e saída com contas de teste. Mantenha as funções e o armazenamento da Netlify em operação enquanto essa integração estiver ativa.

## Vídeo pelo LiveKit Build

A rota de vídeo pelo LiveKit fica desligada por padrão. No projeto LiveKit Cloud, use o plano gratuito **Build**. Configure `LIVEKIT_URL`, `LIVEKIT_API_KEY` e o segredo `LIVEKIT_API_SECRET` no Worker. Defina `ENABLE_LIVEKIT=1` depois de configurar esses valores. O Worker emite permissões diferentes para quem transmite e quem assiste, e a chave secreta fica no servidor. Dentro da franquia, o LiveKit é a primeira rota de vídeo. Se a rota estiver indisponível, o player tenta WebRTC direto.

Antes da troca, teste a transmissão com a conta Build em dois dispositivos em redes diferentes. O LiveKit aplica cotas rígidas no plano Build, e a duração das sessões do transmissor e dos espectadores conta para a franquia.
