# Função `avisar-credito` (e-mail da análise de crédito)

Manda ao representante, por e-mail, a decisão do financeiro sobre um pedido que passou do limite de crédito: **aprovado**,
**aprovado com majoração** ou **negado** (com o motivo). O site chama depois de gravar a decisão. Sem esta função publicada,
**tudo continua funcionando**: o representante vê o selo, o aviso e o histórico no portal; só o e-mail deixa de sair e o
financeiro vê um aviso na tela dizendo isso.

## Publicar (uma vez)

1. Crie uma conta em **resend.com**, verifique o domínio do remetente e gere uma chave de API.
2. Supabase > projeto do TORUN > **Edge Functions** > **Secrets**: crie `RESEND_API_KEY` (a chave) e `MAIL_FROM`
   (ex.: `TimpTrade <nao-responda@seudominio.com.br>`, de um domínio verificado no Resend).
3. **Edge Functions** > **Deploy a new function** > **Via Editor**, nome `avisar-credito` (exatamente assim), cole **todo** o `index.ts` e faça Deploy.
4. Se aparecer "Invalid JWT" (401), abra a função > **Details** e desligue **Verify JWT** (a própria função já confere o login).

## O que ela faz

`POST { entrega_id }` com o login de quem chama (o site já manda):
- só aceita login do escritório (papel diferente de `representante`);
- só manda para pedido de origem `representante`, com decisão já gravada, e **uma vez por decisão** (`entregas.credito_email_em`;
  uma nova decisão zera esse campo);
- responde `{ enviado: true }` ou `{ enviado: false, motivo }`; nunca devolve a chave.
