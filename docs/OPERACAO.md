# Ambientes e operação

## Demonstração e build

Sem variáveis de ambiente, o desenvolvimento inicia em modo de demonstração. Os dados ficam em memória e cada aba tem sua própria sessão de teste.

`.env.local` é ignorado pelo Git. Para validação sem login e com dados fictícios, defina `VITE_APP_MODE=demo` na hospedagem. Para conectar ao Supabase e voltar ao acesso por código, defina `VITE_APP_MODE=connected`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` e gere outro build. Build sem modo explícito exibe configuração.

Na hospedagem estática, publicar apenas `dist/`, com HTTPS. `.htaccess` atende Apache compatível; `_headers` atende provedores que suportem esse formato. Eles não se aplicam automaticamente ao Vite ou a todos os servidores. Validar os headers no domínio final; acrescentar uma CSP com `connect-src` limitado à instância Supabase/Realtime e `img-src` ao Storage homologado antes da operação real.

## Banco separado

O Supabase CLI 3.6.0 está fixado no lockfile. A configuração usa portas 56320–56324 e inspector 8183, diferentes das 553xx do projeto antigo. `private` não está entre os schemas expostos. Seeds automáticos e Storage estão desabilitados. Não há vínculo remoto gravado.

Com Docker/Podman disponível, em **ambiente local descartável**:

```powershell
npx supabase start
npx supabase db reset --no-seed
npx supabase db advisors --type all --level warn
```

`db reset --no-seed` recria o banco local. O teste sem Docker permanece disponível com `npm test`.

O projeto de homologação `cantina` já tem as migrações desta base. O `.env.local` da estação está em modo `connected`. O acesso anônimo a perfis foi negado no teste da Data API. As versões locais das migrações correspondem ao histórico remoto.

No Auth do projeto de homologação, o cadastro público está desabilitado e a URL de retorno é `http://127.0.0.1:5174`. O SMTP da cantina usa o Resend com o remetente `nao-responda@colegioeducakids.com.br`, uma chave própria e o modelo Magic link or OTP deste repositório. O envio do código foi confirmado na caixa de teste.

## Contas e vínculos

1. A escola valida identidade e endereço de e-mail do responsável fora do formulário público.
2. Administrador autorizado provisiona uma conta no Auth e registra o respectivo UUID em `profiles`, com papel permitido.
3. Importa/confere o aluno e cria carteira com saldo zero. Só uma recarga confirmada gera saldo adquirido.
4. Insere `guardian_students` com o UUID do administrador que validou o vínculo. Não usar metadados editáveis do usuário para autorizar.
5. A conta recebe OTP no e-mail validado. Template em `supabase/templates/magic-link.html` expõe `{{ .Token }}`. No cloud, configurar esse template e SMTP; o config local não aplica as opções automaticamente na nuvem.

O modo conectado lê perfil via RLS e informa quando não houver liberação. Usuários não podem escrever em `profiles` nem escolher o próprio papel. Inativar `profiles.active` nega novas operações no banco mesmo que ainda exista um JWT válido. Encerramento integral de sessão/conta também deve revogar sessões no Auth.

O cadastro administrativo ainda precisa de fluxo auditado próprio. Não há script nesta entrega que envie convites ou importe pessoas reais.

## Jornada de homologação

1. Abra `http://127.0.0.1:5174` em três perfis distintos do navegador. Em cada um, use o e-mail provisionado para o papel e o código recebido.
2. Como responsável, selecione **Aluno de Homologação** em **Carteira e compras** e use **Adicionar saldo de teste**. A recarga é habilitada por carteira pelo administrador do banco e usa créditos fictícios.
3. Em **Venda no balcão**, use **Abrir câmera** e aponte para o QR da carteirinha de homologação. Você também pode usar **Ler QR pela foto**. Confira o nome, adicione os itens e use **Confirmar e descontar**. Confira o débito e os itens em **Histórico de compras** no portal do responsável.
4. Use **Bloquear compras** no portal e confirme que uma nova venda fica indisponível no balcão. Use **Desbloquear compras** para liberar novamente. Bloqueios financeiros continuam sob controle da cantina.
5. Para reservar um lanche, abra **Pedido antecipado**, escolha os itens e o intervalo e confirme. A cozinha prepara o pedido e o balcão confirma a retirada em **Retiradas**. O débito acontece na confirmação do pedido.

Na rodada de homologação, a carteira partiu de 80 créditos fictícios. O pedido #4801 consumiu 11 créditos e a venda direta #4802 consumiu 7. Ambos foram entregues, com saldo final de 62 créditos. Os intervalos de teste têm datas e horários definidos; novos intervalos serão necessários após o último dia configurado.

### Carteirinha e câmera no celular

Abra o endereço HTTPS da cantina no navegador do celular e permita o acesso à câmera. O navegador solicita preferência pela câmera traseira. O teste no mesmo computador funciona em `http://127.0.0.1:5174`. [Requisitos de acesso à câmera](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

A carteirinha usa um token opaco associado ao aluno. O QR guarda o token e o Supabase guarda seu hash. A equipe administrativa provisiona e revoga carteirinhas em `private.student_cards`. Ao revogar, registre `revoked_at` e emita outro token para uma segunda via. O QR é validado novamente ao confirmar a venda.

## Webhook Asaas

O endpoint aceita apenas POST, exige `asaas-access-token` com segredo de ao menos 32 caracteres e limita o corpo a 64 KiB. O header é verificado antes de interpretar o evento. O segredo do webhook não deve ser a API key do Asaas.

`verify_jwt=false` é necessário para o provedor chamar a função; a autenticação do endpoint é o token do Asaas. As RPCs financeiras continuam exclusivas de `service_role`. Nenhum segredo usa prefixo `VITE_`.

Variáveis somente no backend:

```text
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
ASAAS_WEBHOOK_TOKEN
```

Esta fundação **não cria cobranças**. A futura função de emissão deve criar uma intenção durável, chamar o Asaas, persistir `provider_payment_id`, `student_id`, bruto esperado e solicitante, e recuperar falhas entre os passos sem gerar cobranças duplicadas. Não aceitar esse mapeamento enviado por clientes anônimos ou por `externalReference` não conciliado.

O receptor só libera saldo em `PAYMENT_RECEIVED` de Pix com status `RECEIVED`, após validar bruto/líquido e uma recarga correspondente. Persistência e crédito são uma transação. Falha de conciliação retorna 503, para retry; não responder sucesso e descartar um pagamento desconhecido.

Eventos de reembolso/disputa entram em `review_required`. Carteira identificável fica bloqueada; não há reembolso automático, débito de ajuste ou desbloqueio nesta etapa. Providenciar fila operacional com alerta e resolução auditada antes de ativar dinheiro real. A política definitiva precisa tratar o caso de crédito já consumido e não criar saldo negativo.

O envio do Asaas é repetível; duplicatas são esperadas. Monitorar falhas e fila pausada, incluindo o prazo de retenção informado pelo provedor. A camada de alerta, monitoramento e consulta de reconciliação ainda não foi provisionada. [Referência do Asaas](https://docs.asaas.com/docs/sobre-os-webhooks).

## Dados, backups e saída

Não importar tabelas de cobrança/rematrícula, arquivos `.env`, dumps, contatos ou dados sensíveis para esta base. Definir um layout de importação mínimo e uma conferência administrativa dos vínculos. Não há prova de consentimento ou vínculo obtida apenas por conhecer CPF ou matrícula.

Definir com a controladora: retenção por categoria, acesso a alergias/saúde, logs mínimos, exportação, incidentes e descarte após transição. Os controles de produto não substituem avaliação alimentar pela equipe. Esta entrega não inclui dados de saúde de crianças.

Antes de produção: configurar backup compatível com o volume, testar restauração e registrar responsáveis/tempos acordados. Não há garantia de backup automático só por usar Supabase. No encerramento, desabilitar novas recargas, conciliar obrigações/saldos e exportar os dados no prazo contratual. Exportador e mecanismo de suspensão ainda estão no plano.

## Verificação local registrada

- Node.js 24.19.0; dependências fixas e `package-lock.json` novo.
- `npm run check`: lint, testes SQL/domínio/webhook e build.
- Resultado nesta entrega: 24 testes passaram; lint e build passaram; entrypoint verificado com Deno 2.9.9.
- `npm run test:ui`: jornada no Chrome, responsividade 320/390 px, erros de JS/HTTP e axe na tela inicial.
- `npm audit`: sem vulnerabilidades encontradas no momento da verificação.
- Legado: 83 testes e lint passaram. Nenhum comando de escrita remota foi executado.
- `supabase status`: configuração lida; stack não inspecionado por ausência de Docker/Podman.

Resultados locais não validam concorrência com conexões independentes, ambiente cloud, credenciais, fila Asaas, entrega de e-mail, Realtime, Storage, domínio, backups ou instalação em dispositivos. Os critérios estão no [plano de homologação](PLANO.md).
